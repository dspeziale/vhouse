import { prisma } from '@/lib/prisma';
import { mandateByProperty } from '@/lib/mandate';
import type { SellerType } from './seller-type-labels';

/**
 * Tipi di venditore (idea di Vito, 28/12):
 * - PRIVATO: è in pubblicità da solo (annuncio del proprietario ancora attivo);
 * - CONTATTO: contatto passato (non ha venduto con me e oggi non è in pubblicità);
 * - CLIENTE: cliente passato, ha venduto o affittato con me (trattativa venditori "Concluso");
 * - COMPETITOR_ESCLUSIVA / COMPETITOR_SEMI: il suo immobile è pubblicato da una / da due o più agenzie.
 */
export { SELLER_TYPES, SELLER_TYPE_LABEL } from './seller-type-labels';
export type { SellerType } from './seller-type-labels';

const SELLER_CATEGORIES = ['PROPRIETARIO', 'POTENZIALE_VENDITORE'] as const;

let lastRun = 0;

/** Ricalcola il tipo dei contatti venditori non scelto a mano. Al massimo una volta ogni 30 minuti, salvo force. */
export async function refreshSellerTypes(force = false): Promise<{ updated: number }> {
  if (!force && Date.now() - lastRun < 30 * 60000) return { updated: 0 };
  lastRun = Date.now();
  const contacts = await prisma.contact.findMany({
    where: { category: { in: [...SELLER_CATEGORIES] }, sellerTypeManual: false },
    select: {
      id: true,
      sellerType: true,
      deals: { select: { stage: { select: { code: true } }, pipelineType: true } },
      ownedProperties: { select: { id: true, status: true } },
    },
  });
  const mandates = await mandateByProperty();
  let updated = 0;
  for (const c of contacts) {
    let type: SellerType = 'CONTATTO';
    if (c.deals.some((d) => d.pipelineType === 'VENDITORI' && d.stage.code === 'VEND_9_CONCLUSO')) type = 'CLIENTE';
    else {
      const groups = c.ownedProperties.map((p) => mandates.get(p.id)).filter(Boolean);
      if (groups.some((g) => g!.mandate === 'SEMI_ESCLUSIVA')) type = 'COMPETITOR_SEMI';
      else if (groups.some((g) => g!.mandate === 'ESCLUSIVA')) type = 'COMPETITOR_ESCLUSIVA';
      else if (groups.length) type = 'PRIVATO';
    }
    if (type !== c.sellerType) {
      await prisma.contact.update({ where: { id: c.id }, data: { sellerType: type } });
      updated++;
    }
  }
  return { updated };
}
