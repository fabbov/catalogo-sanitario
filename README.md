# Catalogo Sanitario — Giornate della Prevenzione

Applicazione per la gestione delle **Giornate della prevenzione**: registrazione delle persone partecipanti, raccolta delle valutazioni, generazione di promemoria/raccomandazioni operative per il caregiver e produzione di documenti (PDF/email).

> **Nota clinica.** Il software non è una cartella clinica e non formula diagnosi. Non raccoglie referti, valori di laboratorio, diagnosi o terapie. Produce promemoria e raccomandazioni operative da verificare con MMG/ASL, sulla base di regole cliniche approvate dal medico referente.

## Stato del progetto

Questo repository è in fase di **definizione/avvio**: al momento contiene la documentazione di requisiti e di design, non il codice applicativo.

- Regole cliniche (soglie, intervalli, eleggibilità, testi): **approvate** dal medico referente (19/11/2026).
- Requisiti funzionali e tecnici: redatti e approvati lato clinico; restano aperte alcune decisioni organizzative/privacy/IT (vedi `docs/requisiti/REQUISITI_FUNZIONALI_E_TECNICI.md`, §8).
- Implementazione: **avviata** (app locale del pilota, vedi `docs/superpowers/specs/2026-12-04-pilota-locale-export-import-design.md`). Fatti: scaffold Electron + React + TypeScript, modello dati SQLite, sola lettura delle schede importate, motore di regole versionato, interfaccia (elenco persone, scheda, valutazione con raccomandazioni in tempo reale, informativa privacy). Mancano: documenti, export/import, PIN, packaging.

## Sviluppo (app locale)

Richiede Node 22.13 o successivo (SQLite è `node:sqlite`, nessuna dipendenza nativa).

```bash
npm install
npm test            # test dei repository e degli handler IPC
npm run typecheck
npm run dev         # avvia l'app Electron in sviluppo
npm run build       # build di produzione (CSP restrittiva)
```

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

## Sviluppo Pilota Locale (Desktop)

L'attuale fase di sviluppo si concentra sul **pilota locale offline**, il cui design di riferimento è descritto in `docs/superpowers/specs/2026-12-04-pilota-locale-export-import-design.md`.

- **Tecnologia**: Electron + React 19 + TypeScript + SQLite.
- **Modalità**: Offline-first su 3 PC (Windows/macOS), dati locali in chiaro (in directory utente protette), export/import manuale di file cifrati (AES-256-GCM).
- **Invarianti**: Le persone inserite dai diversi operatori sono disgiunte; ogni scheda è modificabile solo sul PC che l'ha creata (sola lettura dopo l'import).

## Contenuto del repository

```text
.
├── README.md
├── docs/
│   ├── requisiti/
│   │   ├── REQUISITI_FUNZIONALI_E_TECNICI.md      # requisiti funzionali/tecnici generali
│   │   └── PROPOSTA_APPROVAZIONE_OFFLINE.md       # proposta strategica per modalità offline
│   └── superpowers/
│       └── specs/
│           └── 2026-12-04-pilota-locale-export-import-design.md  # SPECIFICHE ESECUTIVE PILOTA
└── tmp/
    └── 2026-12-04-pilota-locale-export-import-design.originale.md  # bozza originale (deprecata)
```

## Documentazione di Riferimento

1. **[Design Pilota Locale](docs/superpowers/specs/2026-12-04-pilota-locale-export-import-design.md)** — **Specifiche tecniche vincolanti** per l'implementazione della versione desktop (Electron).
2. [Requisiti funzionali e tecnici](docs/requisiti/REQUISITI_FUNZIONALI_E_TECNICI.md) — Fonte per ambito, regole cliniche, modello dati generale e criteri di accettazione.
3. [Proposta approvazione offline](docs/requisiti/PROPOSTA_APPROVAZIONE_OFFLINE.md) — Contesto strategico per la scelta dell'offline su portatili.

## Sviluppo

Il codice applicativo non è ancora presente. I prossimi passi per il builder (come da §7 del design pilota):

1. Setup ambiente Electron + React 19 + Vite + TypeScript.
2. Implementazione SQLite locale e logica di `dataset_id` (proprietà schede).
3. Implementazione motore regole cliniche locale (basato sulla POC autorizzata).
4. Sviluppo UI per anagrafica, valutazioni e gestione consensi/documenti.
5. Documenti (PDF raccomandazioni, bozza .eml, PDF privacy firmato): fatto.
6. Export cifrato `.gpexport`: fatto.
7. Import/unione archivi, annullamento e ripristino da backup: fatto.
8. Packaging Windows/macOS (`npm run dist:win` / `dist:mac`), blocco PIN, pulizia orfani — fatto.

## Licenza

Da definire. Prima del riuso o della distribuzione, concordare la licenza con il committente/proprietario del progetto.
