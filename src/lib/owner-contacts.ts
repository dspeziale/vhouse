import { prisma } from './prisma';
import { phoneKey } from './contact-rating';

import { plainTitle } from '@/lib/auction-title';
/** Esiti di una chiamata al proprietario (diventano lo "stato contatto" in testata alla scheda). */
export const CALL_OUTCOMES = {
  CONTATTATO: { label: 'Contattato', answered: true },
  INTERESSATO: { label: 'Interessato', answered: true },
  APPUNTAMENTO: { label: 'Appuntamento fissato', answered: true },
  RICHIAMARE: { label: 'Da richiamare', answered: true },
  NON_RISPONDE: { label: 'Non risponde', answered: false },
  NON_INTERESSATO: { label: 'Non interessato', answered: true },
  NUMERO_ERRATO: { label: 'Numero errato', answered: false },
} as const;
export type CallOutcome = keyof typeof CALL_OUTCOMES;

export const MOTIVATIONS = { FORTE: 'Motivazione forte', MEDIA: 'Motivazione media', DEBOLE: 'Motivazione debole', NESSUNA: 'Nessuna motivazione' } as const;

/** Altri numeri dell'annuncio ("+39333… (P), +3906… (A)"): prima quelli dei privati. */
export function otherPhoneList(otherPhones: string | null | undefined): string[] {
  if (!otherPhones) return [];
  const parts = otherPhones.split(/[,;]\s*/).map((x) => x.trim()).filter(Boolean);
  const priv = parts.filter((x) => !/\(A\)/i.test(x));
  const agency = parts.filter((x) => /\(A\)/i.test(x));
  return [...priv, ...agency].map((x) => x.replace(/\(.*?\)/g, '').trim()).filter((x) => phoneKey(x));
}

/**
 * Proprietario dell'immobile come contatto CRM: se manca, cerca un contatto con lo stesso telefono
 * oppure lo crea dai dati dell'annuncio (nome, tel 1, tel 2). Restituisce l'id del contatto.
 */
export async function ensureOwnerContact(propertyId: string): Promise<string> {
  const p = await prisma.property.findUnique({
    where: { id: propertyId },
    select: { id: true, ownerContactId: true, advertiserName: true, advertiserPhone: true, otherPhones: true, quartiere: true, comune: true, price: true, address: true, title: true, contractType: true },
  });
  if (!p) throw new Error('NOT_FOUND');
  if (p.ownerContactId) return p.ownerContactId;

  const phones = [p.advertiserPhone, ...otherPhoneList(p.otherPhones)].filter(Boolean) as string[];
  const keys = new Set(phones.map((x) => phoneKey(x)).filter(Boolean) as string[]);
  let contactId: string | null = null;
  if (keys.size) {
    const candidates = await prisma.contact.findMany({ where: { OR: [{ phone: { not: null } }, { phone2: { not: null } }] }, select: { id: true, phone: true, phone2: true } });
    contactId = candidates.find((c) => keys.has(phoneKey(c.phone) || '') || keys.has(phoneKey(c.phone2) || ''))?.id ?? null;
  }
  if (!contactId) {
    const name = (p.advertiserName || '').trim();
    const [first, ...rest] = name ? name.split(/\s+/) : ['Proprietario'];
    const created = await prisma.contact.create({
      data: {
        firstName: first || 'Proprietario',
        lastName: rest.join(' ') || (name ? '' : p.quartiere || p.comune),
        phone: phones[0] || null,
        phone2: phones[1] || null,
        category: 'PROPRIETARIO',
        leadSource: 'Annuncio immobile',
        contractIntent: p.contractType === 'AFFITTO' ? 'LOCAZIONE' : 'VENDITA',
        zoneOfInterest: p.quartiere || p.comune,
        address: p.address,
        callStatus: 'DA_CONTATTARE',
        sellerProfile: { create: { propertyZone: p.quartiere || p.comune, askingExpectation: p.price || null, propertyAddress: p.address } },
      },
      select: { id: true },
    });
    contactId = created.id;
  }
  await prisma.property.update({ where: { id: p.id }, data: { ownerContactId: contactId } });
  return contactId;
}

/**
 * Collega ai contatti gli immobili con lo stesso telefono (annunci di privati): chiamato dopo l'import
 * dei contatti e dopo l'import degli annunci. Non tocca gli immobili già collegati.
 */
export async function linkPropertiesByPhone(contactIds?: string[]): Promise<number> {
  const contacts = await prisma.contact.findMany({
    where: { ...(contactIds ? { id: { in: contactIds } } : {}), OR: [{ phone: { not: null } }, { phone2: { not: null } }], category: { in: ['PROPRIETARIO', 'POTENZIALE_VENDITORE'] } },
    select: { id: true, phone: true, phone2: true },
  });
  if (!contacts.length) return 0;
  const byKey = new Map<string, string>();
  for (const c of contacts) for (const ph of [c.phone, c.phone2]) {
    const k = phoneKey(ph);
    if (k && !byKey.has(k)) byKey.set(k, c.id);
  }
  const props = await prisma.property.findMany({
    where: { ownerContactId: null, OR: [{ advertiserPhone: { not: null } }, { otherPhones: { not: null } }] },
    select: { id: true, advertiserPhone: true, otherPhones: true },
  });
  let linked = 0;
  for (const p of props) {
    const keys = [p.advertiserPhone, ...otherPhoneList(p.otherPhones)].map((x) => phoneKey(x)).filter(Boolean) as string[];
    const owner = keys.map((k) => byKey.get(k)).find(Boolean);
    if (owner) {
      await prisma.property.update({ where: { id: p.id }, data: { ownerContactId: owner } });
      linked++;
    }
  }
  return linked;
}

/**
 * Tutti i venditori privati (annunci con telefono) diventano contatti in Clienti → Venditori, collegati al loro immobile:
 * stesso telefono = stesso contatto (un privato con più annunci resta uno solo). Gli immobili già collegati non cambiano.
 */
export async function createPrivateOwners(
  onProgress?: (done: number, total: number) => void,
  /** anche gli annunci senza telefono: un contatto per annuncio, il telefono si aggiunge a mano */
  includeNoPhone = false
): Promise<{ properties: number; created: number; linked: number }> {
  const contacts = await prisma.contact.findMany({ where: { OR: [{ phone: { not: null } }, { phone2: { not: null } }] }, select: { id: true, phone: true, phone2: true } });
  const byKey = new Map<string, string>();
  for (const c of contacts) for (const ph of [c.phone, c.phone2]) {
    const k = phoneKey(ph);
    if (k && !byKey.has(k)) byKey.set(k, c.id);
  }
  const props = await prisma.property.findMany({
    where: { advertiserType: 'PRIVATO', ownerContactId: null, isDemoData: false, ...(includeNoPhone ? {} : { OR: [{ advertiserPhone: { not: null } }, { otherPhones: { not: null } }] }) },
    select: { id: true, advertiserName: true, advertiserPhone: true, otherPhones: true, quartiere: true, comune: true, price: true, address: true, contractType: true, title: true },
    orderBy: { createdAt: 'asc' },
  });
  const out = { properties: props.length, created: 0, linked: 0 };
  for (const [i, p] of props.entries()) {
    const phones = [p.advertiserPhone, ...otherPhoneList(p.otherPhones)].filter(Boolean) as string[];
    const keys = phones.map((x) => phoneKey(x)).filter(Boolean) as string[];
    let contactId = keys.map((k) => byKey.get(k)).find(Boolean) ?? null;
    if (!contactId) {
      const name = (p.advertiserName || '').trim();
      const [first, ...rest] = name ? name.split(/\s+/) : ['Proprietario'];
      const c = await prisma.contact.create({
        data: {
          firstName: first || 'Proprietario',
          lastName: rest.join(' ') || (name ? '' : p.quartiere || p.comune),
          phone: phones[0] || null,
          phone2: phones[1] || null,
          category: 'PROPRIETARIO',
          leadSource: 'Annuncio privato',
          contractIntent: p.contractType === 'AFFITTO' ? 'LOCAZIONE' : 'VENDITA',
          zoneOfInterest: p.quartiere || p.comune,
          address: p.address,
          callStatus: 'DA_CONTATTARE',
          ...(phones.length ? {} : { notes: `Nessun telefono nell’annuncio “${plainTitle(p.title).slice(0, 120)}”: aggiungilo quando lo trovi.` }),
          sellerProfile: { create: { propertyZone: p.quartiere || p.comune, askingExpectation: p.price || null, propertyAddress: p.address } },
        },
        select: { id: true },
      });
      contactId = c.id;
      out.created++;
      for (const k of keys) if (!byKey.has(k)) byKey.set(k, contactId);
    }
    await prisma.property.update({ where: { id: p.id }, data: { ownerContactId: contactId } });
    out.linked++;
    if (onProgress && i % 100 === 0) onProgress(i + 1, props.length);
  }
  return out;
}
