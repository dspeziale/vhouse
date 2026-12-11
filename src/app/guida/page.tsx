'use client';

import { useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import AppShell from '@/components/AppShell';
import { PageHero } from '@/components/crm/ui';
import {
  Activity,
  BarChart3,
  Bell,
  BookOpen,
  Briefcase,
  Calendar,
  Contact,
  Database,
  FileSpreadsheet,
  Gauge,
  Gavel,
  HelpCircle,
  Home,
  Landmark,
  Layers,
  Mail,
  MapPin,
  PhoneCall,
  FileSignature,
  LayoutDashboard,
  Radar,
  Rocket,
  Search,
  Send,
  Settings,
  UserCog,
  Users,
  type LucideIcon,
} from 'lucide-react';

/* ------------------------------------------------------------------ */
/* Mattoncini di impaginazione                                          */
/* ------------------------------------------------------------------ */

function P({ children }: { children: ReactNode }) {
  return <p className="text-sm leading-relaxed text-slate-700">{children}</p>;
}

function H({ children }: { children: ReactNode }) {
  return <h3 className="pt-2 text-sm font-extrabold text-[#0B192C]">{children}</h3>;
}

function List({ items }: { items: ReactNode[] }) {
  return (
    <ul className="space-y-1.5 text-sm leading-relaxed text-slate-700">
      {items.map((it, i) => (
        <li key={i} className="flex gap-2">
          <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-teal-500" />
          <span>{it}</span>
        </li>
      ))}
    </ul>
  );
}

function Steps({ items }: { items: ReactNode[] }) {
  return (
    <ol className="space-y-2 text-sm leading-relaxed text-slate-700">
      {items.map((it, i) => (
        <li key={i} className="flex gap-3">
          <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#0B192C] text-[11px] font-extrabold text-white">{i + 1}</span>
          <span className="pt-0.5">{it}</span>
        </li>
      ))}
    </ol>
  );
}

function Tip({ children, tone = 'teal' }: { children: ReactNode; tone?: 'teal' | 'amber' }) {
  return (
    <div
      className={`rounded-xl border px-4 py-3 text-sm leading-relaxed ${
        tone === 'teal' ? 'border-teal-200 bg-teal-50 text-teal-900' : 'border-amber-200 bg-amber-50 text-amber-900'
      }`}
    >
      {children}
    </div>
  );
}

function Table({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200">
      <table className="w-full text-left text-sm">
        <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wide text-slate-500">
          <tr>
            {head.map((h) => (
              <th key={h} className="px-3 py-2">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 text-slate-700">
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => (
                <td key={j} className="px-3 py-2 align-top">
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Go({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="font-bold text-teal-700 underline decoration-teal-300 underline-offset-2 hover:text-teal-900">
      {children}
    </Link>
  );
}

/* ------------------------------------------------------------------ */
/* Contenuti                                                            */
/* ------------------------------------------------------------------ */

interface Section {
  id: string;
  title: string;
  icon: LucideIcon;
  group: string;
  /** parole chiave aggiuntive per la ricerca */
  keywords: string;
  body: ReactNode;
}

const SECTIONS: Section[] = [
  {
    id: 'primi-passi',
    title: 'Primi passi',
    icon: Rocket,
    group: 'Per iniziare',
    keywords: 'accesso login password menu ruoli amministratore agente analista mobile',
    body: (
      <>
        <P>
          vHouse raccoglie gli immobili in vendita e in affitto a Roma e provincia (agenzie, privati e aste giudiziarie), li confronta con il mercato della zona e ti aiuta a
          gestire venditori, acquirenti e richiami in un unico posto.
        </P>
        <H>Accesso</H>
        <List
          items={[
            'Entra con email e password che ti ha dato l’amministratore. La sessione dura 7 giorni.',
            'Se dimentichi la password chiedi all’amministratore di reimpostarla dalla pagina Utenti.',
            'Su telefono il menu si apre con il pulsante in alto a sinistra.',
          ]}
        />
        <H>Il menu</H>
        <Table
          head={['Gruppo', 'Cosa trovi']}
          rows={[
            [<b key="i">Immobili</b>, 'Dashboard, Ricerca immobili, Opportunità, Mappa, Prospecting, Analisi di mercato, Atti di vendita'],
            [<b key="c">Clienti</b>, 'Venditori, Acquirenti, Contatti, Agenda'],
            [<b key="s">Sistema</b>, 'Alert, Fonti dati, Monitoraggio fonti, Utenti (solo amministratori), Impostazioni, Guida'],
          ]}
        />
        <H>Ruoli</H>
        <Table
          head={['Ruolo', 'Può fare']}
          rows={[
            ['Amministratore', 'Tutto: utenti, fonti dati, aggiornamenti, manutenzione, import.'],
            ['Agente', 'Immobili, CRM, contatti, agenda, import di elenchi e contatti, quotazioni OMI.'],
            ['Analista', 'Consulta immobili, mappe e analisi di mercato.'],
          ]}
        />
        <Tip>
          In alto c’è la ricerca rapida: scrivi una zona, una via o un numero di telefono e premi Invio per andare alla ricerca immobili. Il pulsante con le stelline apre
          l’assistente AI.
        </Tip>
      </>
    ),
  },
  {
    id: 'dashboard',
    title: 'Dashboard',
    icon: LayoutDashboard,
    group: 'Immobili',
    keywords: 'panoramica riquadri vendite affitti privati agenzie richiamare oggi grafici',
    body: (
      <>
        <P>La prima pagina riassume il mercato e il tuo lavoro del giorno. Ogni riquadro è cliccabile e apre la ricerca già filtrata.</P>
        <List
          items={[
            <>
              <b>Vendite e locazioni</b>: cinque riquadri (vendite da agenzia, vendite da privati, aste, locazioni da agenzia, locazioni da privati). Il numero dei privati con telefono è
              evidenziato: sono i proprietari che puoi chiamare direttamente.
            </>,
            <>
              <b>Da richiamare oggi</b>: i contatti la cui data di richiamo è oggi o già passata (vedi <a href="#contatti">Contatti e classi A–D</a>).
            </>,
            <>
              <b>Opportunità</b>: quanti immobili hanno uno score alto e i migliori del momento.
            </>,
            <>
              <b>Grafici</b>: distribuzione degli score e prezzo medio al mq per zona (solo vendite).
            </>,
          ]}
        />
      </>
    ),
  },
  {
    id: 'ricerca',
    title: 'Ricerca immobili e filtri',
    icon: Search,
    group: 'Immobili',
    keywords: 'filtri vendita affitto agenzie privati telefono aste ribassati nuovi salvati preferiti ordinamento prezzo mq tipologia stato zona salva ricerca',
    body: (
      <>
        <P>È la pagina principale per trovare immobili. I filtri sono nella testata scura e si combinano tra loro.</P>
        <H>Selettori principali</H>
        <List
          items={[
            <>
              <b>Vendita / Locazione / Tutti</b>: di default vedi le vendite. In affitto il prezzo è il canone mensile e il €/mq è al mese.
            </>,
            <>
              <b>Agenzie e privati / Agenzie / Privati con telefono</b>: “Privati con telefono” mostra solo i proprietari diretti, con il numero in evidenza sulla scheda.
            </>,
          ]}
        />
        <H>Viste rapide</H>
        <Table
          head={['Vista', 'Mostra']}
          rows={[
            ['Tutti', 'Mercato libero e aste insieme'],
            ['Mercato libero', 'Annunci di agenzie, costruttori e privati'],
            ['Aste giudiziarie', 'Immobili all’asta, con perizia, avviso e ordinanza quando disponibili'],
            ['Ribassati', 'Immobili il cui prezzo è sceso'],
            ['Nuovi', 'Pubblicati negli ultimi 7 giorni'],
            ['Salvati', 'I tuoi preferiti (icona segnalibro sulla scheda)'],
          ]}
        />
        <H>Altri filtri</H>
        <List
          items={[
            'Zona o comune, fascia di prezzo e di superficie (con scorciatoie già pronte), tipologia (anche più di una), stato dell’immobile, caratteristiche (ascensore, balcone, terrazzo, giardino, box).',
            'Score minimo: 50+ in linea col mercato, 60+ buoni, 75+ i migliori affari.',
            '“Online da 90+ giorni”: venditori potenzialmente più disposti a trattare.',
            'Testo libero: cerca anche nel nome e nel telefono dell’inserzionista.',
            'I filtri attivi compaiono come pillole: clicca la × per toglierne uno.',
          ]}
        />
        <H>Ordinamento</H>
        <P>
          Migliori affari (score), più recenti, prezzo crescente o decrescente, €/mq più basso, più grandi, <b>più sotto la media zona</b> e <b>più sopra la media zona</b>.
        </P>
        <H>Salvare una ricerca</H>
        <Steps
          items={[
            'Imposta i filtri che ti interessano.',
            'Premi “Salva ricerca” in alto.',
            'Riceverai un alert (nell’app e, se collegato, su Telegram) quando entra un immobile che corrisponde.',
          ]}
        />
        <Tip>L’indirizzo della pagina contiene i filtri: puoi copiarlo e mandarlo a un collega per fargli vedere la stessa ricerca.</Tip>
      </>
    ),
  },
  {
    id: 'quartieri',
    title: 'Quartieri e dati da completare',
    icon: MapPin,
    group: 'Immobili',
    keywords: 'quartiere da assegnare via strada garbatella olgiata manuale campi personalizzati altri dati telefono email linkedin facebook instagram proprietario',
    body: (
      <>
        <H>Come viene dato il quartiere</H>
        <List
          items={[
            'Prima dal nome della zona scritto nell’annuncio (es. “Garbatella”, “Olgiata”).',
            'Se manca, dalla via: per ogni via di Roma l’app conosce il quartiere (dati OpenStreetMap). Sulla scheda compare “ricavato dalla via”.',
            'Se non riesce, l’immobile resta senza quartiere: lo trovi in “Quartieri da assegnare” (dalla ricerca: Dove → Immobili senza quartiere).',
          ]}
        />
        <H>Assegnarlo a mano</H>
        <Steps
          items={[
            <>
              Apri <Go href="/immobili/da-assegnare">Quartieri da assegnare</Go>: in cima ci sono le vie con più immobili.
            </>,
            'Scrivi o scegli il quartiere e premi “Assegna”. Con la casella spuntata lo ricevono anche gli altri immobili della stessa via.',
            'La via viene ricordata: i prossimi annunci su quella via avranno il quartiere in automatico. Dalla scheda immobile puoi sempre usare “cambia quartiere”.',
          ]}
        />
        <H>Dati del proprietario e campi tuoi</H>
        <List
          items={[
            'Nella scheda immobile, riquadro “Stato contatto” → “Dati”: nome, telefono (anche se l’annuncio non lo ha), secondo telefono, email, LinkedIn, Facebook, Instagram.',
            'Nella scheda del contatto in Clienti, “Recapiti” → “Modifica” per gli stessi dati, più l’elenco degli immobili di sua proprietà.',
            '“Altri dati”, su immobili e contatti: aggiungi i campi che ti servono (spese condominiali, chiavi, motivo della vendita, tempistiche…).',
            'I venditori privati degli annunci sono in Clienti → Venditori (filtro “Privati da annunci”), collegati al loro immobile; restano anche nella ricerca immobili.',
          ]}
        />
      </>
    ),
  },
  {
    id: 'scheda',
    title: 'Scheda immobile',
    icon: Home,
    group: 'Immobili',
    keywords: 'foto contatti telefono whatsapp documenti perizia asta dettagli locali bagni piano classe energetica storico prezzo',
    body: (
      <>
        <P>Si apre cliccando una card. Contiene tutto quello che sappiamo dell’immobile.</P>
        <List
          items={[
            <>
              <b>Foto</b>: galleria a schermo intero. Alcuni siti caricano una sola foto: in quel caso trovi il link all’annuncio originale.
            </>,
            <>
              <b>Prezzo</b>, €/mq e scostamento dalla media di zona; badge <i>Locazione</i>, <i>Privato</i>, <i>Asta</i>.
            </>,
            <>
              <b>Proprietario privato</b>: riquadro viola con nome e telefono, pulsanti <i>Chiama</i> e <i>WhatsApp</i> e gli altri numeri trovati.
            </>,
            <>
              <b>Dettagli</b>: locali, camere, bagni, piano, stato, classe energetica, riscaldamento, anno, caratteristiche.
            </>,
            <>
              <b>Contatti dell’annuncio</b>: agenzia, telefono, email, custode o delegato per le aste.
            </>,
            <>
              <b>Documenti</b> (aste): perizia, avviso di vendita, ordinanza, planimetrie e foto, scaricabili.
            </>,
            <>
              <b>Analisi</b>: Opportunity Score con il dettaglio dei punti, punti di forza, rischi e confronto con la zona.
            </>,
            <>
              <b>Fonti</b>: tutti i portali in cui è pubblicato lo stesso immobile, con il link a ciascun annuncio.
            </>,
          ]}
        />
        <P>Dalla scheda puoi salvarlo nei preferiti, aggiungerlo a un venditore o proporlo a un acquirente.</P>
      </>
    ),
  },
  {
    id: 'aste',
    title: 'Aste giudiziarie',
    icon: Gavel,
    group: 'Immobili',
    keywords: 'aste prezzo base offerta minima ribassi occupato debitore libero terzi perizia custode delegato tribunale procedura lotto composizione stato',
    body: (
      <>
        <P>
          Per gli immobili all’asta l’app legge dalla scheda del portale (Aste Giudiziarie, Fallco Aste, Asteannunci) i dati della vendita e li mostra nel riquadro
          “Dettagli dell’asta” della scheda immobile.
        </P>
        <Table
          head={['Dato', 'Cosa trovi']}
          rows={[
            ['Prezzi', 'Prezzo base, offerta minima (di solito il 75% del base), rilancio minimo, valore di stima'],
            ['Date', 'Data dell’asta con i giorni che mancano e termine per presentare le offerte'],
            ['Ribassi', 'Storico delle vendite andate deserte con il prezzo di ciascuna e il ribasso totale dal primo prezzo'],
            ['Occupazione', 'Libero, occupato dal debitore, occupato da terzi; se è stato emesso l’ordine di liberazione'],
            ['Stato e composizione', 'Stato di manutenzione e ambienti descritti nella scheda (ingresso, soggiorno, camere, bagni…)'],
            ['Conformità', 'Se la scheda segnala conformità o difformità urbanistiche/catastali'],
            ['Procedura', 'Tribunale, numero di procedura, lotto, giudice, delegato alla vendita, custode, categoria catastale'],
          ]}
        />
        <H>Filtri e ordinamenti</H>
        <List
          items={[
            'Nella ricerca scegli la vista “Aste giudiziarie”: compaiono i filtri per occupazione (libero, occupato dal debitore, occupato da terzi), numero di ribassi (1+, 2+, 3+) e data (entro 7 o 30 giorni).',
            'Ordina per “Asta più vicina” (solo aste ancora da svolgere) o “Asta: ribasso maggiore”.',
            'Sulle card trovi occupazione, ribassi e data dell’asta a colpo d’occhio.',
          ]}
        />
        <Tip tone="amber">
          Un immobile “occupato dal debitore” di norma viene liberato dal custode; “occupato da terzi” richiede di verificare in perizia se il contratto è opponibile. I dati
          sono letti in automatico: fanno fede avviso di vendita e perizia (nei Documenti della scheda).
        </Tip>
      </>
    ),
  },
  {
    id: 'valutazione-contatti',
    title: 'Valutazione, stato contatto e frecce',
    icon: PhoneCall,
    group: 'Immobili',
    keywords: 'frecce precedente successivo scorrere valutazione omi euro affare stato contatto chiamata non risponde tel 1 tel 2 classe motivazione',
    body: (
      <>
        <H>Scorrere gli immobili con le frecce</H>
        <P>
          Nella scheda, in alto a destra, “Precedente” e “Successivo” portano all’immobile prima o dopo nell’ordine della ricerca da cui sei partito (di norma per Score).
          Funzionano anche i tasti ← e → della tastiera. Se apri una scheda senza passare dalla ricerca, l’ordine è la classifica per Score.
        </P>
        <H>Valutazione in euro</H>
        <List
          items={[
            'Valore OMI: forchetta minima e massima della zona moltiplicata per i mq. Il minimo vale per caratteristiche scarse, il massimo per caratteristiche alte.',
            'La stima si sposta nella forchetta in base alle caratteristiche (stato, piano e ascensore, terrazzo, giardino, box, classe energetica, attico): i punti sono mostrati sotto la barra.',
            'Prezzi reali di vendita: mediana €/mq degli atti della zona (ultimi 24 mesi, almeno 3 atti) moltiplicata per i mq.',
            'Accanto a ciascun valore trovi lo scostamento del prezzo richiesto: −15% o meno è un ottimo affare, da −5% a −15% un buon prezzo.',
          ]}
        />
        <H>Stato del contatto con il proprietario</H>
        <List
          items={[
            'In testata alla scheda: esito dell’ultima chiamata con la data (contattato, non risponde, non interessato, interessato, appuntamento…), classe, motivazione e prossimo richiamo.',
            'Per ogni numero (Tel 1, Tel 2…) vedi quante volte è stato chiamato, quando e con quale esito; un tocco sul numero avvia la chiamata.',
            '“Registra chiamata”: scegli il numero, l’esito, la classe e la motivazione. Se non risponde il richiamo è per domani, altrimenti segue la classe.',
            'Il proprietario diventa un contatto in Clienti alla prima chiamata (o viene collegato a quello già presente con lo stesso telefono).',
            'In ricerca, con “Privati con telefono”, filtra per da contattare, non rispondono, interessati o da richiamare oggi. Lo stato compare anche sulle card.',
          ]}
        />
      </>
    ),
  },
  {
    id: 'score',
    title: 'Come funziona l’Opportunity Score',
    icon: Gauge,
    group: 'Immobili',
    keywords: 'punteggio score calcolo media zona omi comparabili ribassi giorni online percentuale',
    body: (
      <>
        <P>
          Lo score (0–100) indica quanto un immobile è conveniente rispetto al mercato. Si calcola solo con regole trasparenti sui dati raccolti: non è una perizia.
        </P>
        <Table
          head={['Componente', 'Punti', 'Come si calcola']}
          rows={[
            ['Prezzo al mq rispetto alla zona', '40', 'Più è sotto la media degli immobili simili della stessa zona, più punti.'],
            ['Ribassi', '20', 'Riduzioni di prezzo già fatte e loro entità.'],
            ['Giorni online', '15', 'Più a lungo è sul mercato, più è probabile una trattativa.'],
            ['Caratteristiche', '15', 'Ascensore, terrazzo, giardino, box, stato e classe energetica.'],
            ['Zona', '10', 'Domanda della zona e allineamento con le quotazioni OMI.'],
          ]}
        />
        <H>La media di zona</H>
        <List
          items={[
            'Si confrontano solo immobili dello stesso gruppo di tipologia e dello stesso contratto (le vendite con le vendite, gli affitti con gli affitti).',
            'Se nella zona ci sono almeno 3 comparabili si usa la loro mediana; altrimenti, per le vendite, la media della forchetta OMI della zona.',
            'Se la zona non ha dati si usa il comune, ma con peso ridotto: la card mostra allora “vs simili” invece di “media zona”.',
            'Se mancano dati (es. nessun ribasso noto) quella parte non penalizza: il punteggio viene riproporzionato e avvicinato a 50.',
          ]}
        />
        <Tip tone="amber">
          Scostamenti molto forti (es. −90%) di solito indicano un errore nell’annuncio (prezzo o superficie sbagliati) o un immobile particolare (nuda proprietà, quota,
          box). Controlla sempre l’annuncio originale.
        </Tip>
      </>
    ),
  },
  {
    id: 'opportunita-mappa',
    title: 'Opportunità e Mappa',
    icon: Radar,
    group: 'Immobili',
    keywords: 'opportunità mappa posizione zona migliori',
    body: (
      <>
        <P>
          <Go href="/opportunita">Opportunità</Go> elenca gli immobili con lo score più alto, con la spiegazione del perché sono interessanti. Usa gli stessi filtri della
          ricerca.
        </P>
        <P>
          <Go href="/mappa">Mappa</Go> mostra gli immobili colorati per score. La posizione è approssimata alla zona quando l’annuncio non pubblica l’indirizzo esatto.
        </P>
      </>
    ),
  },
  {
    id: 'prospecting',
    title: 'Prospecting',
    icon: Layers,
    group: 'Immobili',
    keywords: 'list stacking segnali coda acquisizione ribasso ritirato online 90 giorni',
    body: (
      <>
        <P>
          Serve a trovare i proprietari più propensi a vendere sovrapponendo più “segnali”. Più segnali ha un immobile, più in alto finisce nella coda di acquisizione.
        </P>
        <Table
          head={['Segnale', 'Significato']}
          rows={[
            ['Ribasso', 'Il prezzo è stato abbassato'],
            ['Online >90gg', 'Sul mercato da più di tre mesi'],
            ['Sotto media zona', 'Prezzo al mq sotto la media della zona'],
            ['Da ristrutturare', 'Stato da ristrutturare'],
            ['Score 75+', 'Opportunity Score alto'],
            ['Asta', 'Immobile all’asta giudiziaria'],
            ['Nuovo (14gg)', 'Pubblicato da meno di due settimane'],
            ['Ritirato dal mercato', 'Annuncio sparito: il proprietario potrebbe cercare un’altra agenzia'],
          ]}
        />
        <P>Scegli quanti segnali minimi vuoi e quali, poi apri la scheda o aggiungi l’immobile ai venditori da contattare.</P>
      </>
    ),
  },
  {
    id: 'analisi',
    title: 'Analisi di mercato',
    icon: BarChart3,
    group: 'Immobili',
    keywords: 'analisi prezzi zona tipologia media mq omi',
    body: (
      <>
        <P>
          Prezzi richiesti al mq per zona e per tipologia, numero di annunci e ribassi. La tabella delle zone è ordinabile e mostra il prezzo medio rispetto alla forchetta OMI:
          verde se sotto, arancione se sopra.
        </P>
        <P>Scegli una zona dal menu in testata per vedere i dati solo di quella zona.</P>
      </>
    ),
  },
  {
    id: 'omi',
    title: 'Quotazioni OMI (ogni semestre)',
    icon: Landmark,
    group: 'Immobili',
    keywords: 'omi agenzia entrate quotazioni semestre inserimento excel incolla geopoi',
    body: (
      <>
        <P>
          Le quotazioni dell’Osservatorio del Mercato Immobiliare escono due volte l’anno: il 1° semestre in autunno, il 2° in primavera. Ad aprile e a ottobre ricevi un
          promemoria per aggiornarle.
        </P>
        <H>Inserire a mano</H>
        <Steps
          items={[
            <>
              Apri <Go href="/analisi/omi">Analisi → Quotazioni OMI</Go> e scegli il semestre.
            </>,
            'Per ogni zona scrivi il minimo e il massimo €/mq di compravendita (abitazioni civili, stato normale). Le celle modificate diventano gialle.',
            'Premi “Salva”. Svuotando entrambi i campi di una zona la sua quotazione viene cancellata.',
          ]}
        />
        <H>Incollare da Excel o Google Sheets</H>
        <Steps
          items={[
            'Prepara tre colonne: zona (nome, codice come Q.XII oppure CAP), minimo, massimo.',
            'Seleziona le righe, copia, premi “Incolla da Excel” e incolla. L’intestazione viene ignorata.',
            'Controlla l’anteprima (in rosso le righe con minimo maggiore del massimo) e salva.',
          ]}
        />
        <Tip>I valori si trovano su geopoi.agenziaentrate.gov.it (Consultazione valori immobiliari). Lo storico di ogni semestre resta salvato.</Tip>
      </>
    ),
  },
  {
    id: 'atti',
    title: 'Atti di vendita (ogni mese)',
    icon: FileSignature,
    group: 'Immobili',
    keywords: 'atti compravendita rogiti venduto abbinamento agenzia entrate mensile prezzo finale sconto trattativa',
    body: (
      <>
        <P>
          Gli atti di compravendita escono con 2–3 mesi di ritardo. Caricandoli ogni mese l’app li abbina agli annunci che avevamo raccolto: così sai quali immobili sono
          stati venduti, a quanto, e quanto si tratta davvero in ogni zona. Il 5 di ogni mese, se non hai ancora caricato atti, ricevi un promemoria.
        </P>
        <H>Caricare un file</H>
        <Steps
          items={[
            <>
              Apri <Go href="/atti">Atti di vendita</Go> e premi “Carica atti”. Se ti serve, scarica il modello CSV con le colonne consigliate.
            </>,
            'Scegli il file Excel o CSV: l’app propone a quale colonna corrisponde ogni campo. Correggi dove serve. Sono obbligatori data dell’atto e prezzo.',
            'Premi “Carica e abbina”. Gli atti già caricati in passato vengono riconosciuti e saltati.',
            'Dalla consultazione dei valori dichiarati dell’Agenzia delle Entrate: scegli “Copia dalla consultazione AdE”, incolla la tabella e indica la zona a cui si riferisce. Le date mese/anno sono accettate.',
          ]}
        />
        <H>Come vengono abbinati (solo regole)</H>
        <Table
          head={['Regola', 'Punti']}
          rows={[
            ['La via dell’atto compare nell’indirizzo o nel titolo dell’annuncio', '+35'],
            ['Stesso civico', '+15'],
            ['Stessa zona o CAP', '+10'],
            ['Superficie uguale (entro il 4%) / simile (entro il 10%); oltre il 20% di differenza', '+20 / +12 / −15'],
            ['Stessi vani', '+5'],
            ['Prezzo dell’atto tra l’80% e il 102% del richiesto (70–108%: +10; fuori: −10)', '+20'],
            ['Annuncio ritirato entro 4 mesi dalla data dell’atto', '+10'],
          ]}
        />
        <List
          items={[
            'Da 75 punti l’abbinamento è automatico e l’immobile viene segnato come “Venduto” con prezzo e data dell’atto.',
            'Tra 50 e 74 l’atto finisce in “Da verificare”: apri “Verifica”, guarda i candidati e scegli “È questo” oppure “Nessun annuncio corrisponde”.',
            'Un annuncio pubblicato più di 30 giorni dopo l’atto non viene mai considerato.',
            '“Ricalcola abbinamenti” riprova gli atti non ancora decisi, utile dopo che sono entrati nuovi annunci.',
          ]}
        />
        <H>Cosa ottieni</H>
        <List
          items={[
            'Sulla scheda dell’immobile: prezzo e data di vendita, con la percentuale rispetto al richiesto.',
            'In testata: di quanto il prezzo finale si discosta in media dal prezzo richiesto.',
            'Tabella per zona: €/mq venduto (atti) contro €/mq richiesto (annunci attivi) negli ultimi 12 mesi.',
          ]}
        />
        <Tip>Un caricamento sbagliato si può eliminare per intero dal riquadro “Caricamenti” (solo amministratori).</Tip>
      </>
    ),
  },
  {
    id: 'venditori-acquirenti',
    title: 'Venditori e Acquirenti',
    icon: Briefcase,
    group: 'Clienti',
    keywords: 'crm pipeline kanban incarico trattativa proposta visita abbinamento',
    body: (
      <>
        <P>
          <Go href="/crm/venditori">Venditori</Go> è la pipeline di acquisizione degli incarichi; <Go href="/crm/acquirenti">Acquirenti</Go> quella delle ricerche, visite,
          proposte e trattative. Trascina le schede da una colonna all’altra per cambiarne la fase.
        </P>
        <P>
          Per ogni acquirente puoi indicare zona, budget e caratteristiche: quando entra un immobile adatto ricevi un alert di abbinamento e lo trovi nella sua scheda.
        </P>
      </>
    ),
  },
  {
    id: 'contatti',
    title: 'Contatti e classi A–D',
    icon: Contact,
    group: 'Clienti',
    keywords: 'contatti classe a b c d richiamo ricontatto segnalatori proprietari import excel google sheets',
    body: (
      <>
        <P>
          In <Go href="/contatti">Contatti</Go> trovi proprietari, potenziali venditori, acquirenti, investitori, segnalatori, collaboratori e agenzie. A ogni contatto assegna
          una classe: l’app calcola da sola la data del prossimo richiamo.
        </P>
        <Table
          head={['Classe', 'Richiamo', 'Per chi']}
          rows={[
            ['A · Caldo', 'ogni settimana', 'Motivazione forte: pronto a vendere o comprare'],
            ['B · Tiepido', 'ogni mese', 'Interessato ma senza fretta'],
            ['C · Indeciso', 'ogni 2 mesi', 'Non ha ancora deciso (es. ha un immobile ma non una motivazione forte)'],
            ['D · Freddo', 'ogni 3 mesi', 'Di lungo periodo'],
          ]}
        />
        <List
          items={[
            'Quando registri una chiamata, una visita o un messaggio, la data del richiamo successivo si sposta in avanti in base alla classe.',
            'Ogni mattina alle 8 ricevi il promemoria “Richiami di oggi”; i filtri “Oggi” e “In ritardo” della pagina mostrano chi chiamare.',
            'Puoi sempre cambiare a mano la data del prossimo richiamo nella scheda del contatto.',
          ]}
        />
        <H>Importare contatti da Excel o Google Sheets</H>
        <Steps
          items={[
            'Premi “Importa Excel / Sheets” nella pagina Contatti.',
            'Carica un file .xlsx o .csv oppure incolla il link di un Google Sheet condiviso.',
            'Indica il tipo (venditori, acquirenti, segnalatori…), se è vendita o locazione, e collega le colonne (nome, cognome, telefono, telefono 2, email, indirizzo, classe, motivazione, note).',
            'I venditori con lo stesso telefono di un annuncio vengono collegati in automatico al loro immobile nella sezione Immobili.',
            'Controlla l’anteprima e conferma. I numeri già presenti non vengono duplicati.',
          ]}
        />
      </>
    ),
  },
  {
    id: 'agenda',
    title: 'Agenda',
    icon: Calendar,
    group: 'Clienti',
    keywords: 'agenda appuntamenti visite valutazioni attività da fare',
    body: (
      <P>
        Visite, valutazioni e acquisizioni in programma, più la lista delle cose da fare. Gli appuntamenti imminenti generano una notifica. Puoi collegare ogni appuntamento a
        un contatto e a un immobile.
      </P>
    ),
  },
  {
    id: 'alert',
    title: 'Alert e notifiche',
    icon: Bell,
    group: 'Sistema',
    keywords: 'alert notifiche ribasso nuovo annuncio ritirato ricerche salvate frequenza',
    body: (
      <>
        <P>
          In <Go href="/alert">Alert</Go> trovi le notifiche (nuove opportunità, ribassi, annunci ritirati, nuovi immobili per le ricerche salvate, richiami, promemoria) e
          l’elenco delle tue ricerche salvate, con la frequenza di invio (subito, ogni giorno, ogni settimana).
        </P>
        <P>Il numero sulla campanella in alto indica le notifiche non lette.</P>
      </>
    ),
  },
  {
    id: 'telegram',
    title: 'Notifiche su Telegram',
    icon: Send,
    group: 'Sistema',
    keywords: 'telegram bot notifiche collegare comandi oggi opportunita stato stop',
    body: (
      <>
        <Steps
          items={[
            <>
              Vai in <Go href="/impostazioni">Impostazioni</Go> → Telegram e premi “Collega Telegram”.
            </>,
            'Si apre il bot @vhouse_roma_bot: premi Avvia (il codice di collegamento viene inviato da solo).',
            'Torna nell’app: vedrai “Collegato”. Usa “Invia prova” per verificare.',
          ]}
        />
        <Table
          head={['Comando', 'Risposta']}
          rows={[
            ['/oggi', 'Contatti da richiamare oggi'],
            ['/opportunita', 'I migliori immobili del momento'],
            ['/stato', 'Stato degli aggiornamenti e numeri del database'],
            ['/stop', 'Scollega la chat'],
          ]}
        />
      </>
    ),
  },
  {
    id: 'email',
    title: 'Notifiche via email (Gmail)',
    icon: Mail,
    group: 'Sistema',
    keywords: 'email gmail password per le app notifiche credenziali smtp prova',
    body: (
      <>
        <H>Per ogni utente</H>
        <Steps
          items={[
            <>
              Vai in <Go href="/impostazioni">Impostazioni</Go> → Notifiche via email.
            </>,
            'Attiva “Ricevi le notifiche via email”: le notifiche arrivano al tuo indirizzo di accesso, raggruppate ogni pochi minuti.',
            'Usa “Invia email di prova” per verificare (controlla anche lo spam la prima volta).',
          ]}
        />
        <H>Configurazione (amministratore del server)</H>
        <Steps
          items={[
            'Sull’account Gmail che invierà le email attiva la verifica in due passaggi.',
            'In Account Google → Sicurezza → Password per le app crea una password (16 caratteri).',
            <>
              Imposta sul server <code className="rounded bg-slate-100 px-1">GMAIL_USER</code> (l’indirizzo Gmail) e{' '}
              <code className="rounded bg-slate-100 px-1">GMAIL_APP_PASSWORD</code> (la password per le app) e riavvia.
            </>,
          ]}
        />
        <P>
          Con l’email configurata, quando crei un utente o ne reimposti la password puoi spuntare “Invia email e password all’utente via email”.
        </P>
        <Tip tone="amber">Gmail consente circa 500 email al giorno per account: per invii massivi serve un servizio dedicato.</Tip>
      </>
    ),
  },
  {
    id: 'fonti',
    title: 'Fonti dati e aggiornamento automatico',
    icon: Database,
    group: 'Sistema',
    keywords: 'fonti siti agenzie aste aggiornamento notturno refresh crawler ritirati terreni',
    body: (
      <>
        <P>
          Gli immobili arrivano dai siti di agenzie e portali d’asta autorizzati, da feed e dagli elenchi che importi. Rispettiamo robots.txt e le condizioni d’uso dei siti.
        </P>
        <H>Aggiornamento automatico</H>
        <List
          items={[
            'Ogni notte alle 03:00 l’app rilegge tutte le fonti, aggiunge i nuovi annunci, aggiorna prezzi, foto e dettagli e cerca terreni anche su fonti dedicate.',
            'Gli annunci non più presenti vengono segnati come ritirati (e compaiono nel segnale “Ritirato dal mercato”). Se riappaiono tornano attivi.',
            'Al termine ricevi una notifica con il riepilogo. Gli amministratori possono avviare un aggiornamento a mano dal riquadro “Aggiornamento immobili”.',
          ]}
        />
      </>
    ),
  },
  {
    id: 'import-elenchi',
    title: 'Importare elenchi di annunci (privati)',
    icon: FileSpreadsheet,
    group: 'Sistema',
    keywords: 'import elenco excel xls csv privati affitti vendite upload raw betterplace',
    body: (
      <>
        <P>Per caricare gli export degli annunci dei privati (vendite o affitti) in formato .xlsx, .xls o .csv.</P>
        <H>Dall’app</H>
        <Steps
          items={[
            <>
              Apri <Go href="/fonti">Fonti dati</Go> → “Importa elenco annunci”.
            </>,
            'Scegli il file: il contratto (vendita o affitto) viene riconosciuto dal nome del file o dai titoli, ma puoi cambiarlo.',
            'Avvia: il file viene letto nel browser e inviato a blocchi. Alla fine vedi nuovi, aggiornati, uniti e scartati.',
          ]}
        />
        <H>Dalla cartella raw (per chi gestisce il server)</H>
        <P>
          Metti i file nella cartella <code className="rounded bg-slate-100 px-1">raw/</code> del progetto ed esegui{' '}
          <code className="rounded bg-slate-100 px-1">npm run import:raw</code>. I file importati vengono spostati in{' '}
          <code className="rounded bg-slate-100 px-1">raw/processed/</code>.
        </P>
        <List
          items={[
            'Reimportare lo stesso file non crea doppioni: gli annunci già presenti vengono aggiornati.',
            'Lo stesso immobile pubblicato su più portali viene unito in una sola scheda, solo se il contratto è lo stesso e, per i privati, il telefono coincide.',
            'Gli immobili nuovi vengono abbinati agli acquirenti e alle ricerche salvate.',
          ]}
        />
      </>
    ),
  },
  {
    id: 'monitoraggio',
    title: 'Monitoraggio fonti',
    icon: Activity,
    group: 'Sistema',
    keywords: 'monitoraggio api open data condizioni accesso verifiche',
    body: (
      <P>
        Controllo settimanale di API ufficiali, open data e condizioni d’accesso delle fonti: se un sito cambia le regole o smette di rispondere lo vedi qui, con lo storico
        delle verifiche.
      </P>
    ),
  },
  {
    id: 'impostazioni',
    title: 'Impostazioni, zone e CAP',
    icon: Settings,
    group: 'Sistema',
    keywords: 'impostazioni zone quartieri cap municipio rioni toponomastica esportazione dati privacy',
    body: (
      <>
        <List
          items={[
            <>
              <b>Zone e comuni</b>: le 115 zone toponomastiche di Roma (rioni R., quartieri Q., suburbi S., zone dell’Agro Z.) con municipio e CAP. Cerca per nome, codice o
              CAP; clicca una zona per vederne gli immobili.
            </>,
            'Gli amministratori possono aggiornare zone e CAP con “Aggiorna zone e CAP” e aggiungere zone personalizzate.',
            'Esportazione dei tuoi dati personali, collegamento Telegram e servizi collegati.',
          ]}
        />
      </>
    ),
  },
  {
    id: 'utenti',
    title: 'Gestione utenti (amministratori)',
    icon: UserCog,
    group: 'Sistema',
    keywords: 'utenti crea modifica ruolo password disattiva elimina accessi',
    body: (
      <>
        <Steps
          items={[
            <>
              Apri <Go href="/utenti">Utenti</Go> e premi “Nuovo utente”.
            </>,
            'Inserisci nome, email e una password iniziale (o premi “Genera”), scegli il ruolo e salva. Comunica all’utente email e password.',
            'Dalle icone di ogni riga puoi modificare, reimpostare la password, disattivare/riattivare o eliminare.',
          ]}
        />
        <List
          items={[
            'Un utente disattivato non può più entrare, ma il suo storico resta.',
            'Se un utente ha appuntamenti, trattative o attività, “Elimina” lo disattiva invece di cancellarlo.',
            'Non puoi disattivare o eliminare te stesso, e deve restare sempre almeno un amministratore attivo.',
          ]}
        />
      </>
    ),
  },
  {
    id: 'faq',
    title: 'Domande frequenti',
    icon: HelpCircle,
    group: 'Aiuto',
    keywords: 'faq domande problemi foto mancanti indirizzo zona sbagliata doppione',
    body: (
      <>
        <H>Un immobile non ha foto o ne ha una sola</H>
        <P>Alcuni siti caricano la galleria in modo che non possiamo leggerla. Apri l’annuncio originale dalla sezione Fonti della scheda.</P>
        <H>Perché la posizione sulla mappa non è precisa?</H>
        <P>Quando l’annuncio scrive la via (nel titolo, nell’indirizzo o nella descrizione) l’immobile va sul civico indicato, cercato nell’archivio nazionale dei numeri civici (ANNCSU) e in OpenStreetMap; se manca il civico va sulla via, nel tratto più vicino alla zona dell’annuncio. Se la via non c’è, l’immobile è posizionato al centro della sua zona. Il popup della mappa e la scheda dicono quale dei tre casi è.</P>
        <H>Vedo lo stesso immobile due volte</H>
        <P>Succede quando due portali riportano superfici o prezzi diversi. Segnalalo a un amministratore: è possibile unirli.</P>
        <H>Un annuncio è stato venduto ma risulta ancora attivo</H>
        <P>Viene segnato come ritirato al primo aggiornamento notturno in cui non lo troviamo più sul sito.</P>
        <H>Non ricevo le notifiche su Telegram</H>
        <P>Controlla in Impostazioni che risulti “Collegato” e usa “Invia prova”. Se avevi scritto /stop, collega di nuovo la chat.</P>
      </>
    ),
  },
];

const GROUPS = ['Per iniziare', 'Immobili', 'Clienti', 'Sistema', 'Aiuto'];

/** Testo semplice di un nodo React, per la ricerca nella guida. */
function textOf(node: ReactNode): string {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join(' ');
  if (typeof node === 'object' && 'props' in node) {
    const props = node.props as { children?: ReactNode; items?: ReactNode[]; head?: string[]; rows?: ReactNode[][] };
    return [textOf(props.children), textOf(props.items), textOf(props.head), textOf(props.rows)].join(' ');
  }
  return '';
}

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

const INDEX = SECTIONS.map((s) => ({ id: s.id, text: norm(`${s.title} ${s.keywords} ${textOf(s.body)}`) }));

export default function GuidaPage() {
  const [q, setQ] = useState('');
  const shown = useMemo(() => {
    const words = norm(q).split(/\s+/).filter(Boolean);
    if (!words.length) return SECTIONS;
    const ok = new Set(INDEX.filter((i) => words.every((w) => i.text.includes(w))).map((i) => i.id));
    return SECTIONS.filter((s) => ok.has(s.id));
  }, [q]);

  return (
    <AppShell title="Guida" subtitle="Come usare vHouse, passo per passo">
      <div className="space-y-6">
        <PageHero eyebrow="Guida" title="Come usare vHouse" subtitle="Tutte le funzioni spiegate passo per passo: ricerca, score, CRM, richiami, import, notifiche e amministrazione.">
          <div className="relative max-w-xl">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Cerca nella guida: es. richiami, OMI, Telegram, import…"
              className="w-full rounded-2xl border border-white/10 bg-white/10 py-3 pl-11 pr-4 text-sm text-white placeholder:text-slate-400 focus:border-teal-400 focus:outline-none"
            />
          </div>
        </PageHero>

        <div className="grid gap-6 lg:grid-cols-[230px_minmax(0,1fr)]">
          <nav className="hidden lg:block">
            <div className="sticky top-24 space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              {GROUPS.map((g) => {
                const items = shown.filter((s) => s.group === g);
                if (!items.length) return null;
                return (
                  <div key={g}>
                    <p className="mb-1 text-[10px] font-bold uppercase tracking-widest text-slate-400">{g}</p>
                    {items.map((s) => (
                      <a key={s.id} href={`#${s.id}`} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 hover:text-teal-700">
                        <s.icon className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{s.title}</span>
                      </a>
                    ))}
                  </div>
                );
              })}
            </div>
          </nav>

          <div className="min-w-0 space-y-4">
            {shown.length === 0 && (
              <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                Nessun argomento trovato per “{q}”.
              </div>
            )}
            {shown.map((s) => (
              <section key={s.id} id={s.id} className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
                <div className="mb-3 flex items-center gap-3">
                  <span className="grid h-9 w-9 place-items-center rounded-xl bg-teal-50 text-teal-700">
                    <s.icon className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">{s.group}</p>
                    <h2 className="text-base font-extrabold text-[#0B192C]">{s.title}</h2>
                  </div>
                </div>
                <div className="space-y-3">{s.body}</div>
              </section>
            ))}
            <p className="flex items-center gap-1.5 px-1 text-[11px] text-slate-400">
              <BookOpen className="h-3 w-3" /> Guida aggiornata con la versione {process.env.NEXT_PUBLIC_APP_VERSION}. <Users className="ml-1 h-3 w-3" /> Per dubbi rivolgiti
              all’amministratore.
            </p>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
