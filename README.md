# ROMA REAL ESTATE INTELLIGENCE

Piattaforma privata di intelligence immobiliare, Opportunity Radar, Market Intelligence, Mappa interattiva e doppio CRM (Venditori & Acquirenti) per agenti immobiliari indipendenti a Roma e provincia.

## Avvio rapido in locale

1. **Avvia PostgreSQL 16 (Docker)**:
   ```bash
   docker compose up -d
   ```

2. **Configura le variabili d'ambiente**:
   Copia `.env.example` in `.env` (già predisposto per l'ambiente locale su porta `5435`).

3. **Sincronizza lo schema Prisma e carica i dati iniziali (Demo + Zone di Roma)**:
   ```bash
   npx prisma db push
   npm run db:seed
   ```

4. **Avvia l'applicazione**:
   ```bash
   npm run dev
   ```
   Apri `http://localhost:3000`.

### Credenziali iniziali (Demo)
- **Admin**: `admin@romarealestate.it` / `RomaAdmin2026!`
- **Agente**: `agente@romarealestate.it` / `RomaAgente2026!`

## Moduli Principali
- **Dashboard (`/`)**: KPI separati per Ricerca Acquirenti e Acquisizione Incarichi, grafici Recharts.
- **Ricerca Avanzata (`/ricerca`)**: Filtri combinabili, salvataggio ricerche/alert, inserimento manuale e importazione CSV con deduplicazione.
- **Opportunity Radar (`/opportunita`)**: Opportunity Score 0–100 trasparente con scostamento dai comparabili in zona.
- **Mappa (`/mappa`)**: Mappa interattiva di Roma e provincia con Leaflet & OpenStreetMap.
- **Market Intelligence (`/analisi`)**: Distribuzioni e confronto prezzi richiesti vs riferimenti OMI indicativi.
- **CRM Venditori (`/crm/venditori`) & CRM Acquirenti (`/crm/acquirenti`)**: Pipeline Kanban a 10 e 9 fasi.
- **Contatti (`/contatti`) & Agenda (`/agenda`)**: Schede clienti, proposte immobiliari, interazioni, appuntamenti e conformità GDPR.
- **Fonti Dati (`/fonti`)**: Gestione connettori autorizzati (CSV, Feed XML/JSON, Manuale, OMI) e stato integrazioni portali terzi (`DISABLED` senza API ufficiali).

## Attivazione Integrazioni Reali
- `GEMINI_API_KEY`: Abilita la sintesi AI generativa su schede immobile e AI Assistant (senza chiave usa il motore deterministico locale).
- `FEED_XML_URL`: Collega un feed JSON/XML autorizzato di agenzie o costruttori.
- `SCRAPER_ALLOWED_DOMAINS`: Domini (separati da virgola) che il **Web Crawler** in `/fonti` può esplorare, es. `agenziarossi.it,costruttoribianchi.it`. Il crawler legge sitemap e pagine annuncio, estrae dati Schema.org/JSON o prezzo+mq e importa con deduplicazione. Rispetta robots.txt e Crawl-delay (min. 2s), max 100 pagine per esecuzione, si interrompe su HTTP 403/429 o CAPTCHA, non salva foto ed esclude sempre i grandi portali (Immobiliare, Idealista, Casa.it, Wikicasa, Subito): per questi servono le API partner. API: `POST /api/sources/crawl` `{ url, maxPages, dryRun }`.
  - **Siti verificati** (robots.txt aperto, 30/11/2026): agenzie `casearomare.it`, `casediromaimmobiliare.it`, `romagruppoimmobiliare.it`, `roma-immobiliare.it`, `caseromaimmobili.com`, `imparatocase.it`, `linkimmobiliare.it`, `immobiliareangiolini.com`, `italcasaroma.com`, `residenze.com`, reti `tecnocasa.it`, `remax.it`, `toscano.it`, `engelvoelkers.com`*; aste `astegiudiziarie.it`, `fallcoaste.it`, `asteannunci.it`. (*termini d'uso restrittivi: il crawler mostra un avviso.) Esclusi: `ivgroma.com` (robots.txt `Disallow: /`), `tempocasa.it` (Cloudflare), `pvp.giustizia.it` e `immobildream.it` (contenuti solo via JavaScript).
  - **Aste**: titolo con prefisso `[ASTA]`, descrizione con prezzo base, offerta minima, tribunale, procedura e data; scartate quote parziali, nuda proprietà, usufrutto e diritto di superficie.
  - **Contatti**: delegati, custodi, curatori e agenti (nome, telefono, email) vengono riportati nella riga `Contatti:` della descrizione; i nomi di debitori/esecutati non vengono salvati.
  - Scartati automaticamente: affitti, annunci venduti, pagine elenco/agenzia/blog, immobili fuori dalla Città Metropolitana di Roma, dati incoerenti (€/mq < 200 o > 25.000).
- `IMMOBILIARE_API_KEY`, `IDEALISTA_API_KEY`, `CASA_IT_API_KEY`, `WIKICASA_API_KEY`: Richiedono accordi B2B/API ufficiali.
