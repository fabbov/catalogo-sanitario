# Design — App locale per il pilota, con export/import raro tra due operatori

| Campo | Valore |
|---|---|---|
| Data | 4 dicembre 2026 |
| Stato | Proposto — in attesa di approvazione |
| Documenti di riferimento | `REQUISITI_FUNZIONALI_E_TECNICI.md` v1.0; `PROPOSTA_APPROVAZIONE_OFFLINE.md`; `docs/superpowers/specs/2026-11-24-offline-laptop-design.md` |
| Scopo | Descrivere l'applicazione locale con cui due operatori (inizialmente), su 3 PC (2 Windows, 1 macOS), in due zone diverse della città, raccolgono i dati reali del pilota delle Giornate della prevenzione e uniscono occasionalmente i due archivi tramite file di export/import |

## 1. Intenzione e perché

Il pilota parte con **due operatori** (inizialmente), su **3 PC** (2 Windows e 1 macOS), in **due zone diverse della città**. Non esiste ancora un server centrale operativo e non serve per la demo: la priorità è avere in fretta uno strumento che permetta di inserire le persone e le valutazioni **in locale**, generare le raccomandazioni e i documenti, e **solo ogni tanto** unire i due archivi.

Le persone sono **reali**. Il codice fiscale **non è obbligatorio** e non viene richiesto: l'identità della persona è un codice generato dall'app. L'assegnazione delle schede non esiste: ogni operatore inserisce liberamente chi incontra nella propria zona; i due si coordinano tra loro per non censire la stessa persona. L'operatore che usa l'app nella demo è un medico già autorizzato.

Il vantaggio atteso è partire subito, senza infrastruttura, e poter dimostrare il flusso completo. Il costo accettato è che l'unione dei due archivi è **manuale e rara**, e che la qualità dell'unione dipende dal coordinamento umano, non da un algoritmo.

## 2. Obiettivi

- Inserire e modificare in locale persone, valutazioni complete (WG-6, disfagia, misure, esami, screening, vaccinazioni, note) e attività.
- Calcolare le raccomandazioni in locale con le regole approvate, mostrandole durante la compilazione.
- Raccogliere la **firma per la privacy** (consenso/informativa) e registrarla in modo tracciabile.
- Generare in locale i documenti destinati alla persona/caregiver (PDF/bozza email), per la demo.
- **Storicizzare il PDF firmato** (privacy/consenso) associandolo alla persona e conservandone metadati e integrità (hash).
- Esportare l'intero archivio in un file versionato e importare quello dell'altro operatore.
- Unire i due archivi senza perdere dati, segnalando i sospetti duplicati e i conflitti invece di risolverli in silenzio.
- Mantenere un audit locale delle scritture, esportabile insieme ai dati.
- Funzionare senza rete per l'intera durata del pilota.

## 3. Non-obiettivi

- Server centrale, sincronizzazione automatica, login remoto, ruoli applicativi.
- Assegnazione esclusiva delle schede o liste pre-assegnate.
- Deduplica automatica tra i due archivi.
- Codice fiscale obbligatorio o come chiave primaria.
- Cruscotto aggregato, import Excel, stampe massive, invio email diretto, FHIR/OpenMRS, PWA/mobile (restano ai documenti esistenti, per una fase successiva).
- App desktop per più di due operatori: il modello è pensato per due copie che si scambiano file.

## 4. Anti-obiettivi (cosa sarebbe un fallimento)

- Perdere o sovrascrivere una scheda durante l'import.
- Duplicare una persona a ogni scambio di file.
- Unire in automatico due persone diverse solo perché hanno lo stesso nome, o fondere due valutazioni diverse senza che l'operatore veda cosa cambia.
- Costringere gli operatori a usare la riga di comando o a capire database e backup.
- Lasciare dati sanitari reali in cartelle sincronizzate da cloud drive o in file di export non protetti.

## 5. Vincoli

- **3 PC** (2 Windows, 1 macOS); nessun server. La licenza d'uso resta di due operatori, ma le installazioni sono 3.
- **Dati reali**: si applicano GDPR art. 9 e la DPIA; la deroga all'uso locale in chiaro va confermata dal DPO (§8 domanda 9 dei requisiti) prima dell'uso con persone reali.
- **Niente codice fiscale**: l'identità è un `public_code` generato localmente; il CF resta un campo facoltativo.
- **Unione rara**: non c'è bisogno di sincronizzazione continua né di merge per campo.
- **Regole cliniche**: approvate dal medico il 19/11/2026; testi e parametri si ricavano dal prototipo demo (§3.13.1 e §4 dei requisiti) e sono trattati come bundle clinico già autorizzato.
- **Operatore**: nella demo e nel pilota usa l'app un medico già autorizzato; per questo i documenti (PDF/bozza email) si possono emettere senza un ulteriore visto/blocco di validazione nell'app. L'autorizzazione alla consegna (RF-DOC-09) va comunque registrata prima di generare email/PDF quando il documento esce dall'app.
- **Privacy**: la firma per la privacy è requisito del pilota. Il consenso/informativa firmato va acquisito e storicizzato come PDF associato alla persona (metadati + hash + file). La modalità di acquisizione della firma (firma su carta e scansione, oppure firma su schermo nel tablet) è lasciata al builder, ma il risultato archiviato è un PDF.
- Fuso orario `Europe/Rome`; date di calendario come `DATE`, timestamp in UTC.

## 6. Approcci considerati e scelta

| # | Approccio | Pro | Contro |
|---|---|---|---|
| A | **App desktop locale (Tauri + SQLite), export/import manuale di file** | Dati in un vero DB locale, transazioni e cancellazione verificabili; nessun server; l'unione è esplicita e controllabile | Due installazioni; l'unione è manuale e dipende dal coordinamento umano |
| B | **App locale + "Invia al centro" a un piccolo servizio** | Nessun file da gestire; unione più comoda | Serve server, hosting, autenticazione; più lavoro e più superficie di sicurezza per due persone |
| C | **Solo locale per la demo, centro dopo** | La più veloce | Non dimostra il merge, che è parte del requisito |

**Scelto: A.** I dati sono reali, quindi un database locale vero (SQLite) è preferibile allo storage del browser; e con due sole copie l'unione tramite file è più semplice e più controllabile di un servizio centrale. L'approccio B resta la strada naturale quando il pilota diventerà una campagna con più operatori.

## 7. Decisioni vincolanti per il builder

1. **Client desktop Tauri 2 + React 19 + TypeScript + Vite**, UI riutilizzabile dal piano esistente. SQLite locale, accesso tramite pochi comandi Rust.
2. **Identità persona**: `public_code` (UUID generato alla creazione) è l'ID mostrato in scheda e nei documenti ed è la chiave di unione. `codice_fiscale` è facoltativo, `NULL` se assente; se presente deve essere unico nell'archivio locale.
3. **Duplicati**: il controllo locale usa `cognome + nome + data di nascita` (oppure età dichiarata se manca la data), normalizzati (maiuscole, niente accenti, spazi ridotti). Tra archivi diversi lo stesso controllo produce solo un **avviso**, mai una fusione automatica.
4. **Nessun ruolo amministratore nel software**: entrambi gli operatori hanno export e import. Il "master" è una convenzione operativa, non un permesso (vedi §12).
5. **Export**: snapshot completo in JSON versionato, UTF-8. È il formato di unione. Un CSV di sola lettura è un extra per il coordinatore, non il formato di scambio.
6. **Import**: sempre con anteprima; unione additiva; corrispondenza per ID; i conflitti si mostrano e si risolvono a mano; nessuna cancellazione o sovrascrittura silenziosa.
7. **Regole cliniche**: l'app esegue in locale il rule set approvato e versionato; ogni valutazione registra la versione usata. Quando esisterà il centrale, il server ricalcolerà in modo autorevole.
8. **Documenti**: PDF e bozza `.eml` generati in locale per il pilota, con l'indicazione che sono prodotti dall'app locale. La generazione server-side prevista dai requisiti resta valida per la fase centrale.
9. **Audit**: tabella locale append-only; inclusa nell'export come sezione facoltativa.
10. **Dati in chiaro sul disco**: ammesso solo nella directory dati dell'utente, con permessi ristretti, divieto di cartelle cloud, e file di export protetti quando viaggiano (vedi §13).
11. **Nessun codebase da riusare**: nel repository ci sono solo documenti. La UI React si costruisce da zero prendendo il prototipo demo e i requisiti come riferimento funzionale.
12. **Documenti locali**: testi delle raccomandazioni e contenuti del volantino "Denti e bocca puliti" si ricavano dal demo autorizzato (§3.13.1). I PDF/`.eml` sono generati in locale; non richiedono stato "da validare" perché l'operatore è un medico autorizzato, ma richiedono la registrazione dell'autorizzazione alla consegna quando il documento viene emesso.
13. **Privacy firmata e storicizzata**: per ogni persona si registra il consenso/informativa privacy (data, tipo, versione del testo, operatore che ha raccolto la firma, esito). Il PDF firmato viene archiviato in locale e collegato alla persona; l'archivio conserva anche hash e dimensione del file per verificarne l'integrità. L'operazione è tracciata nell'audit. Se manca il consenso firmato archiviato, l'app lo **segnala** chiaramente ma **non blocca** l'emissione dei documenti (decisione committente: solo segnalata).

## 8. Architettura

```text
[PC operatore A — zona 1]                         [PC operatore B — zona 2]
┌──────────────────────────┐                      ┌──────────────────────────┐
│ Tauri                    │                      │ Tauri                    │
│  ├ UI React + TS         │                      │  ├ UI React + TS         │
│  ├ comandi Rust          │                      │  ├ comandi Rust          │
│  ├ SQLite locale         │                      │  ├ SQLite locale         │
│  └ rule set locale       │                      │  └ rule set locale       │
└───────────┬──────────────┘                      └───────────┬──────────────┘
            │  export JSON (USB / cartella / email)            │
            └──────────────────►  scambio raro  ◄──────────────┘
                                  e import con anteprima
```

Nessun componente in rete. Lo scambio è un file che viaggia su USB, cartella condivisa o email; l'import avviene sull'altro PC quando serve.

### 8.1 Client desktop

- Tauri 2 con webview di sistema (WebView2 su Windows, WKWebView su macOS).
- Comandi Rust minimi: `export_dataset`, `preview_import`, `apply_import`, `list_import_batches`, `undo_import_batch`, `store_privacy_pdf`, `list_person_documents`, oltre ai comandi CRUD usati dalla UI.
- SQLite nella directory dati utente (`%APPDATA%\GiornatePrevenzione\` su Windows, `~/Library/Application Support/GiornatePrevenzione/` su macOS), fuori dalla cartella dell'app.
- I PDF firmati (privacy/consenso) sono salvati in una sottocartella dati dell'utente (es. `documents/privacy/`), con nome file deterministico basato su ID persona e hash; il DB conserva i metadati e il percorso relativo.
- Ogni salvataggio di valutazione è una transazione: tutti i blocchi o nessuno.

### 8.2 Regole e raccomandazioni offline

- Il rule set approvato (parametri e testi) è un dato versionato incluso nell'app; il motore di valutazione è locale.
- Gli stessi casi golden (`RC-01…12` e UAT di §7 dei requisiti) girano sul motore locale come test.
- La versione del rule set usata è salvata su ogni valutazione ed esportata.

## 9. Modello dati (delta rispetto a `REQUISITI_FUNZIONALI_E_TECNICI.md` §5)

Il modello resta quello dei requisiti, con queste differenze per il pilota locale:

- `Person.public_code` diventa l'identificativo mostrato e la chiave di unione; `codice_fiscale` è `NULL`-able, unico se presente; niente `cf_status` (non c'è provisioning né completamento differito).
- `Person.merged_into`: `public_code` della persona sopravvissuta a una fusione manuale; `NULL` se non fusa. Le persone fuse restano nel DB come soft-delete e non vanno rianimate dagli import.
- Nuova tabella locale `person_alias`: `alias_code` → `survivor_code`, per riconoscere gli ID delle persone fuse anche nei file che li contengono ancora.
- Ogni entità ha un UUID generato localmente, stabile anche dopo l'export/import.
- `Assessment` resta univoca per `(person, assessment_date)`; in import, stessa coppia con contenuto diverso è un **conflitto** da mostrare.
- Nuova entità `ConsentRecord` (per persona, storicizzabile): `id`, `person_id`, `consent_type` (es. `privacy_informativa`), `consent_version`, `status` (`given`/`revoked`/`missing`), `signed_at`, `collected_by`, `notes`.
- Nuova entità `Document` (storicizzazione documenti): `id`, `person_id`, `assessment_id` (nullable), `consent_record_id` (nullable), `type` (`privacy_signed_pdf` | `recommendations_pdf` | `eml`), `filename`, `storage_path` (relativo), `sha256`, `size_bytes`, `generated_at`, `generated_by`, `source` (`local`). Il PDF firmato della privacy usa `type=privacy_signed_pdf` e punta al `consent_record_id`.
- Nuova entità locale `import_batch`: `id`, `imported_at`, `source_operator`, `file_hash`, `counts` (JSON), `added_person_ids`, `added_assessment_ids`, `replaced_assessment_ids`, `applied_deletions`, `before_snapshot` (JSON delle versioni sostituite), `outcome`. Serve per anteprima, tracciabilità e annullamento.
- `AuditEvent` locale append-only, esportabile.
- Nessuna tabella di assegnazione, sync, idempotency key o LWW: non servono in questo modello.

## 10. Formato di export

File JSON, UTF-8, estensione `.json`, nome `giornate-<operatore>-<AAAAMMGG-HHMM>.json`.

```json
{
  "export_version": "1.0",
  "app_version": "0.1.0",
  "rule_set_version": "2026-11-19",
  "dataset_id": "uuid stabile dell'installazione",
  "operator": { "id": "...", "name": "...", "zone": "..." },
  "exported_at": "2026-12-04T10:00:00Z",
  "counts": { "persons": 0, "assessments": 0, "documents": 0 },
  "persons": [ { "public_code": "...", "codice_fiscale": null, "deleted_at": null, "...": "..." } ],
  "assessments": [ { "id": "...", "person_public_code": "...", "deleted_at": null, "...": "..." } ],
  "consents": [ { "id": "...", "person_public_code": "...", "consent_type": "privacy_informativa", "status": "given", "signed_at": "...", "...": "..." } ],
  "documents": [ { "id": "...", "person_public_code": "...", "type": "privacy_signed_pdf", "filename": "...", "sha256": "...", "content_base64": "...", "...": "..." } ],
  "audit": [ { "id": "...", "occurred_at": "...", "...": "..." } ]
}
```

Regole:

- L'export è uno **snapshot completo**, non incrementale: con poche decine di persone le dimensioni sono trascurabili e l'unione è più semplice. Funziona anche da **backup** (§13).
- `export_version` e `rule_set_version` sono obbligatori. Un file con `export_version` non riconosciuta viene rifiutato con messaggio chiaro; una `rule_set_version` diversa è ammessa (vedi §11.5).
- Le righe cancellate localmente (soft-delete) vengono esportate con `deleted_at` valorizzato, così l'intenzione di cancellazione viaggia.
- I **documenti** (incluso il PDF privacy firmato) sono inclusi nell'export con contenuto (`content_base64`) e hash: così il PDF firmato resta storicizzato anche quando l'archivio viene unito sull'altro PC. Per il pilota (poche decine di persone) la dimensione resta gestibile.
- Il file contiene dati sanitari reali e documenti firmati: va trattato come tale (vedi §13). È previsto un export protetto da password (archivio cifrato) per l'invio via email.

## 11. Import e unione

L'import non è una sincronizzazione: è un'unione con anteprima. Passi:

1. **Lettura e validazione** di schema, `export_version`, integrità e versione del rule set; file corrotto o `export_version` sconosciuta → rifiuto, nessuna scrittura.
2. **Anteprima** in sola lettura, che classifica ogni record in arrivo (vedi §11.1).
3. **Scelta dell'operatore**: importa i nuovi; per i sospetti duplicati default "salta"; per i conflitti scegli caso per caso (tieni locale / tieni in arrivo / salta). L'operatore vede prima/dopo.
4. **Applicazione** in un'unica transazione: unione additiva, nessuna cancellazione non confermata, nessuna sovrascrittura automatica. Viene creato un `import_batch`.
5. **Annullamento**: si possono rimuovere i record aggiunti da un lotto e ripristinare le versioni sostituite, se non sono state modificate dopo.

### 11.1 Classificazione dei record

- Persona **nuova**: nessun ID e nessuna corrispondenza nome+cognome+data/età.
- Persona **esistente**: stesso `public_code` (o `public_code` mappato da `person_alias`).
- **Sospetto duplicato**: ID diverso ma nome+cognome+data/età uguali; non si fonde da solo.
- Persona esistente con **campi anagrafici diversi**: differenza mostrata campo per campo; default "tieni locale", l'operatore può scegliere "tieni in arrivo" per i singoli campi.
- Valutazione **nuova**, **esistente identica**, **conflitto** (stessa persona e data, contenuto diverso).
- Consenso/documento **nuovo** (stesso `id` assente localmente): importato e collegato alla persona.
- Consenso/documento **esistente identico** (stesso `id` e stesso hash): no-op.
- **Cancellazione**: record con `deleted_at` in arrivo; mostrata a parte, default non applicata; se applicata è un soft-delete reversibile. Un record attivo in arrivo che localmente è cancellato viene segnalato, non riattivato in silenzio.

### 11.2 Fusione manuale di due persone

Quando un sospetto duplicato è davvero la stessa persona, l'operatore può **unire** le due schede:

- sceglie la persona che sopravvive (`survivor_code`);
- le valutazioni, i consensi, i documenti (PDF firmati inclusi) e i riferimenti della persona fusa passano alla sopravvissuta;
- la persona fusa resta come soft-delete con `merged_into = survivor_code`;
- viene scritto `person_alias(alias_code → survivor_code)`, così un futuro export dell'altro PC che contiene ancora il vecchio codice viene mappato sulla sopravvissuta e non ricrea il duplicato.

L'operatore può anche dichiarare "non sono la stessa persona": la coppia viene ricordata per non riproporre l'avviso.

### 11.3 Conflitti di valutazione e "tieni in arrivo"

- Un conflitto riguarda l'intera valutazione (tutti i blocchi, comprese le attività e gli override delle raccomandazioni). Con poche decine di persone e zone diverse i conflitti veri sono rari.
- **Tieni locale**: l'arrivo viene scartato.
- **Tieni in arrivo**: il contenuto locale viene sostituito con quello in arrivo, ma **l'`id` locale della valutazione resta lo stesso** (identità stabile). La versione precedente viene salvata in `import_batch.before_snapshot` per l'annullamento.
- Dopo lo scambio inverso la valutazione ha lo stesso `id` e lo stesso contenuto: l'unione converge, senza duplicati.

### 11.4 Proprietà dell'unione

- **Idempotenza pratica**: reimportare lo stesso file non crea duplicati, perché gli ID coincidono.
- **Convergenza**: dopo uno scambio bidirezionale entrambi gli archivi contengono l'unione; i record già presenti sono no-op.
- **Nessun orologio come arbitro**: i conflitti non si risolvono con "vince il più recente" basato sull'orologio del PC; decide l'operatore, con i dati davanti.
- **Tracciabilità**: ogni import registra file, hash, conteggi ed esito.

### 11.5 Versioni di app e regole

- `export_version` deve essere compatibile; in caso contrario il file si rifiuta.
- `rule_set_version` può differire tra i due PC: ogni valutazione conserva la versione con cui è stata calcolata; l'app include i rule set storici necessari a visualizzarla. Se una valutazione in arrivo cita un rule set non disponibile, viene importata ma mostrata in sola lettura finché non si aggiorna il bundle.
- Il `rule_set_version` in testa all'export è informativo (versione corrente dell'esportatore), non un vincolo per l'intero file.

## 12. Chi fa da "amministratore" per il merge

**Raccomandazione: nessun ruolo amministratore nell'applicazione.** Con due soli operatori e nessun server, un permesso speciale non sarebbe applicabile né utile: chiunque abbia il file può importarlo. Il software espone quindi export e import a entrambi, come richiesto.

Resta una **convenzione operativa**, non un permesso:

- uno dei due (il coordinatore) tiene la **copia master**, cioè l'archivio in cui confluiscono entrambi gli export;
- l'altro esporta periodicamente e invia il file; il coordinatore importa e, se vuole, rinvia all'altro l'export consolidato, che a sua volta importa;
- lo scambio è raro (a fine giornata, a fine settimana, o quando serve un documento completo).

La scelta di **chi** è il coordinatore è organizzativa, non tecnica. Se in futuro servirà un vero ruolo, si potrà introdurre quando ci sarà il centrale; per il pilota è evitabile.

## 13. Sicurezza e privacy (dati reali)

- Dati sanitari reali: categoria particolare (art. 9 GDPR). Servono base giuridica, informativa e DPIA prima dell'uso reale; la deroga al dato locale in chiaro va confermata dal DPO (§8 domanda 9).
- SQLite nella directory utente con permessi ristretti; nessuna cartella sincronizzata da OneDrive/iCloud/Dropbox.
- Blocco dell'app con PIN dopo un periodo di inattività (es. 15–30 minuti), coerente con `RF-AU-05`.
- File di export: da consegnare su USB o cartella condivisa controllata; per l'email usare l'export protetto da password. Il file contiene dati sanitari e va cancellato dopo l'import.
- Audit locale append-only; nessun dato personale nei log applicativi.
- **Backup**: l'export JSON completo è anche il backup. La UI espone "Esporta backup"; il ripristino avviene importando il backup in un'installazione vuota, con la stessa anteprima. Non c'è un comando di restore distruttivo separato.
- Il pilota accetta il rischio di perdita del PC, mitigato da export/backup frequenti.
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
- export/import con anteprima, sospetti duplicati, conflitti e fusione manuale (inclusi consensi e PDF firmati);
- audit locale.

**Fuori dalla demo (fase successiva):**

- cruscotto e indicatori aggregati;
- import Excel/CSV di persone;
- stampe massive;
- invio email diretto;
- sincronizzazione automatica e server centrale;
- FHIR/OpenMRS/FSE.

## 15. Relazione con i documenti esistenti

- Questo design **sostituisce, per il pilota**, il design offline del 24/11: non ci sono assegnazioni esclusive, sync, idempotency key né LWW. Restano validi il modello dati, le regole cliniche e i requisiti funzionali.
- Il percorso centrale Spring Boot 3 + PostgreSQL dei requisiti resta la direzione per la campagna vera; l'export JSON è progettato per essere importabile anche dal futuro centrale.
- `RT-04` (nessun dato clinico in chiaro nel browser) è rispettato: i dati stanno in SQLite, non nel browser; la deroga riguarda il disco locale.
- `RT-05` (logica clinica solo server-side) è derogato per il pilota: la logica gira in locale, versionata e testata; il server tornerà autorevole quando esisterà.
- `RF-AN-09` è allentato: l'ID mostrato è `public_code`; il CF è facoltativo.

## 16. Test e criteri di accettazione

- Export → import sull'altro PC: le persone e le valutazioni compaiono, nessun duplicato.
- Reimport dello stesso file: nessuna modifica, nessun duplicato.
- Due persone diverse con stesso nome e cognome ma date diverse: nessun avviso.
- Stessa persona inserita da entrambi (nome+cognome+data uguali, ID diversi): avviso di sospetto duplicato, decisione manuale.
- Fusione manuale di un sospetto duplicato: le valutazioni, i consensi e i PDF firmati passano alla persona scelta e un reimport del vecchio codice non ricrea il duplicato.
- Stessa valutazione (persona+data) con contenuto diverso: conflitto mostrato con prima/dopo, scelta manuale; "tieni in arrivo" conserva l'ID e l'annullamento ripristina la versione precedente.
- Persona esistente con un campo anagrafico corretto nell'altro archivio: differenza campo per campo, scelta esplicita.
- Cancellazione locale: viene esportata, mostrata in anteprima e applicata solo se confermata.
- Persona senza CF: esportata e importata correttamente, `public_code` mostrato ovunque.
- Consenso privacy registrato e PDF firmato archiviato: il record è visibile in scheda, il file è apribile, hash e metadati coincidono.
- Export/import con PDF firmato: il documento arriva sull'altro PC, resta collegato alla persona e l'hash coincide.
- File corrotto o `export_version` sconosciuta: rifiuto, archivio intatto.
- Import interrotto a metà: nessuna scrittura parziale (transazione).
- Annullamento di un import: i record aggiunti spariscono, quelli preesistenti restano, le versioni sostituite tornano.
- Casi golden `RC-01…12` verdi sul motore locale.
- Verifica privacy: nessun export in cartelle cloud; blocco PIN; log senza dati personali.
- Backup esportato e reimportato in un'installazione vuota: archivio ricostruito, inclusi i PDF firmati.

## 17. Domande aperte e dipendenze

**Chiuse dal committente (4 dic 2026):**

- **Codebase**: si parte da zero (nel repo ci sono solo documenti).
- **Bundle clinico**: si ricava dal prototipo demo, già autorizzato dal medico; i testi approvati sono in §3.13.1 e §4 dei requisiti.
- **Macchine**: 3 installazioni (2 Windows, 1 macOS).
- **Visto/autorizzazione**: l'operatore è un medico già autorizzato; nessun visto aggiuntivo nel flusso. L'autorizzazione alla consegna del documento (RF-DOC-09) va comunque registrata quando si genera PDF/email.
- **Dati**: reali.

**Restano aperte (non bloccano la demo, ma bloccano l'uso con dati reali o la distribuzione):**

- **DPO/DPIA** (§8 domanda 9): conferma scritta della deroga per dati reali in chiaro sul PC e delle modalità di scambio dei file. Dato che i dati sono reali, va chiusa prima del go-live del pilota.
- **Chi è il coordinatore/master** tra i due operatori (decisione organizzativa; il software non la impone).
- **Cifratura dell'export**: se l'invio avviene via email, password e canale vanno concordati.
- **Backup**: dove e con quale frequenza, e chi lo verifica.
- **Firma/installazione**: per macOS serve notarizzazione Apple Developer (o istruzione "Apri comunque"); per Windows serve certificato di code-signing per evitare SmartScreen. Se non disponibili, la demo parte comunque con istruzioni manuali.
- **Data della prima Giornata**: non indicata; se arriva, si taglia l'ambito al flusso dentro-la-demo (§14).

## 18. Lascito al builder (decisioni che può prendere da sé)

- Libreria SQLite e struttura esatta delle tabelle.
- Libreria di generazione PDF/`.eml` in locale e impaginazione dei documenti.
- Dettagli di packaging (installer per utente, WebView2, eventuale firma/notarizzazione).
- Formato esatto dell'archivio cifrato e algoritmo di derivazione della password.
- Dettaglio dell'anteprima di import e della UI di risoluzione dei conflitti.
- Meccanismo di blocco PIN e gestione della sessione locale.
