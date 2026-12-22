# Catalogo Sanitario — Giornate della Prevenzione

Applicazione per la gestione delle **Giornate della prevenzione**: registrazione delle persone partecipanti, raccolta delle valutazioni, generazione di promemoria/raccomandazioni operative per il caregiver e produzione di documenti (PDF/email).

> **Nota clinica.** Il software non è una cartella clinica e non formula diagnosi. Non raccoglie referti, valori di laboratorio, diagnosi o terapie. Produce promemoria e raccomandazioni operative da verificare con MMG/ASL, sulla base di regole cliniche approvate dal medico referente.

## Stato del progetto

Questo repository è in fase di **definizione/avvio**: al momento contiene la documentazione di requisiti e di design, non il codice applicativo.

- Regole cliniche (soglie, intervalli, eleggibilità, testi): **approvate** dal medico referente (19/11/2026).
- Requisiti funzionali e tecnici: redatti e approvati lato clinico; restano aperte alcune decisioni organizzative/privacy/IT (vedi `docs/requisiti/REQUISITI_FUNZIONALI_E_TECNICI.md`, §8).
- Implementazione: **da avviare**.

## Cosa fa il sistema

- **Anagrafica persone**: registrazione partecipanti (dati minimi), riferimenti (caregiver, MMG, ADS/tutore), ricerca/filtri.
- **Valutazioni**: una o più valutazioni per persona, con storico, comprensive di:
  - Washington Group Short Set (WG-6);
  - screening disfagia (Dysphagia Diamond);
  - misure (PA, peso, altezza, circonferenza vita, BMI);
  - esami e visite (stato/data, senza valori di referto);
  - screening oncologici (eleggibilità per età/sesso);
  - vaccinazioni;
  - note.
- **Motore di raccomandazioni**: genera attività/promemoria a partire dalle regole approvate (es. screening da programmare, rivalutazione disfagia, controlli, vaccini), con testi modificabili.
- **Follow-up**: tracciamento attività aperte/completate.
- **Documenti**: generazione di PDF/email/stampe per persona o caregiver.
- **Cruscotto**: indicatori aggregati per quartiere e periodo, export CSV (previsto).
- **Controllo accessi e audit**: autenticazione, ruoli (Operatore, Coordinatore, Amministratore), tracciamento delle operazioni.

## Stack previsto

Stack di riferimento indicato nei requisiti (da confermare in sede di bootstrap del progetto):

- **Backend**: Java 21 + Spring Boot 3
- **Database**: PostgreSQL
- **Frontend**: web app (React/TypeScript previsto nei documenti di design)

### Pilota locale (design in valutazione)

Per il pilota iniziale (2 operatori, 3 PC, senza server centrale) è stato redatto un design offline-first:

- **Desktop**: Tauri 2 + React + TypeScript + SQLite
- Dati locali in chiaro solo nella directory utente, con scambio dati tra operatori tramite export/import manuale di file
- Regole cliniche eseguite in locale (bundle versionato); il server, quando presente, resta autorevole

Vedi `docs/requisiti/PROPOSTA_APPROVAZIONE_OFFLINE.md` e `tmp/2026-12-04-pilota-locale-export-import-design.originale.md`.

## Contenuto del repository

```text
.
├── README.md
├── docs/
│   └── requisiti/
│       ├── REQUISITI_FUNZIONALI_E_TECNICI.md      # requisiti funzionali/tecnici, modello dati, UAT, decisioni aperte
│       └── PROPOSTA_APPROVAZIONE_OFFLINE.md       # proposta per pilota offline su PC portatili
└── tmp/
    └── 2026-12-04-pilota-locale-export-import-design.originale.md  # design pilota locale export/import
```

## Documentazione

- [Requisiti funzionali e tecnici](docs/requisiti/REQUISITI_FUNZIONALI_E_TECNICI.md) — fonte principale per ambito, regole cliniche, modello dati, requisiti tecnici e criteri di accettazione.
- [Proposta approvazione offline](docs/requisiti/PROPOSTA_APPROVAZIONE_OFFLINE.md) — proposta operativa/tecnica per la modalità offline su portatili.
- [Design pilota locale export/import](tmp/2026-12-04-pilota-locale-export-import-design.originale.md) — design dettagliato per il pilota a due operatori senza server centrale.

## Sviluppo

Il codice applicativo non è ancora presente. I prossimi passi tipici, in base ai requisiti:

1. Confermare le decisioni organizzative aperte (privacy/retention, hosting, IdP, modalità Giornata, gestione post-go-live; vedi §8 dei requisiti).
2. Bootstrap del repository applicativo (backend Spring Boot + DB PostgreSQL + migrazioni).
3. Implementazione del modello dati e delle API per anagrafica/valutazioni.
4. Implementazione del motore regole (con casi di test RC-01…RC-12 / UAT).
5. UI operatore/coordinatore, generazione documenti, audit e controlli di accesso.

## Licenza

Da definire (nessun file di licenza presente nel repository al momento). Prima del riuso o della distribuzione, concordare la licenza con il committente/proprietario del progetto.
