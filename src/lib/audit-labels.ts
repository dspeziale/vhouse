/** Descrizioni in italiano delle voci del registro attività (sicure lato client). */

export type AuditKind = 'ACCESSI' | 'MODIFICHE' | 'DOWNLOAD' | 'PAGINE';

export const ACCESS_ACTIONS = ['LOGIN', 'LOGIN_FAILED', 'LOGOUT'];

export function kindOf(action: string): AuditKind {
  if (ACCESS_ACTIONS.includes(action)) return 'ACCESSI';
  if (action === 'PAGE_VIEW') return 'PAGINE';
  if (action === 'DOWNLOAD' || /EXPORT/.test(action)) return 'DOWNLOAD';
  return 'MODIFICHE';
}

export const KIND_LABEL: Record<AuditKind, { label: string; tone: string }> = {
  ACCESSI: { label: 'Accesso', tone: 'bg-sky-100 text-sky-800' },
  MODIFICHE: { label: 'Modifica', tone: 'bg-amber-100 text-amber-800' },
  DOWNLOAD: { label: 'Download', tone: 'bg-emerald-100 text-emerald-800' },
  PAGINE: { label: 'Pagina', tone: 'bg-slate-100 text-slate-600' },
};

// azioni registrate dalle route (nomi storici)
const ACTION_LABEL: Record<string, string> = {
  LOGIN: 'Accesso effettuato',
  LOGIN_FAILED: 'Accesso NON riuscito',
  LOGOUT: 'Uscita',
  CREATE_USER: 'Creato un utente',
  DELETE_USER: 'Eliminato un utente',
  DEACTIVATE_USER: 'Disattivato un utente',
  UPDATE_PROPERTY: 'Modificato un immobile',
  UPDATE_PROPERTY_OWNER: 'Cambiato il proprietario di un immobile',
  DELETE_PROPERTY: 'Eliminato un immobile',
  CREATE_PROPERTY_MANUAL: 'Inserito un immobile a mano',
  PROPERTY_EMAIL_SENT: 'Inviato un immobile per email',
  PROPERTY_REFRESH: 'Riletto un annuncio dal sito',
  CREATE_CONTACT: 'Creato un contatto',
  UPDATE_CONTACT: 'Modificato un contatto',
  IMPORT_CONTACTS: 'Importati contatti',
  GDPR_EXPORT: 'Esportati i dati di un contatto (GDPR)',
  GDPR_DELETE_CONTACT: 'Cancellato un contatto (GDPR)',
  UPDATE_BUYER_REQUEST: 'Modificata una richiesta acquirente',
  IMPORT_LISTINGS: 'Importato un elenco di annunci',
  CSV_IMPORT: 'Importato un file CSV',
  IMPORT_DEEDS: 'Caricati atti di vendita',
  DELETE_DEED: 'Eliminato un atto',
  DELETE_DEED_BATCH: 'Eliminato un caricamento di atti',
  REMATCH_DEEDS: 'Ricalcolati gli abbinamenti degli atti',
  UPDATE_OMI: 'Aggiornate le quotazioni OMI',
  IMPORT_ROMA_ZONES: 'Importate le zone di Roma',
  UPDATE_NPL: 'Modificato un credito NPL',
  UPDATE_INHERITANCE: 'Modificata un’eredità giacente',
  DATA_MAINTENANCE: 'Manutenzione dei dati',
  WEB_CRAWL_IMPORT: 'Lettura di un sito',
  MONITOR_SOURCE_APPROVAL: 'Approvata una fonte',
};

// pagine e API più comuni → descrizione
const PAGES: [RegExp, string][] = [
  [/^\/$/, 'Dashboard'],
  [/^\/ricerca/, 'Ricerca immobili'],
  [/^\/cerca/, 'Cerca a parole'],
  [/^\/immobili\/da-assegnare/, 'Immobili da assegnare a zona'],
  [/^\/immobili\/[^/]+/, 'Scheda immobile'],
  [/^\/affari/, 'Affari'],
  [/^\/opportunita/, 'Opportunità'],
  [/^\/eredita/, 'Eredità giacenti'],
  [/^\/npl/, 'Crediti NPL'],
  [/^\/ritirati/, 'Ritirati: venduti e non venduti'],
  [/^\/ripubblicati/, 'Ripubblicati'],
  [/^\/mappa/, 'Mappa'],
  [/^\/prospecting/, 'Prospecting'],
  [/^\/analisi\/omi/, 'Quotazioni OMI'],
  [/^\/analisi\/liquidita/, 'Liquidità delle zone'],
  [/^\/analisi/, 'Analisi di mercato'],
  [/^\/atti/, 'Atti di vendita'],
  [/^\/crm\/venditori/, 'Venditori'],
  [/^\/crm\/acquirenti/, 'Acquirenti'],
  [/^\/contatti\/[^/]+/, 'Scheda contatto'],
  [/^\/contatti/, 'Contatti'],
  [/^\/agenda/, 'Agenda'],
  [/^\/alert/, 'Alert e notifiche'],
  [/^\/fonti/, 'Fonti dati'],
  [/^\/monitoraggio-fonti/, 'Monitoraggio fonti'],
  [/^\/utenti/, 'Utenti'],
  [/^\/impostazioni/, 'Impostazioni'],
  [/^\/guida/, 'Guida'],
  [/^\/idee/, 'Idee per vHouse'],
  [/^\/audit/, 'Registro attività'],
];

const API: [RegExp, string, string?][] = [
  // [percorso, descrizione, metodo (facoltativo: se c'è, la descrizione è già completa)]
  [/^\/api\/properties\/[^/]+\/pdf/, 'Scaricato il PDF di un immobile'],
  [/^\/api\/properties\/[^/]+\/send/, 'Inviato un immobile per email', 'POST'],
  [/^\/api\/properties\/[^/]+\/calls/, 'Registrata una chiamata sull’immobile', 'POST'],
  [/^\/api\/properties\/[^/]+\/favorite/, 'Preferito aggiunto', 'POST'],
  [/^\/api\/properties\/[^/]+\/favorite/, 'Preferito tolto', 'DELETE'],
  [/^\/api\/properties\/[^/]+\/owner/, 'Proprietario dell’immobile'],
  [/^\/api\/properties\/[^/]+\/analyze/, 'Ricalcolato il punteggio di un immobile', 'POST'],
  [/^\/api\/properties\/[^/]+\/(opportunity|buyers)/, 'Immobile: opportunità e acquirenti'],
  [/^\/api\/properties\/[^/]+$/, 'Eliminato un immobile', 'DELETE'],
  [/^\/api\/properties\/[^/]+$/, 'Immobile'],
  [/^\/api\/properties$/, 'Inserito un immobile', 'POST'],
  [/^\/api\/contacts/, 'Contatti'],
  [/^\/api\/appointments/, 'Agenda'],
  [/^\/api\/deals/, 'Trattative'],
  [/^\/api\/notifications/, 'Notifiche'],
  [/^\/api\/notification-prefs/, 'Preferenze delle notifiche'],
  [/^\/api\/saved-searches/, 'Ricerche salvate'],
  [/^\/api\/users/, 'Utenti'],
  [/^\/api\/idee/, 'Idee'],
  [/^\/api\/deeds/, 'Atti di vendita'],
  [/^\/api\/gdpr/, 'Dati personali (GDPR)'],
  [/^\/api\/admin\/refresh/, 'Aggiornamento dei dati'],
  [/^\/api\/admin/, 'Amministrazione'],
  [/^\/api\/ritirati/, 'Ricalcolo dell’esito dei ritirati', 'POST'],
  [/^\/api\/(ai|cerca)/, 'Ricerca a parole / assistente'],
  [/^\/api\/(eredita|npl)/, 'Eredità e crediti NPL'],
  [/^\/api\/omi/, 'Quotazioni OMI'],
  [/^\/api\/(sources|monitor)/, 'Fonti dati'],
  [/^\/api\/import/, 'Import'],
];

const VERB: Record<string, string> = { POST: 'creazione', PUT: 'modifica', PATCH: 'modifica', DELETE: 'eliminazione' };

export function describeAudit(action: string, details: Record<string, unknown> | null): string {
  if (ACTION_LABEL[action]) {
    const reason = typeof details?.reason === 'string' ? ` (${details.reason})` : '';
    const email = action === 'LOGIN_FAILED' && typeof details?.email === 'string' ? ` con ${details.email}` : '';
    return ACTION_LABEL[action] + email + reason;
  }
  const path = typeof details?.path === 'string' ? details.path : '';
  const method = typeof details?.method === 'string' ? details.method : '';
  if (action === 'PAGE_VIEW') return `Aperta la pagina ${PAGES.find(([re]) => re.test(path))?.[1] ?? path}`;
  const hit = API.find(([re, , m]) => re.test(path) && (!m || m === method));
  if (action === 'DOWNLOAD') return hit ? hit[1] : `Download ${path}`;
  if (hit) return hit[2] ? hit[1] : `${hit[1]} · ${VERB[method] ?? method.toLowerCase()}`;
  return `${VERB[method] ?? method} ${path}`;
}

/** "Chrome su Windows", "Safari su iPhone"… dal browser dichiarato. */
export function deviceOf(ua: string | null | undefined): string {
  if (!ua) return '—';
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS X|Macintosh/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : '';
  const br = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : /node|curl|python|undici/i.test(ua) ? 'programma' : 'browser';
  return os ? `${br} su ${os}` : br;
}

/** Link all'oggetto della voce, se c'è (immobile, contatto). */
export function linkOf(path: string | undefined, entityId: string | null): string | null {
  if (!entityId || !path) return null;
  if (/\/(immobili|properties)\//.test(path)) return `/immobili/${entityId}`;
  if (/\/(contatti|contacts)\//.test(path)) return `/contatti/${entityId}`;
  return null;
}
