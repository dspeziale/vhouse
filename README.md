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
- `IMMOBILIARE_API_KEY`, `IDEALISTA_API_KEY`, `CASA_IT_API_KEY`, `WIKICASA_API_KEY`: Richiedono accordi B2B/API ufficiali.
