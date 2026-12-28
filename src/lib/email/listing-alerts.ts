import crypto from 'node:crypto';
import { ImapFlow } from 'imapflow';
import type { PropertyCondition } from '@prisma/client';
import { simpleParser } from 'mailparser';
import { prisma } from '@/lib/prisma';
import { ingestPropertiesForSource, type ImportSummary } from '@/lib/connectors/importer';
import { cleanText, decodeEntities, detectGeo, detectPropertyType } from '@/lib/connectors/listing-extract';
import type { NormalizedPropertyInput } from '@/lib/connectors/types';
import { notifyNewAlertListings } from '@/lib/notify-new-listings';

/**
 * Avvisi email dei portali (ricerche salvate su Immobiliare.it, Idealista, Casa.it) letti dalla casella Gmail
 * di vHouse via IMAP: ogni annuncio citato nell'email diventa un immobile. Nessun accesso ai siti dei portali:
 * si usa solo quello che il portale stesso manda per email all'utente iscritto.
 * Credenziali (password per le app di Gmail): IMAP_USER con IMAP_PASSWORD (o SMTP_PASS), oppure GMAIL_USER / GMAIL_APP_PASSWORD,
 * oppure SMTP_USER / SMTP_PASS se SMTP_HOST è Gmail.
 */

export const ALERTS_SOURCE = { code: 'avvisi-email', name: 'Avvisi email portali (ricerche salvate)' };

interface Portal {
  name: string;
  /** mittente delle email (dominio) */
  from: string;
  /** link a un annuncio, anche dentro un link di tracciamento già decodificato */
  listing: RegExp;
  /** indirizzo dell'annuncio dal codice (match = link trovato nell'email) */
  url: (id: string, match?: string) => string;
  /** email che riportano annunci di altri portali (es. RadarCase): si cercano anche i loro link */
  alsoPortals?: boolean;
}

const PORTALS: Portal[] = [
  { name: 'immobiliare', from: 'immobiliare.it', listing: /immobiliare\.it\/annunci\/(\d{5,})/, url: (id) => `https://www.immobiliare.it/annunci/${id}/` },
  { name: 'idealista', from: 'idealista.it', listing: /idealista\.it\/immobile\/(\d{5,})/, url: (id) => `https://www.idealista.it/immobile/${id}/` },
  { name: 'casa.it', from: 'casa.it', listing: /casa\.it\/immobili\/(\d{5,})/, url: (id) => `https://www.casa.it/immobili/${id}/` },
  // avvisi di RadarCase (aggregatore): link a una sua scheda con un codice numerico o esadecimale nel percorso
  {
    name: 'radarcase',
    from: 'radarcase.it',
    listing: /radarcase\.it\/(?!(?:portale\/?(?=[\s"'<>?#]|$)|login|account|profilo|unsubscribe|disiscriviti|privacy|termini)\b)[^\s"'<>?#]*?\/(?:[\w-]*?-)??([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}|\d{4,}|[a-f0-9]{20,})(?=[\/\s"'<>?#]|$)/i,
    url: (id, match) => (match ? `https://${match.replace(/^https?:\/\//, '')}` : `https://www.radarcase.it/`),
    alsoPortals: true,
  },
];

/** Giorni di posta riletti a ogni giro: gli annunci già importati vengono solo aggiornati. */
const LOOKBACK_DAYS = 3;

function credentials(): { user: string; pass: string } | null {
  // casella dedicata alla sola lettura degli avvisi (non attiva l'invio delle notifiche email)
  const iUser = process.env.IMAP_USER?.trim();
  const iPass = (process.env.IMAP_PASSWORD || process.env.GMAIL_APP_PASSWORD || process.env.SMTP_PASS)?.replace(/\s+/g, '');
  if (iUser && iPass) return { user: iUser, pass: iPass };
  const gUser = process.env.GMAIL_USER?.trim();
  const gPass = process.env.GMAIL_APP_PASSWORD?.replace(/\s+/g, '');
  if (gUser && gPass) return { user: gUser, pass: gPass };
  const host = process.env.SMTP_HOST?.trim() || '';
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.replace(/\s+/g, '');
  if (/gmail\.com$/i.test(host) && user && pass) return { user, pass };
  return null;
}

export function isAlertsMailboxConfigured() {
  return credentials() !== null;
}

/** Decodifica ripetuta: i link di tracciamento contengono l'URL dell'annuncio codificato una o più volte. */
function unwrap(href: string): string {
  let s = decodeEntities(href);
  for (let i = 0; i < 3; i++) {
    try {
      const next = decodeURIComponent(s);
      if (next === s) break;
      s = next;
    } catch {
      break;
    }
  }
  return s;
}

const num = (s?: string) => {
  if (!s) return undefined;
  const n = Number(s.replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : undefined;
};

export interface AlertListing {
  portal: string;
  /** codice dell'annuncio sul portale; vuoto finché il link di tracciamento non è stato risolto */
  id: string;
  url: string;
  text: string;
  /** link dell'email ("Vedi dettagli"), spesso un redirect di tracciamento */
  href?: string;
  title?: string;
  image?: string;
}

const blockText = (html: string) =>
  // il blocco inizia dentro il tag che lo apre ("… align="center" style="…">"): si salta fino alla sua chiusura
  cleanText(html.replace(/^[^<]*?>/, ' ').replace(/<(style|script)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<\/(td|tr|p|div|h\d|li|table)>/gi, '\n'))
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .join('\n');

/** Foto dell'annuncio nel formato più grande del CDN di Immobiliare.it (l'email porta la miniatura). */
const bigImage = (src?: string) => src?.replace(/\/(xxs|xs|s)-c\.jpg$/, '/m-c.jpg');

/**
 * Annunci di un'email.
 *  - Immobiliare.it: un blocco "realEstateBlock" per annuncio (foto, titolo, zona, prezzo, m² | locali | bagni | stato);
 *    i link sono redirect di tracciamento, risolti poi da resolveListingIds.
 *  - altri portali: il testo dal primo link di un annuncio al primo link dell'annuncio successivo.
 */
export function listingsFromEmail(html: string, portal: Portal): AlertListing[] {
  const blocks = html.split(/class=["']realEstateBlock["']/i).slice(1);
  if (blocks.length) {
    return blocks
      .map((b) => {
        const href = /<a\b[^>]*href\s*=\s*(["'])(.+?)\1/i.exec(b)?.[2];
        // virgolette dello stesso tipo: "Bilocale via Fosso dell'osa 426" non si tronca all'apostrofo
        const title = decodeEntities(/<a\b[^>]*title\s*=\s*(["'])(.+?)\1/i.exec(b)?.[2] || /class=["']realEstateBlock__title["'][^>]*>\s*<a\b[^>]*>([\s\S]*?)<\/a>/i.exec(b)?.[1] || '')
          .replace(/<[^>]+>/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();
        const image = /<img\b[^>]*class=["']realEstateBlock__image["'][^>]*src=["']([^"']+)["']/i.exec(b)?.[1] ?? /src=["'](https:\/\/pwm\.im-cdn\.it\/[^"']+)["']/i.exec(b)?.[1];
        const direct = href ? portal.listing.exec(unwrap(href)) : null;
        const id = direct?.[1] || '';
        return { portal: portal.name, id, url: id ? portal.url(id) : '', text: blockText(b), href: href ? decodeEntities(href) : undefined, title: title || undefined, image: bigImage(image) };
      })
      .filter((a) => a.href && /€/.test(a.text));
  }
  const anchors = [...html.matchAll(/<a\b[^>]*href\s*=\s*["']([^"']+)["']/gi)];
  const firsts: { id: string; url: string; index: number }[] = [];
  const seen = new Set<string>();
  for (const a of anchors) {
    const m = portal.listing.exec(unwrap(a[1]));
    if (!m || seen.has(m[1])) continue;
    seen.add(m[1]);
    firsts.push({ id: m[1], url: portal.url(m[1], m[0]), index: a.index ?? 0 });
  }
  return firsts.map((f, i) => {
    const block = html.slice(f.index, firsts[i + 1]?.index ?? Math.min(html.length, f.index + 6000));
    return { portal: portal.name, id: f.id, url: f.url, text: blockText(block) };
  });
}

/** Domini dei redirect di tracciamento delle email dei portali (si legge solo la destinazione, senza aprirla). */
const TRACKING_HOSTS = /^https:\/\/(clicks\.immobiliare\.it|[\w.-]*\.ct\.sendgrid\.net|[\w.-]*list-manage\.com|[\w.-]*\.r\.(?:sendibt\d|brevo)\.\w+|[\w.-]*mailgun\.\w+|click\.[\w.-]+|[\w.-]*go\.link|links?\.[\w-]+\.(it|com))\//i;

/**
 * Come cliccare "Vedi dettagli": si segue il solo redirect di tracciamento e si legge l'indirizzo dell'annuncio
 * (codice e link). La pagina dell'annuncio non viene scaricata.
 */
export async function resolveListingIds(list: AlertListing[], portal: Portal): Promise<void> {
  for (const a of list) {
    if (a.id || !a.href || !TRACKING_HOSTS.test(a.href)) continue;
    let url = a.href;
    for (let hop = 0; hop < 3 && !portal.listing.test(url); hop++) {
      try {
        const r = await fetch(url, { method: 'GET', redirect: 'manual', headers: { 'User-Agent': 'Mozilla/5.0 (vHouse avvisi email)' }, signal: AbortSignal.timeout(10000) });
        const loc = r.headers.get('location');
        await r.body?.cancel().catch(() => undefined);
        if (!loc) break;
        url = new URL(loc, url).toString();
      } catch {
        break;
      }
    }
    const m = portal.listing.exec(unwrap(url));
    if (m) {
      a.id = m[1];
      a.url = portal.url(m[1], m[0]);
    }
  }
}

/** Stato dell'immobile scritto nell'avviso ("Lusso", "Ottimo / Ristrutturato", "Da ristrutturare"…). */
function conditionOf(t: string): PropertyCondition | undefined {
  const s = t.toLowerCase();
  if (/da ristrutturar/.test(s)) return 'DA_RISTRUTTURARE';
  if (/nuovo|in costruzione/.test(s)) return 'NUOVA_COSTRUZIONE';
  if (/ristrutturat/.test(s)) return 'RISTRUTTURATO';
  if (/lusso|ottim/.test(s)) return 'OTTIMO';
  if (/buono|abitabile/.test(s)) return 'BUONO';
  return undefined;
}

/** Annuncio dell'email → immobile. Senza prezzo o superficie l'annuncio viene saltato. */
export function alertToProperty(a: AlertListing, subject: string): { item?: NormalizedPropertyInput; skip?: string } {
  const t = a.text;
  const price = num(/€\s*([\d.]+(?:,\d+)?)/.exec(t)?.[1] ?? /([\d.]{4,})\s*€/.exec(t)?.[1]);
  const surface = num(/(\d{2,5}(?:,\d+)?)\s*(?:m²|m2|mq|metri quadr)/i.exec(t)?.[1]);
  if (!price) return { skip: 'prezzo mancante' };
  if (!surface) return { skip: 'superficie mancante' };
  const lines = t.split('\n');
  // titolo: la riga più descrittiva senza prezzo (es. "Trilocale via Ugo Amaldi, Marconi, Roma")
  const title =
    a.title ||
    lines
      .filter((l) => !/€|^\d|^(vedi|scopri|guarda|nuovo|ribasso|mostra)/i.test(l) && l.length >= 12 && l.length <= 160)
      .sort((x, y) => Number(/,/.test(y)) - Number(/,/.test(x)) || y.length - x.length)[0] || `Annuncio ${a.portal} ${a.id}`;
  // senza codice (redirect non risolto): chiave stabile da titolo, prezzo e superficie
  const id = a.id || `h${crypto.createHash('sha1').update(`${title}|${price}|${surface}`).digest('hex').slice(0, 16)}`;
  const rooms = num(/(\d{1,2})\s*local/i.exec(t)?.[1]) ?? num(/(\d{1,2})\+?\s*vani/i.exec(t)?.[1]);
  const bathrooms = num(/(\d)\s*bagn/i.exec(t)?.[1]);
  const floor = /piano\s+([\w-]+)/i.exec(t)?.[1];
  const low = `${subject} ${t}`.toLowerCase();
  const contractType = /\baffitt|\/mese|al mese/.test(low) ? 'AFFITTO' : 'VENDITA';
  const geo = detectGeo(title, t);
  const street = /\b((?:via|viale|piazza|piazzale|largo|vicolo|corso|lungotevere|circonvallazione|borgo|salita|strada)\s[^,\n]{3,60})/i.exec(title)?.[1];
  return {
    item: {
      externalId: `${a.portal}-${id}`,
      originalUrl: a.url || undefined,
      images: a.image ? [a.image] : undefined,
      condition: conditionOf(t),
      title: title.slice(0, 160),
      propertyType: detectPropertyType(title),
      price: Math.round(price),
      surfaceSqm: Math.round(surface),
      rooms: rooms ? Math.round(rooms) : undefined,
      bathrooms: bathrooms ? Math.round(bathrooms) : undefined,
      floor,
      comune: geo.comune || 'Roma',
      quartiere: geo.quartiere,
      address: street?.trim(),
      isAddressVerified: false,
      description: `${t.slice(0, 1500)}\nAnnuncio ricevuto con l'avviso email di ${a.portal}`,
      contractType,
      advertiserType: /\bprivat[oi]\b/.test(low) ? 'PRIVATO' : 'AGENZIA',
      portal: a.portal,
      isDemoData: false,
      areaDetected: geo.inArea,
    },
  };
}

export interface AlertsResult {
  emails: number;
  listings: number;
  skipped: Record<string, number>;
  import?: ImportSummary;
  /** notifiche "Nuovo annuncio" create */
  notified?: number;
  /** email di Immobiliare.it cancellate dopo l'import */
  deleted?: number;
}

/** Legge gli avvisi degli ultimi giorni e importa gli annunci (gli annunci già presenti vengono aggiornati). */
export async function importListingAlerts(days = LOOKBACK_DAYS): Promise<AlertsResult> {
  const cred = credentials();
  if (!cred) throw new Error('Casella email non configurata (IMAP_USER / IMAP_PASSWORD)');
  const client = new ImapFlow({ host: 'imap.gmail.com', port: 993, secure: true, auth: cred, logger: false });
  const out: AlertsResult = { emails: 0, listings: 0, skipped: {} };
  const items = new Map<string, NormalizedPropertyInput>();
  /** email di Immobiliare.it lette con annunci: dopo l'import vanno nel cestino di Gmail */
  const readUids: number[] = [];
  let box = 'INBOX';
  await client.connect();
  try {
    // tutta la posta, non solo la Posta in arrivo: i filtri di Gmail possono archiviare o etichettare gli avvisi
    box = await allMailPath(client);
    const lock = await client.getMailboxLock(box);
    try {
      const since = new Date(Date.now() - days * 86400000);
      for (const portal of PORTALS) {
        const uids = await client.search({ from: portal.from, since }, { uid: true });
        if (!uids || !uids.length) continue;
        for await (const msg of client.fetch(uids, { source: true }, { uid: true })) {
          if (!msg.source) continue;
          const mail = await simpleParser(msg.source);
          if (!mail.html) continue;
          let found = listingsFromEmail(mail.html, portal);
          // RadarCase: se l'email porta i link agli annunci dei portali, si usano quelli (stesso codice degli altri avvisi)
          if (!found.length && portal.alsoPortals) {
            for (const other of PORTALS.filter((x) => !x.alsoPortals)) {
              const f = listingsFromEmail(mail.html, other);
              if (f.length) {
                found = f;
                break;
              }
            }
          }
          if (!found.length) continue;
          await resolveListingIds(found, PORTALS.find((x) => x.name === found[0].portal) || portal);
          out.emails++;
          if (portal.name === 'immobiliare') readUids.push(msg.uid);
          for (const a of found) {
            const r = alertToProperty(a, mail.subject || '');
            if (r.item) items.set(r.item.externalId, r.item);
            else out.skipped[r.skip!] = (out.skipped[r.skip!] || 0) + 1;
          }
        }
      }
    } finally {
      lock.release();
    }
  } finally {
    await client.logout().catch(() => undefined);
  }
  out.listings = items.size;
  if (items.size) {
    await prisma.source.upsert({
      where: { code: ALERTS_SOURCE.code },
      update: {},
      create: {
        code: ALERTS_SOURCE.code,
        name: ALERTS_SOURCE.name,
        type: 'AUTHORIZED_FEED',
        status: 'ACTIVE',
        authorizationStatus: 'Avvisi email inviati dai portali alla casella di vHouse (ricerche salvate)',
        syncFrequencyMins: 15,
      },
    });
    out.import = await ingestPropertiesForSource(ALERTS_SOURCE.code, [...items.values()]);
    // immobili nati da un avviso: titolo e descrizione seguono l'ultima lettura (corregge letture precedenti sbagliate)
    for (const it of items.values()) {
      await prisma.property
        .updateMany({
          where: {
            title: { not: it.title },
            listings: { some: { externalId: it.externalId, source: { code: ALERTS_SOURCE.code } } },
            NOT: { listings: { some: { source: { code: { not: ALERTS_SOURCE.code } } } } },
          },
          data: { title: it.title, description: it.description },
        })
        .catch(() => undefined);
    }
    // notifica "Nuovo annuncio" agli utenti, secondo i filtri di ciascuno
    out.notified = await notifyNewAlertListings(out.import.createdIds || []).catch((err) => {
      console.error('[Avvisi email] notifiche non create:', err instanceof Error ? err.message : err);
      return 0;
    });
  }
  // import riuscito: le email di Immobiliare.it già caricate vengono cancellate dall'account Gmail (cestino)
  if (readUids.length) {
    out.deleted = await trashEmails(cred, readUids, box).catch((err) => {
      console.error('[Avvisi email] email non cancellate:', err instanceof Error ? err.message : err);
      return 0;
    });
  }
  return out;
}

/** Cartella "Tutti i messaggi" di Gmail (special-use \\All); se manca, la Posta in arrivo. */
async function allMailPath(client: ImapFlow): Promise<string> {
  const boxes = await client.list();
  return boxes.find((b) => b.specialUse === '\\All')?.path || 'INBOX';
}

/** Sposta le email nel cestino di Gmail (cartella con special-use \Trash, es. "[Gmail]/Cestino"). */
async function trashEmails(cred: { user: string; pass: string }, uids: number[], box = 'INBOX'): Promise<number> {
  const client = new ImapFlow({ host: 'imap.gmail.com', port: 993, secure: true, auth: cred, logger: false });
  await client.connect();
  try {
    const boxes = await client.list();
    const trash = boxes.find((b) => b.specialUse === '\\Trash')?.path;
    if (!trash) throw new Error('cartella Cestino non trovata');
    const lock = await client.getMailboxLock(box);
    try {
      const res = await client.messageMove(uids, trash, { uid: true });
      return res ? (res.uidMap?.size ?? uids.length) : 0;
    } finally {
      lock.release();
    }
  } finally {
    await client.logout().catch(() => undefined);
  }
}

let started = false;
let running = false;

/** Ogni 15 minuti: nuovi annunci dagli avvisi email (gli avvisi "immediati" arrivano più volte al giorno). */
export function startListingAlertsScheduler() {
  if (started) return;
  started = true;
  if (!isAlertsMailboxConfigured()) {
    console.log('[Avvisi email] casella non configurata: lettura avvisi disattivata');
    return;
  }
  // in sviluppo la casella è quella vera: leggerla sposterebbe nel cestino email destinate alla produzione
  if (process.env.NODE_ENV !== 'production' && !process.env.ALERTS_IN_DEV) {
    console.log('[Avvisi email] ambiente di sviluppo: lettura avvisi disattivata (ALERTS_IN_DEV=1 per attivarla)');
    return;
  }
  console.log('[Avvisi email] lettura avvisi dei portali attiva (ogni 15 minuti)');
  const tick = () => {
    if (running) return;
    running = true;
    importListingAlerts()
      .then((r) => r.listings && console.log('[Avvisi email]', JSON.stringify({ email: r.emails, annunci: r.listings, creati: r.import?.created, aggiornati: r.import?.updated, uniti: r.import?.merged, notifiche: r.notified, cancellate: r.deleted, saltati: r.skipped })))
      .catch((err) => console.error('[Avvisi email] errore:', err instanceof Error ? err.message : err))
      .finally(() => (running = false));
  };
  setTimeout(tick, 60_000);
  setInterval(tick, 15 * 60 * 1000);
}

export interface InboxEntry {
  date: string | null;
  from: string;
  subject: string;
  attachments: { name: string; size: number; type: string }[];
  /** mittente gestito (avvisi dei portali) */
  handled: boolean;
  /** etichette Gmail (cartelle) dell'email */
  labels?: string[];
  /** per le email dei portali: perché vengono lette o no */
  parse?: { html: boolean; blocks: number; listings: number; withId: number; hosts: Record<string, number>; paths: string[] };
}

/**
 * Elenco delle email nella casella (ultimi giorni), per capire cosa arriva e non viene letto:
 * solo intestazioni e nomi degli allegati, niente testi.
 */
export async function inboxReport(days = 14, mailbox = 'INBOX'): Promise<InboxEntry[]> {
  const cred = credentials();
  if (!cred) throw new Error('Casella email non configurata (IMAP_USER / IMAP_PASSWORD)');
  const client = new ImapFlow({ host: 'imap.gmail.com', port: 993, secure: true, auth: cred, logger: false });
  const out: InboxEntry[] = [];
  await client.connect();
  try {
    // 'ALL' = tutta la posta (cartella speciale \\All di Gmail), con le etichette di ogni email
    let box = mailbox;
    if (mailbox === 'ALL') box = await allMailPath(client);
    const lock = await client.getMailboxLock(box);
    try {
      const uids = await client.search({ since: new Date(Date.now() - days * 86400000) }, { uid: true });
      if (uids && uids.length) {
        for await (const msg of client.fetch(uids.slice(-150), { envelope: true, bodyStructure: true, source: true, labels: true }, { uid: true })) {
          const from = msg.envelope?.from?.[0]?.address || '';
          const attachments: InboxEntry['attachments'] = [];
          const walk = (n: unknown) => {
            const node = n as { disposition?: string; dispositionParameters?: { filename?: string }; parameters?: { name?: string }; size?: number; type?: string; childNodes?: unknown[] } | undefined;
            if (!node) return;
            const name = node.dispositionParameters?.filename || node.parameters?.name;
            if (name && (node.disposition === 'attachment' || node.disposition === 'inline' || !node.childNodes)) attachments.push({ name, size: node.size || 0, type: node.type || '' });
            for (const c of node.childNodes || []) walk(c);
          };
          walk(msg.bodyStructure);
          const portal = PORTALS.find((p) => from.toLowerCase().endsWith(p.from));
          let parse: InboxEntry['parse'];
          if (portal && msg.source) {
            const mail = await simpleParser(msg.source);
            const html = typeof mail.html === 'string' ? mail.html : '';
            const found = html ? listingsFromEmail(html, portal) : [];
            const hosts: Record<string, number> = {};
            const paths = new Set<string>();
            for (const a of html.matchAll(/<a\b[^>]*href\s*=\s*["']([^"']+)["']/gi)) {
              try {
                const u = new URL(unwrap(a[1]));
                hosts[u.hostname] = (hosts[u.hostname] || 0) + 1;
                // solo il tipo di percorso (numeri e codici sostituiti), mai parametri o token
                if (paths.size < 12) paths.add(u.hostname + u.pathname.replace(/[0-9a-f]{8,}|\d+/gi, '#').slice(0, 60));
              } catch {}
            }
            parse = { html: Boolean(html), blocks: html.split(/class=["']realEstateBlock["']/i).length - 1, listings: found.length, withId: found.filter((f) => f.id).length, hosts, paths: [...paths] };
          }
          out.push({
            date: msg.envelope?.date ? new Date(msg.envelope.date).toISOString() : null,
            from,
            subject: msg.envelope?.subject || '',
            attachments,
            handled: Boolean(portal),
            ...(parse ? { parse } : {}),
            ...(msg.labels?.size ? { labels: [...msg.labels] } : {}),
          });
        }
      }
    } finally {
      lock.release();
    }
  } finally {
    await client.logout().catch(() => undefined);
  }
  return out.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
}
