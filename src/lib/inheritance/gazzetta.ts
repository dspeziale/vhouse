import { prisma } from '@/lib/prisma';
import { CRAWLER_USER_AGENT } from '@/lib/connectors/web-crawler';
import { normalizePhone } from '@/lib/connectors/contact-extract';

/**
 * Eredità giacenti dalla Gazzetta Ufficiale, Parte II (annunzi giudiziari, sezione "Eredità").
 *
 * - Elenco dei numeri dall'archivio annuale, sommario di ogni numero (/eli/gu/AAAA/MM/GG/N/p2/html),
 *   testo dell'atto solo per i tribunali di Roma, Tivoli, Velletri e Civitavecchia.
 * - Richieste lente (2 s) con user agent dichiarato; ci si ferma su 403/429/5xx.
 * - Dati minimi: si tolgono codice fiscale e data/luogo di nascita del defunto dal testo salvato.
 */

const BASE = 'https://www.gazzettaufficiale.it';
const DELAY_MS = 2000;
export const INHERITANCE_TRIBUNALI = /\b(ROMA|TIVOLI|VELLETRI|CIVITAVECCHIA|LATINA|FROSINONE|CASSINO|VITERBO|RIETI)\b/i;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

class StopError extends Error {}

async function get(url: string): Promise<string> {
  const r = await fetch(url, { headers: { 'User-Agent': CRAWLER_USER_AGENT, Accept: 'text/html' }, signal: AbortSignal.timeout(30000), redirect: 'follow' });
  if (r.status === 403 || r.status === 429 || r.status >= 500) throw new StopError(`Gazzetta Ufficiale: HTTP ${r.status}`);
  if (!r.ok) return '';
  return r.text();
}

const decode = (s: string) =>
  s
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#39;|&apos;|&rsquo;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&agrave;/g, 'à')
    .replace(/&egrave;/g, 'è')
    .replace(/&eacute;/g, 'é')
    .replace(/&igrave;/g, 'ì')
    .replace(/&ograve;/g, 'ò')
    .replace(/&ugrave;/g, 'ù')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
const clean = (s: string) => decode(s.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();

export interface IssueRef {
  date: string; // AAAA-MM-GG
  number: number;
}

/** Numeri della Parte II pubblicati in un anno (dall'archivio completo). */
export async function listIssues(year: number): Promise<IssueRef[]> {
  const html = await get(`${BASE}/ricercaArchivioCompleto/parte_seconda/${year}`);
  const out = new Map<string, IssueRef>();
  for (const m of html.matchAll(/dataPubblicazioneGazzetta=(\d{4}-\d{2}-\d{2})&(?:amp;)?numeroGazzetta=(\d+)/g)) {
    out.set(`${m[1]}/${m[2]}`, { date: m[1], number: Number(m[2]) });
  }
  return [...out.values()];
}

export interface IssueEntry {
  code: string;
  issuer: string;
  title: string;
}

/** Annunzi della sezione "Eredità" nel sommario di un numero. */
export function parseIssueEntries(html: string): IssueEntry[] {
  const out: IssueEntry[] = [];
  for (const sec of html.split(/<span class="emettitore">/).slice(1)) {
    const name = clean(sec.split('</span>')[0]);
    if (!/^eredit/i.test(name)) continue;
    const re = /codiceRedazionale=([A-Z0-9]+)">\s*<span class="data">([\s\S]*?)<\/span>\s*<\/a>\s*<a[^>]*>([\s\S]*?)\(\s*[A-Z0-9]+\s*\)/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(sec))) out.push({ code: m[1], issuer: clean(m[2]), title: clean(m[3]) });
  }
  return out;
}

const STREET = String.raw`(?:via|viale|v\.le|piazza|p\.zza|p\.za|piazzale|largo|corso|vicolo|lungotevere|circonvallazione|strada|borgo|salita|località|loc\.)`;

export interface ParsedNotice {
  kind: string;
  rg?: string;
  deceasedName: string;
  deathPlace?: string;
  deathDate?: string;
  lastAddress?: string;
  comune?: string;
  curatorName?: string;
  curatorAddress?: string;
  curatorEmail?: string;
  curatorPhone?: string;
  text: string;
}

/** Toglie codice fiscale e dati di nascita (non servono per il lavoro e sono dati personali). */
export function redact(text: string): string {
  return text
    .replace(/\b(c\.?\s?f\.?|codice fiscale)\s*:?\s*[A-Z]{6}\d{2}[A-Z]\d{2}[A-Z]\d{3}[A-Z]\b/gi, '')
    .replace(/\b[A-Z]{6}\d{2}[A-Z]\d{2}[A-Z]\d{3}[A-Z]\b/g, '')
    .replace(/\bnat[oa]\s+(?:a|ad|in)\s+[^,;]{2,60}?\s+(?:il|in data)\s+[\d./-]+(?:\s+[a-z]+\s+\d{4})?/gi, 'nato/a [omesso]')
    .replace(/\bnat[oa]\s+(?:il|in data)\s+[\d./-]+(?:\s+[a-z]+\s+\d{4})?\s+(?:a|ad|in)\s+[A-ZÀ-Ú][\p{L}'’ ]{1,40}?(?:\s*\([A-Z]{2}\))?(?=[\s,;.])/giu, 'nato/a [omesso]')
    .replace(/\s+,/g, ',')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export const NOTICE_SOURCE = 'Gazzetta Ufficiale (questo atto)';

/** Telefono del curatore scritto nell'atto ("tel. 06/8610471", "Telefono:0689714507", "cell. 333 1234567"). Il fax no. */
export function extractNoticePhone(text: string): string | undefined {
  const re = /\b(?:tel(?:efono|\.)?|cell(?:ulare|\.)?|mob(?:ile|\.)?)\s*(?:\/\s*fax)?\s*[:.]?\s*((?:\+|00)?(?:39)?[\s.]?(?:0\d[\d\s./-]{4,12}\d|3\d{2}[\s./-]?\d{3}[\s./-]?\d{3,4}))/gi;
  for (const m of text.matchAll(re)) {
    const phone = normalizePhone(m[1]);
    if (phone) return phone;
  }
  return undefined;
}

export function parseNotice(title: string, rawText: string): ParsedNotice {
  const t = rawText;
  const lower = `${title} ${t}`.toLowerCase();
  const kind = /chiusura/.test(title.toLowerCase())
    ? 'CHIUSURA'
    : /\b(vendita|alienazion|asta|incanto)\b/.test(lower)
      ? 'VENDITA'
      : /(dichiarazion[ei] di credito|art\.?\s*498|graduazion|liquidazione|creditori)/.test(lower)
        ? 'CREDITORI'
        : /(nomina|dichiarat[oa]\s+giacente|ha dichiarato giacente|curatore)/.test(lower)
          ? 'NOMINA'
          : 'ALTRO';
  const rg =
    `${title} ${t}`.match(/R\.?\s?G\.?(?:\s*V\.?\s?G\.?)?(?:\s*Vol\.?)?(?:\s*(?:n\.?|nr\.?|num\.?))?\s*(\d{1,6}\s*\/\s*\d{2,4})/i)?.[1] ||
    `${title} ${t}`.match(/\bN\.?\s*(\d{1,6}\/\d{4})\s*(?:R\.?\s?G\.?)?\s*V\.?\s?G/i)?.[1] ||
    `${title} ${t}`.match(/\bProc\.?\s*(?:n\.?)?\s*(\d{1,6}\/\d{4})/i)?.[1];
  const deceasedName =
    title
      .match(/giacent[ei](?:\s+riunite)?\s+(?:di|del(?:la)?|dei)\s+(?:(?:sig(?:nora|nor|\.ra|\.)?|defunt[oa])\s+)?(.+?)(?:\s+-\s+|\s*\bR\.?\s?G\b|\s+N\.\s*\d|\s+Proc\.|\s*\(|$)/i)?.[1]
      ?.replace(/\s+/g, ' ')
      .trim() || title.slice(0, 80);
  const deathA = t.match(/decedut[oa]\s+(?:a|ad|in)\s+([A-ZÀ-Ú][\p{L}'’ ]{1,40}?)(?:\s*\([A-Z]{2}\))?\s*,?\s+(?:il|in data)\s+([\d]{1,2}[./-]\d{1,2}[./-]\d{2,4}|\d{1,2}\s+[a-z]+\s+\d{4})/iu);
  const deathB = t.match(/decedut[oa]\s+(?:il|in data)\s+([\d]{1,2}[./-]\d{1,2}[./-]\d{2,4}|\d{1,2}\s+[a-z]+\s+\d{4})\s+(?:a|ad|in)\s+([A-ZÀ-Ú][\p{L}'’ ]{1,40}?)(?=\s*\(|[\s,;.])/iu);
  const death = deathA ? [deathA[0], deathA[1], deathA[2]] : deathB ? [deathB[0], deathB[2], deathB[1]] : null;
  // ultima residenza/domicilio: via dopo "residen…"/"domicili…"
  let lastAddress: string | undefined;
  let comune: string | undefined;
  // per gli indirizzi: "n. 35" e le iniziali ("Via G. Antonelli") senza punto, che altrimenti chiuderebbe l'indirizzo
  const ta = t.replace(/\b(n|nr|civ|[A-Z])\.\s*(?=[\dA-Z])/g, '$1 ');
  const res = ta.match(/(ultim[oa]\s+(?:residenza|domicilio)|residente|domiciliat[oa]|residenza)([\s\S]{0,160})/i);
  if (res) {
    const seg = res[2];
    comune = seg.match(/^\s*(?:in\s+vita\s+)?(?:in|a)\s+([A-ZÀ-Ú][\p{L}'’]+(?:\s+[A-ZÀ-Ú][\p{L}'’]+){0,3})/u)?.[1];
    const st =
      seg.match(new RegExp(String.raw`(${STREET}\s+[^,;()\d]{2,60}?,?\s*(?:n|nr|civico)?\s*\d+[a-zA-Z]?(?:[/-][a-zA-Z0-9]+)?)`, 'i')) ||
      seg.match(new RegExp(String.raw`(${STREET}\s+[^,;()\d]{2,60}?)(?=\s*[,;.()]|\s+(?:e|con|int|scala|piano)\b|$)`, 'i'));
    if (st) lastAddress = st[1].replace(/\s+/g, ' ').trim();
  }
  const cur = t.match(/curatore\s+(?:l['’]\s*|dell['’]\s*|il\s+|la\s+|nella persona dell['’]\s*|nominat[oa]\s+(?:l['’]\s*)?)?((?:avv(?:ocato|\.ssa)?\.?|dott(?:\.ssa|ssa|\.)?|dr\.?|notaio|rag\.?|prof\.?)\s*[A-ZÀ-Ú][\p{L}'’.]+(?:\s+[A-ZÀ-Ú][\p{L}'’.]+){0,3})/u);
  const studio =
    ta.match(/con\s+studio\s+in\s+([^;\d]{3,100}?,?\s*(?:n|nr|civico)?\s*\d+[a-zA-Z]?(?:[/-][a-zA-Z0-9]+)?)/i) ||
    ta.match(/con\s+studio\s+in\s+([^;]{3,100}?)(?=\s*(?:[;.](?:\s|$)|\s+pec\b|\s+tel|\s+e-?mail|\s+Il\s+curatore|$))/i);
  const emails = [...new Set((t.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g) || []).map((e) => e.replace(/\.$/, '')))];
  return {
    kind,
    rg: rg?.replace(/\s+/g, ''),
    deceasedName,
    deathPlace: death?.[1]?.trim(),
    deathDate: death?.[2],
    lastAddress,
    comune: comune || death?.[1]?.trim(),
    curatorName: cur?.[1]?.replace(/\s+/g, ' ').trim(),
    curatorAddress: studio?.[1]?.replace(/\s+/g, ' ').trim(),
    curatorEmail: emails.slice(0, 2).join(', ') || undefined,
    curatorPhone: extractNoticePhone(t),
    text: redact(t),
  };
}

/** Testo di un atto (pagina di dettaglio). */
async function fetchNoticeText(date: string, code: string): Promise<string> {
  const html = await get(`${BASE}/atto/parte_seconda/caricaDettaglioAtto/originario?atto.dataPubblicazioneGazzetta=${date}&atto.codiceRedazionale=${code}`);
  const body = clean(html);
  const start = body.search(/(eredit|nomina\s+curatore|chiusura)/i);
  let text = start >= 0 ? body.slice(start) : body;
  const end = text.indexOf(code);
  if (end > 0) text = text.slice(0, end);
  return text.slice(0, 6000).trim();
}

export const noticeUrl = (date: string, code: string) =>
  `${BASE}/atto/parte_seconda/caricaDettaglioAtto/originario?atto.dataPubblicazioneGazzetta=${date}&atto.codiceRedazionale=${code}`;

const state = globalThis as unknown as { __inheritanceSync?: boolean };

export interface InheritanceSyncResult {
  issues: number;
  created: number;
  remaining: number;
  stopped?: string;
}

/**
 * Legge i numeri non ancora letti (dal più recente), fino a maxIssues per giro.
 * Anno in corso e precedente: lo storico si completa in pochi giri.
 */
export async function syncInheritances(opts: { maxIssues?: number; years?: number[]; onProgress?: (s: string) => void } = {}): Promise<InheritanceSyncResult> {
  if (state.__inheritanceSync) return { issues: 0, created: 0, remaining: 0, stopped: 'Lettura della Gazzetta già in corso' };
  state.__inheritanceSync = true;
  const maxIssues = opts.maxIssues ?? 40;
  const result: InheritanceSyncResult = { issues: 0, created: 0, remaining: 0 };
  try {
    // tribunale salvato con la sezione ("Roma ottava"): solo il nome della sede
    for (const name of ['Roma', 'Tivoli', 'Velletri', 'Civitavecchia']) {
      // anche refusi della Gazzetta ("Triunale di roma", "Civle di roma")
      await prisma.inheritanceNotice.updateMany({ where: { tribunale: { contains: name, mode: 'insensitive' }, NOT: { tribunale: name } }, data: { tribunale: name } });
    }
    const now = new Date();
    const years = opts.years ?? [now.getFullYear(), now.getFullYear() - 1];
    const all: IssueRef[] = [];
    for (const y of years) {
      all.push(...(await listIssues(y)));
      await sleep(DELAY_MS);
    }
    const done = new Set((await prisma.gazzettaIssue.findMany({ select: { id: true } })).map((i) => i.id));
    const todo = all.filter((i) => !done.has(`${i.date}/${i.number}`)).sort((a, b) => b.date.localeCompare(a.date));
    result.remaining = todo.length;
    for (const issue of todo.slice(0, maxIssues)) {
      const [y, m, d] = issue.date.split('-');
      opts.onProgress?.(`Gazzetta ${issue.date} n. ${issue.number}`);
      const html = await get(`${BASE}/eli/gu/${y}/${m}/${d}/${issue.number}/p2/html`);
      await sleep(DELAY_MS);
      const entries = parseIssueEntries(html).filter((e) => INHERITANCE_TRIBUNALI.test(e.issuer));
      let found = 0;
      for (const e of entries) {
        const exists = await prisma.inheritanceNotice.findUnique({ where: { code: e.code }, select: { id: true } });
        if (exists) continue;
        const raw = await fetchNoticeText(issue.date, e.code);
        await sleep(DELAY_MS);
        if (!raw) continue;
        const p = parseNotice(e.title, raw);
        const tribunale = (e.issuer.match(INHERITANCE_TRIBUNALI)?.[1] || 'Roma').toLowerCase();
        await prisma.inheritanceNotice.create({
          data: {
            code: e.code,
            publishedAt: new Date(`${issue.date}T12:00:00Z`),
            issueNumber: issue.number,
            kind: p.kind,
            tribunale: tribunale.charAt(0).toUpperCase() + tribunale.slice(1).toLowerCase(),
            rg: p.rg,
            deceasedName: p.deceasedName.slice(0, 160),
            deathPlace: p.deathPlace,
            deathDate: p.deathDate,
            lastAddress: p.lastAddress,
            comune: p.comune,
            curatorName: p.curatorName,
            curatorAddress: p.curatorAddress,
            curatorEmail: p.curatorEmail,
            curatorPhone: p.curatorPhone,
            curatorContactSource: p.curatorPhone || p.curatorEmail ? NOTICE_SOURCE : undefined,
            title: e.title.slice(0, 300),
            text: p.text,
            url: noticeUrl(issue.date, e.code),
          },
        });
        found++;
        result.created++;
      }
      await prisma.gazzettaIssue.create({ data: { id: `${issue.date}/${issue.number}`, found } });
      result.issues++;
      result.remaining--;
    }
  } catch (err) {
    result.stopped = err instanceof Error ? err.message : String(err);
  } finally {
    state.__inheritanceSync = false;
  }
  return result;
}
