import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { extractNoticePhone, NOTICE_SOURCE } from './gazzetta';

/**
 * Telefono ed email dei curatori delle eredità giacenti, da fonti che abbiamo già e possiamo usare:
 * 1. l'atto stesso in Gazzetta Ufficiale (a volte il curatore scrive tel. e PEC);
 * 2. un altro atto dello stesso curatore (gli stessi avvocati vengono nominati più volte);
 * 3. gli annunci d'asta già letti da vHouse, dove lo stesso professionista compare come delegato o custode.
 * Gli albi degli avvocati (Ordine di Roma, CNF) non si leggono in automatico: robots.txt e termini d'uso lo vietano.
 */

const TITLES = new Set(['avv', 'avvocato', 'avvocatessa', 'avvssa', 'dott', 'dottssa', 'dottoressa', 'dottore', 'dr', 'dssa', 'notaio', 'rag', 'prof', 'sig', 'sigra', 'ing', 'arch', 'geom', 'il', 'la', 'del', 'curatore']);

/** Chiave del nome: senza titoli, accenti e punteggiatura, parole in ordine alfabetico ("Avv. ROSSI Mario" = "avv. Mario Rossi"). */
export function curatorKey(name: string | null | undefined): string | undefined {
  if (!name) return undefined;
  const words = name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[.'’]/g, ' ')
    .replace(/[^a-z\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 1 && !TITLES.has(w));
  // "avv.ssa" diventa "avv ssa": "ssa" non è un nome
  const clean = words.filter((w) => w !== 'ssa');
  if (clean.length < 2 || clean.length > 5) return undefined;
  return [...new Set(clean)].sort().join(' ');
}

const ROLE_RE = /delegat|custode|curatore|professionista|liquidatore|avv|notai/i;
const TITLE_RE = /^\s*(avv|dott|dr|notaio|rag)\b/i;
// fissi del Lazio (06 Roma, 07xx Civitavecchia, Tivoli, Latina...) o cellulari
const LAZIO_OR_MOBILE = /^(\+39)?(06|07|3)/;

interface Found {
  phone?: string;
  email?: string;
  source: string;
}

export interface CuratorContactsResult {
  notices: number;
  withPhone: number;
  withEmail: number;
  updated: number;
  fromNotice: number;
  fromOtherNotice: number;
  fromListings: number;
}

/** Completa telefono ed email dei curatori su tutti gli atti. */
export async function enrichCuratorContacts(): Promise<CuratorContactsResult> {
  const notices = await prisma.inheritanceNotice.findMany({
    select: { id: true, curatorName: true, curatorEmail: true, curatorPhone: true, curatorContactSource: true, text: true, publishedAt: true },
    orderBy: { publishedAt: 'desc' },
  });

  // 1. recapiti scritti nell'atto: sempre dal testo, mai dai valori già salvati (che possono venire da altre fonti)
  const own = new Map<string, Found>();
  for (const n of notices) {
    const phone = extractNoticePhone(n.text);
    const email = [...new Set((n.text.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g) || []).map((e) => e.replace(/\.$/, '')))].slice(0, 2).join(', ') || undefined;
    if (phone || email) own.set(n.id, { phone, email, source: NOTICE_SOURCE });
  }

  // 2. per curatore: il primo atto (più recente) con un recapito
  const byCurator = new Map<string, Found>();
  for (const n of notices) {
    const k = curatorKey(n.curatorName);
    const f = own.get(n.id);
    if (!k || !f) continue;
    const prev = byCurator.get(k);
    byCurator.set(k, { phone: prev?.phone || f.phone, email: prev?.email || f.email, source: prev?.source || 'Gazzetta Ufficiale (altro atto dello stesso curatore)' });
  }

  // 3. professionisti negli annunci d'asta (delegati, custodi...), con il link all'annuncio
  const wanted = new Set(notices.map((n) => curatorKey(n.curatorName)).filter((k): k is string => Boolean(k)));
  const fromAds = new Map<string, Found>();
  const listings = await prisma.propertyListing.findMany({
    where: { contacts: { not: Prisma.DbNull } },
    select: { contacts: true, originalUrl: true },
    orderBy: { lastSeenAt: 'desc' },
  });
  for (const l of listings) {
    if (!Array.isArray(l.contacts)) continue;
    for (const c of l.contacts as { role?: string; name?: string; phone?: string; mobile?: string; email?: string }[]) {
      if (!c?.name || !(ROLE_RE.test(c.role || '') || TITLE_RE.test(c.name))) continue;
      const k = curatorKey(c.name);
      if (!k || !wanted.has(k)) continue;
      const phone = c.phone || c.mobile;
      if (!phone && !c.email) continue;
      // i nostri tribunali sono nel Lazio: un fisso di un'altra regione è quasi certamente un omonimo
      if (phone && !LAZIO_OR_MOBILE.test(phone)) continue;
      const prev = fromAds.get(k);
      let host = '';
      try {
        host = l.originalUrl ? new URL(l.originalUrl).hostname.replace(/^www\./, '') : '';
      } catch {
        /* url non valido */
      }
      fromAds.set(k, {
        phone: prev?.phone || phone,
        email: prev?.email || c.email,
        source: prev?.source || `Annuncio d'asta${host ? ` su ${host}` : ''} (stesso nome, ${c.role || 'professionista'})${l.originalUrl ? ` · ${l.originalUrl}` : ''}`,
      });
    }
  }

  const res: CuratorContactsResult = { notices: notices.length, withPhone: 0, withEmail: 0, updated: 0, fromNotice: 0, fromOtherNotice: 0, fromListings: 0 };
  for (const n of notices) {
    const k = curatorKey(n.curatorName);
    const mine = own.get(n.id);
    const other = k ? byCurator.get(k) : undefined;
    const ad = k ? fromAds.get(k) : undefined;
    const phone = mine?.phone || other?.phone || ad?.phone;
    const email = mine?.email || other?.email || ad?.email;
    if (phone) res.withPhone++;
    if (email) res.withEmail++;
    if (!phone && !email) {
      // nessuna fonte (più): via eventuali recapiti rimasti da un abbinamento non più valido
      if (n.curatorPhone || n.curatorEmail || n.curatorContactSource) {
        await prisma.inheritanceNotice.update({ where: { id: n.id }, data: { curatorPhone: null, curatorEmail: null, curatorContactSource: null } });
        res.updated++;
      }
      continue;
    }
    const source = [
      mine?.phone || mine?.email ? NOTICE_SOURCE : null,
      (!mine?.phone && other?.phone) || (!mine?.email && other?.email) ? other?.source : null,
      (!mine?.phone && !other?.phone && ad?.phone) || (!mine?.email && !other?.email && ad?.email) ? ad?.source : null,
    ]
      .filter(Boolean)
      .filter((s, i, a) => a.indexOf(s) === i)
      .join(' + ');
    if (mine) res.fromNotice++;
    else if (other) res.fromOtherNotice++;
    else res.fromListings++;
    if (phone !== n.curatorPhone || email !== n.curatorEmail || source !== n.curatorContactSource) {
      await prisma.inheritanceNotice.update({ where: { id: n.id }, data: { curatorPhone: phone ?? null, curatorEmail: email ?? null, curatorContactSource: source.slice(0, 500) || null } });
      res.updated++;
    }
  }
  return res;
}
