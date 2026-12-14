/** Numero con il prefisso internazionale (+39 se manca): "333 123 4567" → "+393331234567". */
export function intlPhone(phone: string): string {
  let d = phone.replace(/[^\d+]/g, '');
  if (d.startsWith('00')) d = '+' + d.slice(2);
  if (!d.startsWith('+')) d = '+39' + d;
  return d;
}

/** Cellulare (italiano che comincia con 3, o estero): l'unico che può avere WhatsApp. */
export function isMobilePhone(phone: string | null | undefined): boolean {
  if (!phone) return false;
  const d = intlPhone(phone);
  return d.startsWith('+39') ? /^3\d{8,9}$/.test(d.slice(3)) : d.length >= 9;
}

/**
 * Link WhatsApp che apre la chat anche con chi non è in rubrica: serve il numero completo di prefisso
 * (senza "39" WhatsApp non trova il numero). Con il testo, il messaggio è già scritto: basta toccare Invia.
 */
export function waHref(phone: string, text?: string): string {
  return `https://wa.me/${intlPhone(phone).replace('+', '')}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
}
