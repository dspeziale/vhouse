import type { ConnectorDefinition } from './types';

export const CONNECTOR_DEFINITIONS: ConnectorDefinition[] = [
  {
    code: 'manual',
    name: 'Inserimento Manuale Agente',
    type: 'MANUAL',
    defaultStatus: 'ACTIVE',
    authorizationStatus: 'Autorizzato (uso interno)',
    authRequirements: 'Nessuna credenziale esterna richiesta.',
  },
  {
    code: 'csv-import',
    name: 'Importazione CSV / Excel Autorizzata',
    type: 'CSV_IMPORT',
    defaultStatus: 'ACTIVE',
    authorizationStatus: 'Autorizzato (dati forniti dall’utente)',
    authRequirements: 'File CSV strutturato esportato da gestionale o fonte autorizzata.',
  },
  {
    code: 'authorized-xml-feed',
    name: 'Feed XML/JSON Agenzie & Costruttori',
    type: 'AUTHORIZED_FEED',
    defaultStatus: process.env.FEED_XML_URL ? 'ACTIVE' : 'REQUIRES_AUTH',
    authorizationStatus: process.env.FEED_XML_URL
      ? 'Attivo via FEED_XML_URL'
      : 'Da attivare — configurare FEED_XML_URL',
    authRequirements: 'Impostare la variabile d’ambiente FEED_XML_URL con un feed JSON/XML autorizzato.',
    envKeyRequired: 'FEED_XML_URL',
  },
  {
    code: 'web-crawler',
    name: 'Web Crawler Siti Agenzie & Costruttori',
    type: 'AUTHORIZED_FEED',
    defaultStatus: process.env.SCRAPER_ALLOWED_DOMAINS ? 'ACTIVE' : 'REQUIRES_AUTH',
    authorizationStatus: process.env.SCRAPER_ALLOWED_DOMAINS
      ? `Attivo su: ${process.env.SCRAPER_ALLOWED_DOMAINS}`
      : 'Da attivare — configurare SCRAPER_ALLOWED_DOMAINS',
    authRequirements:
      'Crawler conforme a robots.txt (Crawl-delay, max 100 pagine) limitato ai domini approvati in SCRAPER_ALLOWED_DOMAINS. Si ferma su CAPTCHA/anti-bot, esclude i grandi portali e non scarica foto.',
    envKeyRequired: 'SCRAPER_ALLOWED_DOMAINS',
  },
  {
    code: 'omi-open-data',
    name: 'OMI Agenzia delle Entrate (CSV Ufficiale)',
    type: 'OPEN_DATA',
    defaultStatus: 'ACTIVE',
    authorizationStatus: 'Open Data CC-BY 4.0 — Importazione CSV da Area Riservata AdE (SPID/CIE)',
    authRequirements:
      'Scarica i file CSV semestrali da Agenzia delle Entrate > Fabbricati e terreni > Forniture dati OMI e importali in piattaforma.',
  },
  {
    code: 'immobiliare-it',
    name: 'Immobiliare.it (Insights & Partner API)',
    type: 'PARTNER_PORTAL',
    defaultStatus: 'DISABLED',
    authorizationStatus: 'Integrazione da attivare (API REST-XML / Insights richiesta)',
    authRequirements:
      'Richiede account business/partner Immobiliare.it Insights o feed.immobiliare.it/ws/ e variabile IMMOBILIARE_API_KEY. Nessuno scraping non autorizzato.',
    envKeyRequired: 'IMMOBILIARE_API_KEY',
  },
  {
    code: 'idealista-it',
    name: 'Idealista.it (idealista/data & Partner API)',
    type: 'PARTNER_PORTAL',
    defaultStatus: 'DISABLED',
    authorizationStatus: 'Integrazione da attivare (OAuth2 idealista/data API richiesta)',
    authRequirements:
      'Richiede profilazione commerciale su idealista/data e credenziali OAuth2 (IDEALISTA_API_KEY). Nessun aggiramento CAPTCHA o protezioni.',
    envKeyRequired: 'IDEALISTA_API_KEY',
  },
  {
    code: 'casa-it',
    name: 'Casa.it',
    type: 'PARTNER_PORTAL',
    defaultStatus: 'DISABLED',
    authorizationStatus: 'Integrazione da attivare (Feed / API B2B richiesta)',
    authRequirements:
      'Richiede autorizzazione Casa.it e chiave CASA_IT_API_KEY.',
    envKeyRequired: 'CASA_IT_API_KEY',
  },
  {
    code: 'wikicasa-it',
    name: 'Wikicasa.it (Wikicasa Dati / IAREE)',
    type: 'PARTNER_PORTAL',
    defaultStatus: 'DISABLED',
    authorizationStatus: 'Integrazione da attivare (API Partner / Gestionale richiesta)',
    authRequirements:
      'Richiede abilitazione Wikicasa Business / Dati e chiave WIKICASA_API_KEY.',
    envKeyRequired: 'WIKICASA_API_KEY',
  },
  {
    code: 'aste-pvp-b2b',
    name: 'Aste Giudiziarie Roma (Feed B2B / PVP)',
    type: 'PARTNER_PORTAL',
    defaultStatus: 'DISABLED',
    authorizationStatus: 'Integrazione da attivare (Provider API aste autorizzato)',
    authRequirements:
      'Il Portale delle Vendite Pubbliche (pvp.giustizia.it) non espone API pubbliche aperte. Collegare un feed B2B autorizzato per le aste del Tribunale di Roma.',
  },
];
