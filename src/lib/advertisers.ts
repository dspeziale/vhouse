import type { Prisma } from '@prisma/client';
import { prisma } from './prisma';
import { advertiserKey } from './bait';
import { isJunkAdvertiserName } from './connectors/advertiser-name';

/**
 * Inserzionisti (agenzie) con i loro annunci in vendita: quanti e quanti molto sotto il mercato della zona.
 * Chi ha tanti "affari" spesso pubblica prezzi civetta: dalla pagina Inserzionisti si può escluderlo,
 * e i suoi annunci (anche quelli nuovi, riconosciuti da telefono o nome) spariscono da ricerche, mappa e affari.
 */

export type AdvertiserStatus = 'ESCLUSO' | 'AFFIDABILE';
/** "molto sotto il mercato": come in bait.ts */
export const CHEAP_PCT = -25;

/* ---------------- inserzionisti segnati (cache in memoria, letta in modo sincrono dai filtri) ---------------- */

type Flag = { key: string; status: string; phones: string[]; names: string[] };
let flags: Flag[] = [];
let flagsAt = 0;

export async function loadAdvertiserFlags(force = false): Promise<Flag[]> {
  if (!force && Date.now() - flagsAt < 60_000) return flags;
  try {
    flags = await prisma.advertiserFlag.findMany({ select: { key: true, status: true, phones: true, names: true } });
    flagsAt = Date.now();
  } catch {
    // tabella non ancora creata: nessuna esclusione
  }
  return flags;
}

export function excludedKeys(): Set<string> {
  return new Set(flags.filter((f) => f.status === 'ESCLUSO').map((f) => f.key));
}

/** Filtro che toglie gli annunci degli inserzionisti esclusi (null se non ce ne sono). Va chiamato dopo loadAdvertiserFlags(). */
export function excludedAdvertisersWhere(): Prisma.PropertyWhereInput | null {
  const ex = flags.filter((f) => f.status === 'ESCLUSO');
  const phones = [...new Set(ex.flatMap((f) => f.phones).filter(Boolean))];
  const names = [...new Set(ex.flatMap((f) => f.names).filter(Boolean))];
  if (!phones.length && !names.length) return null;
  const or: Prisma.PropertyWhereInput[] = [];
  // "not null" esplicito: NOT su un valore NULL toglierebbe anche gli annunci senza telefono/nome
  if (phones.length) or.push({ AND: [{ advertiserPhone: { not: null } }, { advertiserPhone: { in: phones } }] });
  if (names.length) or.push({ AND: [{ advertiserName: { not: null } }, { advertiserName: { in: names, mode: 'insensitive' } }] });
  return { NOT: { AND: [{ advertiserType: { not: 'PRIVATO' } }, { OR: or }] } };
}

/* ---------------- statistiche per inserzionista ---------------- */

export interface AdvertiserRow {
  key: string;
  name: string;
  phone: string | null;
  total: number;
  cheap: number;
  under10: number;
  cheapPct: number;
  medianDeviation: number | null;
  medianDays: number | null;
  zones: number;
  topZones: string[];
  names: string[];
  phones: string[];
}

const median = (xs: number[]) => {
  if (!xs.length) return null;
  const a = [...xs].sort((x, y) => x - y);
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
};

let statsCache: { at: number; rows: AdvertiserRow[] } | null = null;

/** Tutti gli inserzionisti non privati con annunci in vendita attivi (ricalcolati al massimo ogni 10 minuti). */
export async function advertiserStats(force = false): Promise<AdvertiserRow[]> {
  if (!force && statsCache && Date.now() - statsCache.at < 10 * 60_000) return statsCache.rows;
  const props = await prisma.property.findMany({
    where: {
      contractType: 'VENDITA',
      status: { in: ['ACTIVE', 'PRICE_REDUCED', 'UNDER_OFFER'] },
      advertiserType: { not: 'PRIVATO' },
      isDemoData: false,
      NOT: { title: { startsWith: '[ASTA]' } },
      OR: [{ advertiserPhone: { not: null } }, { advertiserName: { not: null } }],
    },
    select: { advertiserName: true, advertiserPhone: true, zoneDeviationPct: true, daysOnMarket: true, quartiere: true, comune: true },
  });
  const groups = new Map<string, typeof props>();
  for (const p of props) {
    const k = advertiserKey(p);
    if (!k) continue;
    const g = groups.get(k);
    if (g) g.push(p);
    else groups.set(k, [p]);
  }
  const rows: AdvertiserRow[] = [];
  for (const [key, list] of groups) {
    const names = new Map<string, number>();
    const phones = new Map<string, number>();
    const zones = new Map<string, number>();
    for (const p of list) {
      if (p.advertiserName && !isJunkAdvertiserName(p.advertiserName)) names.set(p.advertiserName, (names.get(p.advertiserName) || 0) + 1);
      if (p.advertiserPhone) phones.set(p.advertiserPhone, (phones.get(p.advertiserPhone) || 0) + 1);
      const z = p.quartiere || p.comune;
      zones.set(z, (zones.get(z) || 0) + 1);
    }
    const byCount = (m: Map<string, number>) => [...m.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k);
    const devs = list.map((p) => p.zoneDeviationPct).filter((v): v is number => v != null);
    const cheap = devs.filter((d) => d <= CHEAP_PCT).length;
    rows.push({
      key,
      name: byCount(names)[0] || byCount(phones)[0] || key.slice(2),
      phone: byCount(phones)[0] || null,
      total: list.length,
      cheap,
      under10: devs.filter((d) => d <= -10).length,
      cheapPct: list.length ? Math.round((cheap / list.length) * 100) : 0,
      medianDeviation: median(devs),
      medianDays: median(list.map((p) => p.daysOnMarket || 0)),
      zones: zones.size,
      topZones: byCount(zones).slice(0, 3),
      names: byCount(names).slice(0, 10),
      phones: byCount(phones).slice(0, 10),
    });
  }
  statsCache = { at: Date.now(), rows };
  return rows;
}

/** Filtro degli annunci di un inserzionista (dalla sua chiave), per elencarli. */
export function advertiserWhere(row: Pick<AdvertiserRow, 'phones' | 'names'>): Prisma.PropertyWhereInput {
  const or: Prisma.PropertyWhereInput[] = [];
  if (row.phones.length) or.push({ advertiserPhone: { in: row.phones } });
  if (row.names.length) or.push({ advertiserName: { in: row.names, mode: 'insensitive' } });
  return { advertiserType: { not: 'PRIVATO' }, OR: or.length ? or : [{ id: '__nessuno__' }] };
}
