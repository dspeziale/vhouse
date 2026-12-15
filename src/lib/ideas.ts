/** Chi può vedere la pagina Idee e scrivere ipotesi: solo Vito e Daniele. */
export const IDEAS_AUTHORS = ['vitosign@gmail.com', 'dspeziale@gmail.com'];
/** Chi risponde e cambia lo stato (lato sviluppo): Daniele e l'account tecnico usato per i deploy. */
export const IDEAS_MAINTAINERS = ['dspeziale@gmail.com', 'admin@romarealestate.it'];

const norm = (e: string | undefined | null) => (e || '').trim().toLowerCase();

export const canWriteIdeas = (email: string | undefined | null) => IDEAS_AUTHORS.includes(norm(email));
export const canMaintainIdeas = (email: string | undefined | null) => IDEAS_MAINTAINERS.includes(norm(email));
export const canSeeIdeas = (email: string | undefined | null) => canWriteIdeas(email) || canMaintainIdeas(email);

export const IDEA_CATEGORIES: Record<string, string> = {
  NUOVA_FUNZIONE: 'Nuova funzione',
  MIGLIORAMENTO: 'Miglioramento',
  DATI_FONTI: 'Dati e fonti',
  CORREZIONE: 'Correzione',
  ALTRO: 'Altro',
};
export const IDEA_PRIORITIES = ['ALTA', 'MEDIA', 'BASSA'];
export const IDEA_STATUSES: Record<string, string> = {
  NUOVA: 'Nuova',
  IN_VALUTAZIONE: 'In valutazione',
  IN_LAVORAZIONE: 'In lavorazione',
  IMPLEMENTATA: 'Implementata',
  NON_FATTIBILE: 'Non fattibile',
  SCARTATA: 'Scartata',
};

/** allegati delle idee: un file per volta fino a 9 MB (sotto il limite di 10 MB delle richieste), al massimo 10 per idea */
export const IDEA_ATTACHMENT_MAX_BYTES = 9 * 1024 * 1024;
export const IDEA_ATTACHMENT_MAX_COUNT = 10;
