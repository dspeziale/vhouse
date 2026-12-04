import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';
import { prisma } from '@/lib/prisma';
import { ingestPropertiesForSource, type ImportSummary } from '@/lib/connectors/importer';
import { cleanText, decodeEntities, detectGeo, detectPropertyType } from '@/lib/connectors/listing-extract';
import type { NormalizedPropertyInput } from '@/lib/connectors/types';

/**
 * Avvisi email dei portali (ricerche salvate su Immobiliare.it, Idealista, Casa.it) letti dalla casella Gmail
 * di vHouse via IMAP: ogni annuncio citato nell'email diventa un immobile. Nessun accesso ai siti dei portali:
 * si usa solo quello che il portale stesso manda per email all'utente iscritto.
 * Credenziali (password per le app di Gmail): IMAP_USER / IMAP_PASSWORD, oppure GMAIL_USER / GMAIL_APP_PASSWORD,
 * oppure SMTP_USER / SMTP_PASS se SMTP_HOST è Gmail.
 */

export const ALERTS_SOURCE = { code: 'avvisi-email', name: 'Avvisi email portali (ricerche salvate)' };

interface Portal {
  name: string;
  /** mittente delle email (dominio) */
  from: string;
  /** link a un annuncio, anche dentro un link di tracciamento già decodificato */
  listing: RegExp;
  url: (id: string) => string;
}

const PORTALS: Portal[] = [
  { name: 'immobiliare', from: 'immobiliare.it', listing: /immobiliare\.it\/annunci\/(\d{5,})/, url: (id) => `https://www.immobiliare.it/annunci/${id}/` },
  { name: 'idealista', from: 'idealista.it', listing: /idealista\.it\/immobile\/(\d{5,})/, url: (id) => `https://www.idealista.it/immobile/${id}/` },
  { name: 'casa.it', from: 'casa.it', listing: /casa\.it\/immobili\/(\d{5,})/, url: (id) => `https://www.casa.it/immobili/${id}/` },
];

/** Giorni di posta riletti a ogni giro: gli annunci già importati vengono solo aggiornati. */
const LOOKBACK_DAYS = 3;

function credentials(): { user: string; pass: string } | null {
  // casella dedicata alla sola lettura degli avvisi (non attiva l'invio delle notifiche email)
  const iUser = process.env.IMAP_USER?.trim();
  const iPass = process.env.IMAP_PASSWORD?.replace(/\s+/g, '');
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
  id: string;
  url: string;
  text: string;
}

/**
 * Annunci di un'email: per ogni annuncio il testo del blocco HTML che va dal suo primo link al primo link
 * dell'annuncio successivo (foto, prezzo, titolo, locali, superficie).
 */
export function listingsFromEmail(html: string, portal: Portal): AlertListing[] {
  const anchors = [...html.matchAll(/<a\b[^>]*href\s*=\s*["']([^"']+)["']/gi)];
  const firsts: { id: string; index: number }[] = [];
  const seen = new Set<string>();
  for (const a of anchors) {
    const m = portal.listing.exec(unwrap(a[1]));
    if (!m || seen.has(m[1])) continue;
    seen.add(m[1]);
    firsts.push({ id: m[1], index: a.index ?? 0 });
  }
  return firsts.map((f, i) => {
    const block = html.slice(f.index, firsts[i + 1]?.index ?? Math.min(html.length, f.index + 6000));
    const text = cleanText(block.replace(/<(style|script)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<\/(td|tr|p|div|h\d|li|table)>/gi, '\n'))
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .join('\n');
    return { portal: portal.name, id: f.id, url: portal.url(f.id), text };
  });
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
    lines
      .filter((l) => !/€|^\d|^(vedi|scopri|guarda|nuovo|ribasso|mostra)/i.test(l) && l.length >= 12 && l.length <= 160)
      .sort((x, y) => Number(/,/.test(y)) - Number(/,/.test(x)) || y.length - x.length)[0] || `Annuncio ${a.portal} ${a.id}`;
  const rooms = num(/(\d{1,2})\s*local/i.exec(t)?.[1]) ?? num(/(\d{1,2})\+?\s*vani/i.exec(t)?.[1]);
  const bathrooms = num(/(\d)\s*bagn/i.exec(t)?.[1]);
  const floor = /piano\s+([\w-]+)/i.exec(t)?.[1];
  const low = `${subject} ${t}`.toLowerCase();
  const contractType = /\baffitt|\/mese|al mese/.test(low) ? 'AFFITTO' : 'VENDITA';
  const geo = detectGeo(title, t);
  const street = /\b((?:via|viale|piazza|piazzale|largo|vicolo|corso|lungotevere|circonvallazione|borgo|salita|strada)\s[^,\n]{3,60})/i.exec(title)?.[1];
  return {
    item: {
      externalId: `${a.portal}-${a.id}`,
      originalUrl: a.url,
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
      areaDetected: geo.inRomaProvince,
    },
  };
}

export interface AlertsResult {
  emails: number;
  listings: number;
  skipped: Record<string, number>;
  import?: ImportSummary;
}

/** Legge gli avvisi degli ultimi giorni e importa gli annunci (gli annunci già presenti vengono aggiornati). */
export async function importListingAlerts(days = LOOKBACK_DAYS): Promise<AlertsResult> {
  const cred = credentials();
  if (!cred) throw new Error('Casella email non configurata (IMAP_USER / IMAP_PASSWORD)');
  const client = new ImapFlow({ host: 'imap.gmail.com', port: 993, secure: true, auth: cred, logger: false });
  const out: AlertsResult = { emails: 0, listings: 0, skipped: {} };
  const items = new Map<string, NormalizedPropertyInput>();
  await client.connect();
  try {
    const lock = await client.getMailboxLock('INBOX');
    try {
      const since = new Date(Date.now() - days * 86400000);
      for (const portal of PORTALS) {
        const uids = await client.search({ from: portal.from, since }, { uid: true });
        if (!uids || !uids.length) continue;
        for await (const msg of client.fetch(uids, { source: true }, { uid: true })) {
          if (!msg.source) continue;
          const mail = await simpleParser(msg.source);
          if (!mail.html) continue;
          const found = listingsFromEmail(mail.html, portal);
          if (!found.length) continue;
          out.emails++;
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
  }
  return out;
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
  console.log('[Avvisi email] lettura avvisi dei portali attiva (ogni 15 minuti)');
  const tick = () => {
    if (running) return;
    running = true;
    importListingAlerts()
      .then((r) => r.listings && console.log('[Avvisi email]', JSON.stringify({ email: r.emails, annunci: r.listings, creati: r.import?.created, aggiornati: r.import?.updated, uniti: r.import?.merged, saltati: r.skipped })))
      .catch((err) => console.error('[Avvisi email] errore:', err instanceof Error ? err.message : err))
      .finally(() => (running = false));
  };
  setTimeout(tick, 60_000);
  setInterval(tick, 15 * 60 * 1000);
}
