# Design — App locale per il pilota, con export/import raro tra due operatori

| Campo | Valore |
|---|---|
| Data | 4 dicembre 2026; revisione del 22 dicembre 2026 |
| Stato | Rivisto con le decisioni del committente del 22 dicembre 2026 (§17) — in attesa di approvazione finale; implementazione non avviata |
| Documenti di riferimento | `REQUISITI_FUNZIONALI_E_TECNICI.md` v1.0; `PROPOSTA_APPROVAZIONE_OFFLINE.md`; `docs/superpowers/specs/2026-11-24-offline-laptop-design.md`; POC: https://giornate-prevenzione-demo.frostyhorn16.chatgpt.site (solo dati fittizi) |
| Scopo | Descrivere l'applicazione locale con cui due operatori (inizialmente), su 3 PC (2 Windows, 1 macOS), in due zone diverse della città, raccolgono i dati reali del pilota delle Giornate della prevenzione e uniscono occasionalmente i due archivi tramite file di export/import |

## 1. Intenzione e perché

Il pilota parte con **due operatori** (inizialmente), su **3 PC** (2 Windows e 1 macOS), in **due zone diverse della città**. Non esiste ancora un server centrale operativo e non serve per la demo: la priorità è avere in fretta uno strumento che permetta di inserire le persone e le valutazioni **in locale**, generare le raccomandazioni e i documenti, e **solo ogni tanto** unire i due archivi.

Le persone sono **reali**. Il codice fiscale **non è obbligatorio** e non viene richiesto: l'identità della persona è un codice generato dall'app. L'assegnazione delle schede non esiste: ogni operatore inserisce chi incontra nella propria zona. **Le persone sono sempre diverse tra un operatore e l'altro**: è un presupposto del progetto e permette di unire gli archivi senza fondere schede né risolvere conflitti. L'operatore che usa l'app nella demo è un medico già autorizzato.

Il vantaggio atteso è partire subito, senza infrastruttura, e poter dimostrare il flusso completo. Il costo accettato è che l'unione degli archivi è **manuale e rara** e che ogni scheda si modifica solo sul PC in cui è stata creata.

## 2. Obiettivi

- Inserire e modificare in locale persone, valutazioni complete (WG-6, disfagia, misure, esami, screening, vaccinazioni, note) e attività.
- Calcolare le raccomandazioni in locale con le regole approvate, mostrandole durante la compilazione.
- Raccogliere la **firma per la privacy** (consenso/informativa) e registrarla in modo tracciabile.
- Generare in locale i documenti destinati alla persona/caregiver (PDF/bozza email), per la demo.
- **Storicizzare il PDF firmato** (privacy/consenso) associandolo alla persona e conservandone metadati e integrità (hash).
- Esportare l'intero archivio in un file versionato e **sempre cifrato**, e importare quello dell'altro operatore.
- Unire gli archivi senza perdere dati: le schede dell'altro operatore si aggiungono o si aggiornano, le proprie non vengono mai toccate.
- Mantenere un audit locale delle scritture, esportabile insieme ai dati.
- Funzionare senza rete per l'intera durata del pilota.

## 3. Non-obiettivi

- Server centrale, sincronizzazione automatica, login remoto, ruoli applicativi.
- Assegnazione esclusiva delle schede o liste pre-assegnate.
- Deduplica, fusione di persone e risoluzione di conflitti tra archivi: le persone sono sempre diverse.
- Modifica delle schede ricevute dall'altro operatore: sono in sola lettura.
- Cifratura del database e dei PDF archiviati in locale.
- Codice fiscale obbligatorio o come chiave primaria.
- Cruscotto aggregato, import Excel, stampe massive, invio email diretto, FHIR/OpenMRS, PWA/mobile (restano ai documenti esistenti, per una fase successiva).
- App desktop per una campagna con molti operatori: il modello è pensato per poche installazioni che si scambiano file.

## 4. Anti-obiettivi (cosa sarebbe un fallimento)

- Perdere o sovrascrivere una scheda durante l'import.
- Duplicare una persona a ogni scambio di file.
- Fondere due persone diverse solo perché hanno lo stesso nome.
- Modificare le proprie schede importando il file di un altro.
- Costringere gli operatori a usare la riga di comando o a capire database e backup.
- Lasciare dati sanitari reali in cartelle sincronizzate da cloud drive o in file di export non cifrati.

## 5. Vincoli

- **3 PC** (2 Windows, 1 macOS); nessun server. La licenza d'uso resta di due operatori, ma le installazioni sono 3.
- **Dati reali**: si applicano GDPR art. 9 e la DPIA; la deroga all'uso locale in chiaro (database e PDF non cifrati) va confermata dal DPO (§8 domanda 9 dei requisiti) prima dell'uso con persone reali.
- **Niente codice fiscale**: l'identità è un `public_code` generato localmente; il CF resta un campo facoltativo.
- **Persone disgiunte**: operatori diversi non inseriscono mai la stessa persona.
- **Unione rara**: non c'è bisogno di sincronizzazione continua né di merge per campo.
- **Regole cliniche**: approvate dal medico il 19/11/2026; testi e parametri si ricavano dal prototipo demo (§3.13.1 e §4 dei requisiti) e sono trattati come bundle clinico già autorizzato.
- **Operatore**: nella demo e nel pilota usa l'app un medico già autorizzato; per questo i documenti (PDF/bozza email) si possono emettere senza un ulteriore visto/blocco di validazione nell'app. L'autorizzazione alla consegna (RF-DOC-09) va comunque registrata prima di generare email/PDF quando il documento esce dall'app.
- **Privacy**: la firma per la privacy è requisito del pilota. Il consenso/informativa firmato va acquisito e storicizzato come PDF associato alla persona (metadati + hash + file). La modalità di acquisizione della firma (firma su carta e scansione, oppure firma su schermo nel tablet) è lasciata al builder, ma il risultato archiviato è un PDF.
- Fuso orario `Europe/Rome`; date di calendario come `DATE`, timestamp in UTC.

## 6. Approcci considerati e scelta

| # | Approccio | Pro | Contro |
|---|---|---|---|
| A | **App desktop locale (Electron + SQLite), export/import manuale di file** | Dati in un vero DB locale, con transazioni; nessun server; unione esplicita e controllabile | Più installazioni; unione manuale |
| B | **App locale + "Invia al centro" a un piccolo servizio** | Nessun file da gestire; unione più comoda | Serve server, hosting, autenticazione; più superficie di sicurezza |
| C | **Solo locale per la demo, centro dopo** | La più veloce | Non dimostra il merge, che è parte del requisito |

**Scelto: A.** I dati sono reali, quindi un database locale è preferibile allo storage del browser; con poche copie lo scambio di file è più semplice di un servizio centrale. L'approccio B resta la strada naturale per una campagna con più operatori.

### 6.1 Perché Electron e non Tauri

La prima versione di questa spec prevedeva Tauri 2, che resta tecnicamente valido. Per questo pilota si sceglie Electron perché:

- usa lo stesso motore Chromium su Windows e macOS, quindi moduli, date e stampa sono più uniformi; Tauri usa WebView2 su Windows e WKWebView su macOS;
- richiede un solo linguaggio, TypeScript, per interfaccia, regole, database e import/export: non serve Rust;
- la POC è in HTML e JavaScript, quindi le parti utili si portano in TypeScript;
- genera PDF da HTML senza una libreria dedicata.

Il costo accettato è un'app più pesante (indicativamente 100 MB o più), irrilevante su 3 PC, e la necessità di aggiornare Electron per le correzioni di sicurezza.

## 7. Decisioni vincolanti per il builder

1. **Client desktop Electron + React 19 + TypeScript + Vite**. SQLite locale, accessibile solo dal processo principale di Electron; la UI usa poche funzioni esposte e validate (§8.1).
2. **Identità persona**: `public_code` (UUID generato alla creazione) è l'ID mostrato in scheda e nei documenti. `codice_fiscale` è facoltativo, `NULL` se assente; se presente è unico tra le persone della stessa installazione di origine.
3. **Proprietà delle schede**: ogni installazione ha un `dataset_id` e ogni persona appartiene all'installazione che l'ha creata. Persona, valutazioni, consensi e documenti si modificano **solo lì**; sugli altri PC sono in sola lettura. Se un operatore usa due PC, ogni persona resta gestita dal PC in cui è stata inserita.
4. **Duplicati**: durante l'inserimento locale l'app avvisa se esiste già una persona con stesso `cognome + nome + data di nascita` (oppure età dichiarata), normalizzati (maiuscole, niente accenti, spazi ridotti). In import una coincidenza produce solo un avviso informativo: nessuna fusione e nessuna scelta richiesta.
5. **Nessun ruolo amministratore nel software**: tutti hanno export e import (§12).
6. **Export e import**: l'export è uno snapshot completo in un unico file **sempre cifrato con password** (§10); non esiste un export in chiaro. L'import ha sempre un'anteprima e si applica tutto o niente (§11).
7. **Regole cliniche**: l'app esegue in locale il rule set approvato e versionato; ogni valutazione registra la versione usata. Quando esisterà il centrale, il server ricalcolerà in modo autorevole.
8. **Documenti**: PDF (da un modello HTML, con font inclusi e accenti corretti) e bozza `.eml` generati in locale per il pilota, con l'indicazione che sono prodotti dall'app locale. La generazione server-side prevista dai requisiti resta valida per la fase centrale.
9. **Audit**: tabella locale append-only; inclusa nell'export.
10. **Dati in chiaro sul disco**: database e PDF locali **non sono cifrati dall'app** (decisione committente). Stanno solo nella directory dati dell'utente, con permessi ristretti e fuori da cartelle cloud. L'export è invece sempre cifrato (§13).
11. **Uso della POC**: nel repository ci sono solo documenti e la UI React si costruisce da zero. La POC è il riferimento per schermate, testi e volantino; il codice `.eml` si può adattare. Regole, PDF e salvataggio vanno riscritti (§8.2 e §8.3).
12. **Documenti locali**: testi delle raccomandazioni e contenuti del volantino "Denti e bocca puliti" si ricavano dal demo autorizzato (§3.13.1). I PDF/`.eml` sono generati in locale; non richiedono stato "da validare" perché l'operatore è un medico autorizzato, ma richiedono la registrazione dell'autorizzazione alla consegna quando il documento viene emesso.
13. **Privacy firmata e storicizzata**: per ogni persona si registra il consenso/informativa privacy (data, tipo, versione del testo, operatore che ha raccolto la firma, esito). Il PDF firmato viene archiviato in locale e collegato alla persona; l'archivio conserva anche hash e dimensione del file per verificarne l'integrità. L'operazione è tracciata nell'audit. Se manca il consenso firmato archiviato, l'app lo **segnala** chiaramente ma **non blocca** l'emissione dei documenti (decisione committente: solo segnalata).

## 8. Architettura

```text
[PC operatore A — zona 1]                    [PC operatore B — zona 2]
┌────────────────────────────┐               ┌────────────────────────────┐
│ Electron                   │               │ Electron                   │
│  ├ UI React + TS           │               │  ├ UI React + TS           │
│  ├ preload (API ristretta) │               │  ├ preload (API ristretta) │
│  └ processo principale     │               │  └ processo principale     │
│     ├ SQLite + PDF locali  │               │     ├ SQLite + PDF locali  │
│     └ export/import        │               │     └ export/import        │
│ Schede di A: modificabili  │               │ Schede di B: modificabili  │
│ Schede di B: sola lettura  │               │ Schede di A: sola lettura  │
└─────────────┬──────────────┘               └─────────────┬──────────────┘
              └──────── file cifrato (USB / cartella / email) ────────┘
```

Nessun componente in rete. Il terzo PC è un'installazione come le altre, con un proprio `dataset_id`.

### 8.1 Client desktop

- **Processo principale**: SQLite, file, cifratura, PDF, export e import. **UI**: nessun accesso diretto a Node.js, file o database.
- Funzioni esposte dal preload: CRUD usati dalla UI, `export_dataset`, `preview_import`, `apply_import`, `list_import_batches`, `undo_import_batch`, `restore_backup`, `store_privacy_pdf`, `list_person_documents`. Ogni parametro è validato nel processo principale, che applica anche la sola lettura delle schede importate.
- Impostazioni obbligatorie: `contextIsolation` e `sandbox` attivi, `nodeIntegration` disattivo, CSP restrittiva, solo contenuti locali, navigazione e nuove finestre bloccate.
- Nessuna chiamata di rete: niente telemetria, invio di crash report, aggiornamento automatico o download di dizionari ortografici.
- Dati in `%LOCALAPPDATA%\GiornatePrevenzione\` su Windows e `~/Library/Application Support/GiornatePrevenzione/` su macOS. Su Windows il percorso va **impostato esplicitamente all'avvio**, perché Electron usa per impostazione predefinita `%APPDATA%`, che può essere sincronizzata in rete sui PC aziendali.
- Aggiornare o disinstallare l'app non deve cancellare i dati.
- I PDF firmati stanno in `documents/privacy/`, con nome basato su ID persona e hash; il DB conserva metadati e percorso relativo. Il file va scritto completamente prima di registrarlo nel DB; eventuali file rimasti senza riferimento si ripuliscono all'avvio.
- Ogni salvataggio di valutazione è una transazione: tutti i blocchi o nessuno.

### 8.2 Regole e raccomandazioni offline

- Il rule set approvato (parametri e testi) è un dato versionato incluso nell'app. Il motore è un modulo TypeScript separato: riceve i dati della valutazione e restituisce le raccomandazioni, senza leggere la pagina come fa la POC.
- Gli intervalli si calcolano su **date di calendario**. La POC divide i giorni per 365,25 e quindi non considera scaduto il 20/11/2026 uno screening biennale del 20/11/2024: questo comportamento non va copiato.
- Gli stessi casi golden (`RC-01…12` e UAT di §7 dei requisiti) girano sul motore locale come test.
- La versione del rule set usata è salvata su ogni valutazione ed esportata.

### 8.3 Documenti

- Il PDF si genera da un modello HTML A4 versionato, con font inclusi nell'app. La POC elimina gli accenti ("Niccolò" diventa "Niccolo"): il nuovo PDF deve conservarli.
- Il PDF emesso viene archiviato con il suo hash. Per il pilota non è richiesto che due generazioni producano file identici byte per byte (deroga a `RT-34`).
- La bozza `.eml` contiene PDF e volantino, come nella POC.

### 8.4 Build e distribuzione

- Windows: installer per utente. macOS: `.dmg` adatto al processore del Mac del pilota (Intel, Apple Silicon o universale).
- La versione macOS si compila e si prova su macOS, quella Windows su Windows, con macchine reali o CI. Lo sviluppo può restare in WSL, ma non basta per la verifica finale.
- Le versioni minime dei sistemi operativi dipendono dalla versione di Electron adottata e vanno verificate sui 3 PC.

## 9. Modello dati (delta rispetto a `REQUISITI_FUNZIONALI_E_TECNICI.md` §5)

Il modello resta quello dei requisiti, con queste differenze per il pilota locale:

- `Person.public_code` diventa l'identificativo mostrato e la chiave di unione; `codice_fiscale` è `NULL`-able e, se presente, unico per `dataset_id`; niente `cf_status` (non c'è provisioning né completamento differito).
- `Person.dataset_id`: installazione che ha creato la persona e l'unica che può modificarla. Valutazioni, consensi e documenti seguono la persona.
- Nuova tabella locale `dataset`: `dataset_id`, `operator_name`, `zone`, `is_local`, `restore_epoch`, `revision`. Una sola riga ha `is_local = true`. `revision` cresce a ogni scrittura locale sui dati; `restore_epoch` cresce a ogni ripristino da backup. Insieme indicano quale snapshot è più recente senza usare l'orologio del PC.
- Ogni entità ha un UUID generato localmente, stabile anche dopo l'export/import.
- `Assessment` resta univoca per `(person, assessment_date)`.
- Nuova entità `ConsentRecord` (per persona, storicizzabile): `id`, `person_id`, `consent_type` (es. `privacy_informativa`), `consent_version`, `status` (`given`/`revoked`/`missing`), `signed_at`, `collected_by`, `notes`.
- Nuova entità `Document` (storicizzazione documenti): `id`, `person_id`, `assessment_id` (nullable), `consent_record_id` (nullable), `type` (`privacy_signed_pdf` | `recommendations_pdf` | `eml`), `filename`, `storage_path` (relativo), `sha256`, `size_bytes`, `generated_at`, `generated_by`, `source` (`local`). Il PDF firmato della privacy usa `type=privacy_signed_pdf` e punta al `consent_record_id`.
- Nuova entità locale `import_batch`: `id`, `imported_at`, `file_hash`, `datasets` (versione precedente e nuova di ciascuno), `counts` (JSON), `added_ids`, `before_snapshot` (versioni sostituite), `outcome`. Serve per tracciabilità e annullamento.
- `AuditEvent` locale append-only, esportabile.
- Nessuna tabella di assegnazione, sync, idempotency key, LWW, alias o fusione di persone: non servono in questo modello.

## 10. Formato di export

Un unico file cifrato, estensione `.gpexport`, nome `giornate-<operatore>-<AAAAMMGG-HHMM>.gpexport`. Dopo la decifratura è un archivio ZIP:

```text
data.json
documents/<sha256>.pdf
documents/<sha256>.eml
```

Esempio di `data.json`:

```json
{
  "export_version": "1.0",
  "app_version": "0.1.0",
  "rule_set_version": "2026-11-19",
  "exported_by": "dataset_id dell'installazione che esporta",
  "exported_at": "2026-12-04T10:00:00Z",
  "datasets": [
    { "dataset_id": "...", "operator_name": "...", "zone": "...", "restore_epoch": 0, "revision": 128 }
  ],
  "counts": { "persons": 0, "assessments": 0, "consents": 0, "documents": 0 },
  "persons": [ { "public_code": "...", "dataset_id": "...", "codice_fiscale": null, "deleted_at": null } ],
  "assessments": [ { "id": "...", "person_public_code": "...", "rule_set_version": "...", "deleted_at": null } ],
  "consents": [ { "id": "...", "person_public_code": "...", "consent_type": "privacy_informativa", "status": "given", "signed_at": "..." } ],
  "documents": [ { "id": "...", "person_public_code": "...", "type": "privacy_signed_pdf", "filename": "...", "sha256": "...", "size_bytes": 0 } ],
  "audit": [ { "id": "...", "dataset_id": "...", "occurred_at": "..." } ]
}
```

L'esempio mostra i campi essenziali; gli altri seguono il modello dati (§9).

### 10.1 Contenuto

- L'export è uno **snapshot completo**: contiene le schede proprie e quelle già importate. Vale quindi come file di scambio, archivio consolidato e **backup**.
- I documenti sono file separati, non base64 dentro il JSON: il file è più piccolo e ogni documento si verifica con il suo hash.
- Le righe cancellate (soft-delete) sono incluse con `deleted_at` valorizzato.
- `export_version` non riconosciuta → rifiuto con messaggio chiaro. Una `rule_set_version` diversa è ammessa (§11.4).

### 10.2 Cifratura

- **Sempre attiva**, anche per USB e backup. L'intero archivio, `data.json` compreso, è cifrato e protetto da modifiche con AES-256-GCM.
- La chiave deriva dalla password con scrypt e un salt casuale; salt e nonce sono nuovi a ogni export. I parametri stanno in un'intestazione autenticata, che non contiene dati personali.
- La password ha almeno 12 caratteri, si inserisce due volte e non viene salvata dall'app né scritta nei log. Va comunicata su un canale diverso da quello del file.
- **Senza password il file non è recuperabile**: l'app lo dice prima dell'export.
- Password errata e file alterato producono lo stesso messaggio e nessuna scrittura. L'app non lascia su disco copie temporanee in chiaro dell'archivio.

## 11. Import e unione

Poiché le persone sono sempre diverse e ogni scheda ha un solo PC che può modificarla, l'unione non genera conflitti. Una modifica ricevuta dal PC proprietario è sempre un aggiornamento. Passi:

1. **Lettura e verifica**: password, `export_version`, schema, hash e presenza dei documenti. Un errore blocca tutto senza scritture. I percorsi e le dimensioni dei file nell'archivio vanno controllati prima dell'estrazione.
2. **Anteprima** in sola lettura: per ogni installazione mostra quante schede sono nuove, aggiornate, invariate e cancellate.
3. **Conferma unica** dell'operatore.
4. **Applicazione** in un'unica transazione e creazione di un `import_batch`.

### 11.1 Regole per installazione di origine

Per ogni `dataset_id` nel file si confronta la coppia `(restore_epoch, revision)` con quella locale; `restore_epoch` ha la precedenza:

| Caso | Azione |
|---|---|
| Installazione locale (le proprie schede) | Ignorata: le proprie schede non cambiano mai con un import |
| Installazione non ancora presente | Si aggiungono tutte le schede, in sola lettura |
| Versione più recente | Si aggiungono le schede nuove e si aggiornano quelle esistenti |
| Stessa versione | Nessuna modifica |
| Versione più vecchia | Ignorata, con avviso |

- Le **cancellazioni** fatte dal proprietario appaiono nell'anteprima e si applicano come soft-delete.
- Una scheda presente in locale ma **assente** dal file non viene mai cancellata: l'app la segnala.
- Se il file contiene una versione delle **proprie** schede più recente di quella locale, l'app non la applica e avvisa: può indicare un ripristino da un backup vecchio o due PC con lo stesso `dataset_id`.
- Uno stesso `public_code` attribuito a due installazioni diverse è un errore: il file viene rifiutato.

### 11.2 Controllo del presupposto

Se una persona in arrivo ha lo stesso nome, cognome e data di nascita (o età) di una persona di un'altra installazione, oppure lo stesso codice fiscale, l'anteprima mostra un avviso informativo. L'import prosegue e le due schede restano separate. Gli operatori verificano tra loro e, se serve, il proprietario cancella la scheda in più.

### 11.3 Annullamento e proprietà

- Si può annullare l'ultimo import: i record aggiunti spariscono e le versioni sostituite tornano. Le schede proprie, anche se modificate nel frattempo, non cambiano.
- **Idempotenza**: reimportare lo stesso file non produce modifiche.
- **Convergenza**: dopo lo scambio nei due sensi, a parità di versioni, gli archivi contengono le stesse schede.
- **Nessun orologio come arbitro**: conta la versione, non l'ora del PC.
- **Tracciabilità**: ogni import registra hash del file, versioni, conteggi ed esito.

### 11.4 Versioni di app e regole

- `rule_set_version` può differire tra i PC: ogni valutazione conserva la versione con cui è stata calcolata e l'import non la ricalcola.
- L'app include i rule set storici necessari. Se manca quello di una valutazione ricevuta, la valutazione resta visibile con i risultati salvati e un avviso di aggiornare l'app.

### 11.5 Ripristino da backup

- Il ripristino è possibile solo in un'installazione vuota. L'operatore sceglie quale `dataset_id` del file riprendere: quelle schede tornano modificabili, le altre restano in sola lettura.
- Il ripristino aumenta `restore_epoch`, così gli altri PC riconoscono come più recenti gli export successivi.
- Il vecchio PC **non va più usato** con lo stesso archivio, altrimenti due copie modificherebbero le stesse schede.
- Si usa il file più recente tra il proprio backup e l'export consolidato del coordinatore. Le modifiche successive a quel file sono perse.

## 12. Chi fa da "amministratore" per il merge

**Raccomandazione: nessun ruolo amministratore nell'applicazione.** Con due soli operatori e nessun server, un permesso speciale non sarebbe utile: chiunque abbia il file e la password può importarlo. Il software espone quindi export e import a entrambi. Il coordinatore vede tutte le schede, ma modifica solo le proprie.

Resta una **convenzione operativa**, non un permesso:

- uno dei due (il coordinatore) tiene la **copia master**, cioè l'archivio in cui confluiscono gli export di tutte le installazioni;
- l'altro esporta periodicamente e invia il file; il coordinatore importa e, se vuole, rinvia all'altro l'export consolidato, che a sua volta importa;
- lo scambio è raro (a fine giornata, a fine settimana, o quando serve un documento completo).

La scelta di **chi** è il coordinatore è organizzativa, non tecnica. Se in futuro servirà un vero ruolo, si potrà introdurre quando ci sarà il centrale; per il pilota è evitabile.

## 13. Sicurezza e privacy (dati reali)

- Dati sanitari reali: categoria particolare (art. 9 GDPR). Servono base giuridica, informativa e DPIA prima dell'uso reale; la deroga al dato locale in chiaro va confermata dal DPO (§8 domanda 9).
- **Database e PDF locali non cifrati dall'app**: chi accede al disco o all'account del PC può leggerli. Si usano directory utente con permessi ristretti e nessuna cartella sincronizzata da OneDrive/iCloud/Dropbox. Si raccomanda di attivare BitLocker (o la cifratura dispositivo) e FileVault: è una misura del sistema operativo, non una funzione dell'app.
- Blocco dell'app con PIN dopo un periodo di inattività (es. 15–30 minuti), coerente con `RF-AU-05`. Il PIN blocca l'interfaccia ma **non protegge i file sul disco**; se ne conserva solo un hash con salt.
- File di export **sempre cifrati** (§10.2), su qualunque canale. La password viaggia separatamente e il file di scambio va cancellato dopo l'import.
- I PDF e le bozze `.eml` consegnati o salvati fuori dall'app sono invece leggibili da chi li riceve.
- Audit locale append-only; nessun dato personale nei log applicativi.
- **Backup**: l'export cifrato completo è anche il backup. La UI espone "Esporta backup"; il ripristino segue §11.5. La password del backup va conservata in un luogo sicuro diverso dal PC.
- Il pilota accetta il rischio di perdita del PC. I backup frequenti riducono la perdita dei dati, ma non impediscono a chi trova il PC di leggerli: per questo conta la cifratura del disco.
- Nessun dato reale in ambienti di sviluppo o test: fixture sintetiche.

## 14. Ambito della demo/pilota

**Dentro la demo:**

- anagrafica e riferimenti (senza CF obbligatorio);
- consenso/informativa privacy con firma e registrazione del record;
- archiviazione e storicizzazione del PDF privacy firmato (metadati + hash);
- valutazione completa con i blocchi approvati;
- raccomandazioni calcolate in locale e modificabili;
- piano attività (aperte/completate);
- PDF delle raccomandazioni e bozza `.eml` generati in locale;
- export cifrato e import con anteprima, annullamento e ripristino da backup (inclusi consensi e PDF firmati);
- schede dell'altro operatore consultabili in sola lettura;
- blocco con PIN;
- audit locale.

**Fuori dalla demo (fase successiva):**

- cruscotto e indicatori aggregati (presenti nella POC);
- import Excel/CSV di persone (presente nella POC);
- stampe massive (presenti nella POC);
- export CSV, che produrrebbe un file in chiaro (presente nella POC);
- invio email diretto;
- sincronizzazione automatica e server centrale;
- FHIR/OpenMRS/FSE.

## 15. Relazione con i documenti esistenti

- Questo design **sostituisce, per il pilota**, il design offline del 24/11, compresa la scelta di Tauri. Quel documento e `PROPOSTA_APPROVAZIONE_OFFLINE.md` restano invariati e riguardano la campagna estesa. Nel pilota non ci sono assegnazioni esclusive, sync, idempotency key né LWW. Restano validi il modello dati, le regole cliniche e i requisiti funzionali.
- Il percorso centrale Spring Boot 3 + PostgreSQL dei requisiti resta la direzione per la campagna vera; il contenuto dell'export, una volta decifrato, è progettato per essere importabile anche dal futuro centrale.
- `RT-04` (nessun dato clinico in chiaro nel browser) è rispettato: i dati stanno in SQLite, non nel browser; la deroga riguarda il disco locale. `RT-24` è derogato per database e PDF locali, ma rispettato per export e backup.
- `RT-05` (logica clinica solo server-side) è derogato per il pilota: la logica gira in locale, versionata e testata; il server tornerà autorevole quando esisterà.
- `RF-AN-09` è allentato: l'ID mostrato è `public_code`; il CF è facoltativo.

## 16. Test e criteri di accettazione

**Scambio e unione**

- Export → import sull'altro PC: persone, valutazioni, consensi e PDF compaiono in sola lettura; gli hash coincidono.
- Reimport dello stesso file: nessuna modifica.
- Il proprietario corregge una scheda ed esporta di nuovo: l'altro PC la aggiorna senza segnalare conflitti.
- Import di un file più vecchio: ignorato con avviso.
- Import dell'archivio consolidato: le proprie schede non cambiano, anche se modificate dopo l'ultimo export.
- Tentativo di modificare una scheda ricevuta: rifiutato anche dal processo principale, non solo dalla UI.
- Cancellazione fatta dal proprietario: mostrata in anteprima e applicata dopo la conferma. Scheda assente dal file: non cancellata.
- Stesso nome, cognome e data in due installazioni: avviso informativo, schede separate. Stesso codice fiscale: avviso, import non bloccato.
- Scambio tra tutte e tre le installazioni, con almeno un passaggio Windows → macOS e uno macOS → Windows.
- Import interrotto a metà: nessuna scrittura parziale.
- Annullamento dell'ultimo import: aggiunte rimosse, versioni precedenti ripristinate, schede proprie intatte.
- Ripristino in un'installazione vuota: archivio ricostruito, schede proprie modificabili ed export successivi accettati dagli altri PC.

**Export cifrato**

- Il file non contiene in chiaro nomi, dati sanitari o nomi dei documenti.
- Password errata, file alterato, file troncato o `export_version` sconosciuta: rifiuto, archivio intatto, nessun file temporaneo in chiaro.

**Funzioni e regole**

- Persona senza CF: creata, esportata e importata correttamente; `public_code` mostrato ovunque.
- Consenso registrato e PDF firmato archiviato: visibile in scheda, apribile, hash e metadati corretti. Consenso mancante: segnalato, non bloccante.
- Casi golden `RC-01…12` verdi sul motore locale.
- Screening biennale del 20/11/2024: non scaduto il 19/11/2026, scaduto il 20/11/2026.
- PDF con "Niccolò" e altri caratteri accentati: testo corretto su Windows e macOS.
- `.eml` apribile con PDF e volantino allegati.

**Installazione e privacy**

- Installazione, avvio e flusso completo provati sui sistemi Windows e macOS del pilota, senza rete.
- Su Windows i dati stanno in `%LOCALAPPDATA%` e nulla viene scritto in `%APPDATA%`. Aggiornamento e disinstallazione non cancellano l'archivio.
- Blocco PIN funzionante; log senza dati personali; nessuna chiamata di rete.

## 17. Domande aperte e dipendenze

**Chiuse dal committente (4 dic 2026):**

- **Codebase**: si parte da zero (nel repo ci sono solo documenti), con la POC come riferimento.
- **Bundle clinico**: si ricava dal prototipo demo, già autorizzato dal medico; i testi approvati sono in §3.13.1 e §4 dei requisiti.
- **Macchine**: 3 installazioni (2 Windows, 1 macOS).
- **Visto/autorizzazione**: l'operatore è un medico già autorizzato; nessun visto aggiuntivo nel flusso. L'autorizzazione alla consegna del documento (RF-DOC-09) va comunque registrata quando si genera PDF/email.
- **Dati**: reali.

**Chiuse dal committente (22 dic 2026):**

- **Tecnologia**: Electron al posto di Tauri.
- **Cifratura**: database locale non cifrato; export sempre cifrato.
- **Cartella dati Windows**: `%LOCALAPPDATA%`.
- **Formato di export**: archivio cifrato con `data.json` e documenti separati.
- **Unione**: le persone sono sempre diverse tra operatori; niente fusione né gestione dei conflitti.

**Da confermare con l'approvazione della spec:**

- **Sola lettura**: una scheda si modifica solo sul PC in cui è stata creata. È la regola che rende superflua la gestione dei conflitti, ma vale anche per un operatore che usi due PC.

**Restano aperte (non bloccano la demo, ma bloccano l'uso con dati reali o la distribuzione):**

- **DPO/DPIA** (§8 domanda 9): conferma scritta della deroga per dati reali in chiaro sul PC e delle modalità di scambio dei file. Dato che i dati sono reali, va chiusa prima del go-live del pilota.
- **Chi è il coordinatore/master** tra i due operatori (decisione organizzativa; il software non la impone).
- **Password dell'export**: chi la sceglie, come si comunica e dove si conserva quella dei backup.
- **Backup**: dove e con quale frequenza, e chi lo verifica.
- **Firma/installazione**: per macOS serve notarizzazione Apple Developer (o istruzione "Apri comunque"); per Windows serve certificato di code-signing per evitare SmartScreen. Se non disponibili, la demo parte comunque con istruzioni manuali.
- **Data della prima Giornata**: non indicata; se arriva, si taglia l'ambito al flusso dentro-la-demo (§14).

## 18. Lascito al builder (decisioni che può prendere da sé)

- Libreria SQLite e struttura esatta delle tabelle.
- Libreria di generazione PDF/`.eml` in locale e impaginazione dei documenti.
- Dettagli di packaging (strumento di build, installer per utente, eventuale firma/notarizzazione).
- Parametri scrypt e struttura dell'intestazione del file cifrato, nel rispetto di §10.2.
- Dettaglio dell'anteprima di import.
- Meccanismo di blocco PIN e gestione della sessione locale.
