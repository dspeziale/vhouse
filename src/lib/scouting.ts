import { randomUUID } from 'crypto';
import { runCrawl } from '@/lib/connectors/crawl-runner';
import { getAllowedDomains, hostMatches } from '@/lib/connectors/web-crawler';
import { ROMA_PROVINCE_COMUNI } from '@/lib/connectors/listing-extract';
import comuniData from '@/data/italia-comuni.json';
import { describe, searchByCriteria, type ChatCriteria, type ChatResult } from '@/lib/nl-search';

/**
 * Scouting su internet per "Cerca a parole": quando in archivio non c'è nulla che risponda ai criteri,
 * visita subito (in background) le pagine di ricerca dei siti AUTORIZZATI (RE/MAX, Prelios, Engel & Völkers…)
 * mirate su comune e tipologia, importa le schede nuove e rifà la ricerca.
 * I grandi portali (Immobiliare.it, Idealista, Casa.it…) non si leggono in automatico: per quelli
 * si propongono solo i link alla loro ricerca, da aprire a mano.
 */

export interface ScoutJob {
  id: string;
  status: 'RUNNING' | 'DONE' | 'FAILED';
  summary: string;
  startedAt: string;
  finishedAt?: string;
  sites: { url: string; status: 'WAIT' | 'RUNNING' | 'DONE' | 'FAILED'; pages?: number; created?: number; updated?: number; message?: string }[];
  created: number;
  updated: number;
  total?: number;
  relaxed?: boolean;
  items?: ChatResult[];
  message?: string;
}

const g = globalThis as unknown as { __scoutJobs?: Map<string, ScoutJob> };
const JOBS = (g.__scoutJobs ??= new Map());
const PAGES_PER_SITE = 15;
const MAX_SITES = 4;

const slug = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/'/g, '-')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

const PROVINCE_COMUNI = new Map(ROMA_PROVINCE_COMUNI.map((c) => [c.toLowerCase(), c]));
const norm = (x: string) => slug(x).replace(/-/g, ' ');

interface Place {
  name: string;
  prov: string;
  regione: string;
}
// comuni ISTAT delle altre regioni coperte (Toscana, Umbria, Abruzzo, Campania, resto del Lazio): [nome, prov, regione, codice, abitanti, [lat, lon]]
const OTHER_COMUNI = (comuniData as unknown as { comuni: [string, string, string, string, number, number[]][] }).comuni
  .map(([name, prov, regione, , pop]) => ({ name, prov, regione, pop }))
  .sort((a, b) => b.pop - a.pop);

/** Comuni che corrispondono a un luogo non noto: stesso nome, oppure il luogo nel nome ("Garfagnana" → Castelnuovo di Garfagnana). */
function comuniForPlace(place: string): Place[] {
  const k = norm(place);
  const rm = PROVINCE_COMUNI.get(place.toLowerCase());
  if (rm) return [{ name: rm, prov: 'RM', regione: 'Lazio' }];
  const exact = OTHER_COMUNI.filter((c) => norm(c.name) === k);
  const partial = OTHER_COMUNI.filter((c) => norm(c.name) !== k && new RegExp(`(^| )${k}( |$)`).test(norm(c.name)));
  const hits = [...exact, ...partial].slice(0, 2);
  // aggiunge il capoluogo (il comune più popoloso della provincia), dove le agenzie hanno più annunci
  for (const h of [...hits]) {
    const cap = OTHER_COMUNI.find((c) => c.prov === h.prov);
    if (cap && !hits.includes(cap)) hits.push(cap);
  }
  return hits.slice(0, 3).map(({ name, prov, regione }) => ({ name, prov, regione }));
}

/** Comuni citati nei criteri (Roma se si parla di quartieri, zone o strade di Roma, o di nulla). */
function placesOf(c: ChatCriteria): Place[] {
  const out = new Map<string, Place>();
  for (const pl of c.places || []) for (const p of comuniForPlace(pl)) out.set(p.name, p);
  for (const z of c.zones) {
    const comune = PROVINCE_COMUNI.get(z.toLowerCase());
    const name = comune && comune.toLowerCase() !== 'roma' ? comune : 'Roma';
    out.set(name, { name, prov: 'RM', regione: 'Lazio' });
  }
  if (!out.size && !(c.places || []).length) out.set('Roma', { name: 'Roma', prov: 'RM', regione: 'Lazio' });
  return [...out.values()].slice(0, 3);
}
const comuniOf = (c: ChatCriteria) => placesOf(c).map((p) => p.name);

function remaxType(c: ChatCriteria): string {
  const t = new Set(c.propertyTypes);
  if (t.has('VILLA') || t.has('VILLINO')) return 'ville';
  if (t.has('ATTICO')) return 'attici';
  return 'appartamenti';
}

/** Pagine di ricerca dei siti autorizzati, mirate sui criteri. */
export function scoutingSeeds(c: ChatCriteria): string[] {
  const contract = c.contract === 'AFFITTO' ? 'affitto' : 'vendita';
  const places = placesOf(c);
  const seeds: string[] = [];
  for (const p of places) seeds.push(`https://www.remax.it/${contract}-${remaxType(c)}/${slug(p.name)}`);
  if (contract === 'vendita') {
    const lazioProv = new Set(places.filter((p) => p.regione === 'Lazio').map((p) => p.prov.toLowerCase()));
    if (places.some((p) => p.name === 'Roma')) seeds.push('https://blinksre.prelios.com/re/luogo-roma/');
    for (const pv of lazioProv) if (!(pv === 'rm' && places.every((p) => p.name === 'Roma'))) seeds.push(`https://blinksre.prelios.com/re/luogo-provincia-${pv}/contratto-vendita/`);
    for (const r of new Set(places.map((p) => p.regione.toLowerCase())))
      seeds.push(
        r === 'lazio' && places.some((p) => p.name === 'Roma')
          ? 'https://www.engelvoelkers.com/it/it/proprieta/res/vendita/immobili/lazio/roma'
          : `https://www.engelvoelkers.com/it/it/proprieta/res/vendita/immobili/${slug(r)}`
      );
  }
  const allowed = getAllowedDomains();
  return [...new Set(seeds)]
    .filter((s) => {
      try {
        const host = new URL(s).hostname;
        return allowed.some((d) => hostMatches(host, d));
      } catch {
        return false;
      }
    })
    .slice(0, MAX_SITES);
}

/** Link alla ricerca dei grandi portali, da aprire a mano (non vengono letti da vHouse). */
export function portalLinks(c: ChatCriteria): { name: string; url: string }[] {
  const first = placesOf(c)[0];
  const comune = first?.name || (c.places || [])[0] || 'Roma';
  const s = slug(comune);
  const cap = !first || first.prov === 'RM' ? 'roma' : slug(OTHER_COMUNI.find((x) => x.prov === first.prov)?.name || comune);
  const aff = c.contract === 'AFFITTO';
  const q = new URLSearchParams();
  if (c.maxBudget) q.set('prezzoMassimo', String(c.maxBudget));
  if (c.minBudget) q.set('prezzoMinimo', String(c.minBudget));
  if (c.minSqm) q.set('superficieMinima', String(c.minSqm));
  const qs = q.toString() ? `?${q}` : '';
  const idealistaFilters = [c.maxBudget ? `prezzo_${c.maxBudget}` : '', c.minSqm ? `dimensione_${c.minSqm}` : ''].filter(Boolean).join(',');
  return [
    { name: 'Immobiliare.it', url: `https://www.immobiliare.it/${aff ? 'affitto' : 'vendita'}-case/${s}/${qs}` },
    { name: 'Idealista', url: `https://www.idealista.it/${aff ? 'affitto' : 'vendita'}-case/${s}-${cap}/${idealistaFilters ? `con-${idealistaFilters}/` : ''}` },
    { name: 'Casa.it', url: `https://www.casa.it/${aff ? 'affitto' : 'vendita'}/residenziale/${s}/` },
    ...(first && first.regione !== 'Lazio' ? [] : [{ name: 'Subito', url: `https://www.subito.it/annunci-lazio/${aff ? 'affitto' : 'vendita'}/appartamenti/roma/` }]),
  ];
}

const key = (c: ChatCriteria) => JSON.stringify(c);
const byKey = new Map<string, string>();

/** Avvia lo scouting (o restituisce quello già in corso per gli stessi criteri). */
export function startScouting(c: ChatCriteria, userId?: string): ScoutJob | null {
  const k = key(c);
  const existing = byKey.get(k) && JOBS.get(byKey.get(k)!);
  if (existing && (existing.status === 'RUNNING' || Date.now() - new Date(existing.finishedAt || 0).getTime() < 10 * 60000)) return existing;
  // uno scouting alla volta: non sovraccarichiamo i siti
  const running = [...JOBS.values()].find((j) => j.status === 'RUNNING');
  if (running) return running;
  const seeds = scoutingSeeds(c);
  if (!seeds.length) return null;
  const job: ScoutJob = {
    id: randomUUID(),
    status: 'RUNNING',
    summary: describe(c),
    startedAt: new Date().toISOString(),
    sites: seeds.map((url) => ({ url, status: 'WAIT' })),
    created: 0,
    updated: 0,
  };
  JOBS.set(job.id, job);
  byKey.set(k, job.id);
  // tieni solo gli ultimi 30
  if (JOBS.size > 30) [...JOBS.keys()].slice(0, JOBS.size - 30).forEach((id) => JOBS.delete(id));
  void run(job, c, userId);
  return job;
}

async function run(job: ScoutJob, c: ChatCriteria, userId?: string) {
  try {
    for (const site of job.sites) {
      site.status = 'RUNNING';
      try {
        const r = await runCrawl(site.url, PAGES_PER_SITE, false, userId);
        const sum = 'summary' in r ? r.summary : undefined;
        site.pages = r.pagesVisited;
        site.created = sum?.created ?? 0;
        site.updated = sum?.updated ?? 0;
        site.message = r.blocked ? r.message : undefined;
        site.status = 'DONE';
        job.created += site.created ?? 0;
        job.updated += site.updated ?? 0;
      } catch (err) {
        site.status = 'FAILED';
        site.message = err instanceof Error ? err.message.slice(0, 200) : 'errore';
      }
    }
    const res = await searchByCriteria(c, 100);
    job.total = res.total;
    job.relaxed = res.relaxed;
    job.items = res.items;
    job.status = 'DONE';
    job.message = res.total
      ? `Scouting finito: ${job.created} annunci nuovi importati, ora ${res.total} ${res.total === 1 ? 'immobile risponde' : 'immobili rispondono'} alla ricerca.`
      : `Scouting finito: ${job.created} annunci nuovi importati, ma nessuno risponde ancora ai criteri. Prova ad allargare budget o zona, oppure apri i portali qui sotto.`;
  } catch (err) {
    job.status = 'FAILED';
    job.message = err instanceof Error ? err.message.slice(0, 200) : 'Scouting non riuscito';
  } finally {
    job.finishedAt = new Date().toISOString();
  }
}

export function getScouting(id: string): ScoutJob | undefined {
  return JOBS.get(id);
}
