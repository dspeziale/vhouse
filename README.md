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
  - **Aste**: titolo con prefisso `[ASTA]`, descrizione con prezzo base, offerta minima, tribunale, procedura e data; scartate quote parziali, vendita del solo usufrutto e diritto di superficie. La nuda proprietà si tiene, marcata nella descrizione.
  - **Nuda proprietà**: riconosciuta dal testo di titolo e descrizione (`src/lib/bare-ownership.ts`). Ha la vista rapida "Nuda proprietà", il badge sulle schede e non conta come affare negli abbinamenti.
  - **Contatti**: delegati, custodi, curatori e agenti (nome, telefono, email) vengono riportati nella riga `Contatti:` della descrizione; i nomi di debitori/esecutati non vengono salvati.
  - Scartati automaticamente: affitti, annunci venduti, pagine elenco/agenzia/blog, immobili fuori dalla Città Metropolitana di Roma, dati incoerenti (€/mq < 200 o > 25.000).
- **Aggiornamento automatico immobili** (pannello in `/fonti`, API `GET/POST /api/admin/refresh`). Di default in produzione gira ogni giorno alle 03:00, ora di Roma. Ogni esecuzione fa tre cose:
  1. ri-scansiona le fonti verificate, quindi trova nuovi annunci e variazioni di prezzo; i ribassi ricalcolano lo score e attivano gli abbinamenti;
  2. ricontrolla gli annunci non incontrati nel giro: quelli rimossi (404, redirect) o venduti passano a `REMOVED` ed escono dalle viste, e se tornano online vengono riattivati;
  3. aggiorna i giorni online e manda una notifica di riepilogo ad admin e agenti.

  Lo storico delle esecuzioni è in `refresh_runs`. Se il server era spento all'orario previsto, l'esecuzione parte appena possibile, entro 6 ore. Le esecuzioni interrotte da un riavvio restano segnate come `INTERRUPTED`.

  Variabili d'ambiente:
  - `REFRESH_ENABLED`: attiva o disattiva la pianificazione;
  - `REFRESH_TIME`: orario (default `03:00`);
  - `REFRESH_DAYS`: `daily` (default) oppure i giorni, es. `mon,thu`;
  - `REFRESH_MAX_PAGES`: pagine per fonte (default 100);
  - `REFRESH_CHECK_LIMIT`: annunci ricontrollati per esecuzione (default 200);
  - `REFRESH_SEEDS`: elenco delle fonti; di default le fonti verificate, filtrate su `SCRAPER_ALLOWED_DOMAINS`.

  Nelle ricerche `includeRemoved=true` mostra anche gli annunci ritirati.
- `TELEGRAM_BOT_TOKEN` (token da @BotFather) e `APP_URL`: attivano il **bot Telegram**. Ogni utente collega la propria chat da Impostazioni → Notifiche Telegram (link monouso, valido 15 minuti). Tutte le notifiche dell'app vengono inoltrate su Telegram. Comandi del bot: `/oggi` (contatti da richiamare), `/opportunita`, `/stato`, `/stop`. Il bot riceve con long polling, quindi non serve un webhook.
- `IMMOBILIARE_API_KEY`, `IDEALISTA_API_KEY`, `CASA_IT_API_KEY`, `WIKICASA_API_KEY`: Richiedono accordi B2B/API ufficiali.
