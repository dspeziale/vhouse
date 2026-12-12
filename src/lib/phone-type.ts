/**
 * Telefoni italiani: fisso o cellulare (indicazione di Vito, 12/12/2026).
 * Un annuncio con un numero fisso (o un numero verde) si considera di un'agenzia: i privati
 * lasciano quasi sempre il cellulare. Vito verifica poi a mano quando lavora i contatti.
 */

/** Cifre del numero nazionale, senza prefisso +39 / 0039. */
function national(phone: string): string {
  let d = phone.replace(/\D/g, '');
  if (d.startsWith('0039')) d = d.slice(4);
  else if (d.startsWith('39') && d.length >= 11) d = d.slice(2);
  return d;
}

/** true se è un fisso (0…) o un numero verde / aziendale (80x, 199). I cellulari iniziano con 3. */
export function isLandline(phone: string | null | undefined): boolean {
  if (!phone) return false;
  const d = national(phone);
  if (d.length < 6) return false;
  return d.startsWith('0') || /^(80[03]|199)/.test(d);
}

/** Almeno un numero fisso tra il principale e gli altri (separati da virgola, punto e virgola o barra). */
export function hasLandline(main: string | null | undefined, others?: string | null): boolean {
  if (isLandline(main)) return true;
  return (others || '')
    .split(/[,;/|]+/)
    .map((x) => x.replace(/\(.*?\)/g, '').trim())
    .some((x) => isLandline(x));
}
