/** Campi aggiunti a mano su immobili e contatti: elenco di { label, value } salvato in JSON. */
export interface CustomField {
  label: string;
  value: string;
}

/** Pulisce i campi ricevuti dal client: etichette non vuote, al massimo 40 campi, testi limitati. */
export function sanitizeCustomFields(input: unknown): CustomField[] | null {
  if (!Array.isArray(input)) return null;
  const out: CustomField[] = [];
  const seen = new Set<string>();
  for (const item of input) {
    if (!item || typeof item !== 'object') continue;
    const label = String((item as { label?: unknown }).label ?? '').trim().slice(0, 60);
    const value = String((item as { value?: unknown }).value ?? '').trim().slice(0, 2000);
    if (!label || seen.has(label.toLowerCase())) continue;
    seen.add(label.toLowerCase());
    out.push({ label, value });
    if (out.length >= 40) break;
  }
  return out;
}
