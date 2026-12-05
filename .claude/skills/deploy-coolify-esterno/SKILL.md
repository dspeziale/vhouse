---
name: deploy-coolify-esterno
description: Mette online vHouse sul Coolify esterno (server Hetzner) compilando l'immagine Docker in locale, pubblicandola su ghcr.io e facendola solo scaricare a Coolify. Usala per ogni deploy ("vai on line", "fai il deploy", "pubblica", "metti online") e per un rollback a una versione precedente.
---

# Deploy di vHouse su Coolify con build locale

Il server Coolify (Hetzner, condiviso con altre app) **non compila più**: le build sul server riempivano il disco e bloccavano la macchina.
L'immagine si compila sul PC, si pubblica su `ghcr.io/dspeziale/vhouse:<versione>` (pacchetto pubblico) e Coolify la scarica soltanto.

Come funziona: l'app Coolify ha build pack `dockerfile` con `dockerfile_location = /Dockerfile.coolify`.
Quel file contiene solo `FROM ghcr.io/dspeziale/vhouse:<versione>`. Il deploy aggiorna il tag e Coolify scarica l'immagine in pochi secondi.
L'API di Coolify non permette di passare il build pack a `dockerimage`, per questo si usa `Dockerfile.coolify`.

## Prima del deploy

0. **Idee di Vito** (pagina `/idee`). Leggi le idee nuove con l'account tecnico: `GET /api/idee?status=NUOVA`, dopo il login come negli altri script.
   - Per ognuna decidi se è utile e fattibile, rispettando sempre le regole su fonti e dati: niente aggiramento di robots.txt, CAPTCHA o termini d'uso, niente dati personali non necessari.
   - Se la realizzi:
     - prima del deploy: `PATCH /api/idee/<id>` con `{ status: 'IN_LAVORAZIONE' }`;
     - dopo il deploy: `{ status: 'IMPLEMENTATA', implementedIn: '<versione>', reply: '<cosa è cambiato e dove si trova>' }`.
   - Se non la realizzi: `{ status: 'NON_FATTIBILE' | 'SCARTATA' | 'IN_VALUTAZIONE', reply: '<perché, o cosa servirebbe>' }`.
   - Le risposte sono per Vito: in italiano, semplici, senza termini tecnici.
   - Nel riepilogo all'utente elenca le idee realizzate e quelle no.
   - Le idee con impatto grosso o con costi vanno chieste all'utente prima di realizzarle.
1. **Nessun caricamento in corso in produzione**: c'è il refresh notturno alle 02:00 e quelli manuali, e il deploy li interrompe. Se un caricamento è attivo, chiedi all'utente, a meno che non abbia detto esplicitamente di fare il deploy lo stesso.
2. **Docker Desktop avviato**: `docker info` deve rispondere.
3. **Lavoro committato** su `main`: lo script si ferma se ci sono modifiche tracciate non committate. I file locali non tracciati vengono ignorati (es. `scaricare.txt`).
4. Controllo dei tipi: `npx tsc --noEmit -p .` senza errori.
5. **Mai nel commit o nell'immagine**: `account.txt`, `.env`, `raw/` (dati personali), i PDF del CRM. `.dockerignore` li esclude già: controlla che resti così, perché l'immagine è pubblica.

## Deploy

Dalla radice del repository:

```
node .claude/skills/deploy-coolify-esterno/deploy.mjs
```

Lo script fa, in ordine:

1. `npm run version:bump`, cioè +2 sul terzo numero, e il commit `chore: <versione>`.
2. `docker build` locale con i tag `<versione>` e `latest`.
3. `docker login ghcr.io`, con il token GitHub da `account.txt` passato su stdin, poi `docker push`.
4. Aggiorna `Dockerfile.coolify` al nuovo tag, poi fa commit e `git push`.
5. Deploy via API Coolify e attesa dello stato `finished`.
6. Verifica che la pagina `/login` mostri la nuova versione.

Opzioni:

- `--no-bump`: rifà build e deploy con la stessa versione, per esempio dopo un deploy fallito.
- `--rollback 0.1.44`: rimette online un'immagine già pubblicata, senza build.

I token non vanno mai stampati, né scritti in file o nel repository: lo script li legge da `account.txt` e li maschera negli errori.

## Dopo il deploy

- Controlla i log del container (`/api/v1/applications/<uuid>/logs`): devono comparire "database is now in sync" e "Ready".
- Se le modifiche lo richiedono, lancia la manutenzione su `/api/admin/maintenance`.
- Riavvia il caricamento completo (`POST /api/admin/refresh`) solo se l'utente lo vuole: il deploy interrompe quello in corso.
- Rispondi all'utente in italiano: versione online, cosa è cambiato e cosa resta da fare.

## Problemi noti

- **Deploy Coolify fallito**: apri il deployment su Coolify (`/api/v1/deployments/<uuid>`, campo `logs`). Di solito l'immagine non è stata trovata: verifica che il push sia andato a buon fine e che il tag in `Dockerfile.coolify` sia giusto.
- **Disco del server pieno**: la causa è la cache di build e le immagini vecchie. Pulisci con `docker builder prune -af && docker image prune -af` via SSH; la password di root la fornisce l'utente e va passata solo come variabile d'ambiente.
- **Workflow GitHub `Docker image`**: ora parte solo a mano (`workflow_dispatch`) ed è la riserva se Docker locale non è disponibile. Pubblica `latest` e lo SHA del commit; in quel caso metti in `Dockerfile.coolify` il tag dello SHA.
