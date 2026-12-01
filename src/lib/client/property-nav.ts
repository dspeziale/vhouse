'use client';

/**
 * Ordine degli immobili dell'ultima ricerca (es. per score), per scorrerli dalla scheda con ← →.
 * Resta nella scheda del browser (sessionStorage); senza ricerca si usa la classifica per score.
 */
const KEY = 'vh:nav';

export interface NavList {
  ids: string[];
  label: string;
  query: string;
}

export function saveNavList(list: NavList) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ ...list, ids: list.ids.slice(0, 2000) }));
  } catch {
    // archiviazione non disponibile: si userà la classifica per score
  }
}

export function readNavList(): NavList | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as NavList) : null;
  } catch {
    return null;
  }
}
