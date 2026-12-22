# Memory – implementazione pilota locale

File di ripresa del lavoro. Aggiornarlo a ogni passo completato.
Spec di riferimento: `docs/superpowers/specs/2026-12-04-pilota-locale-export-import-design.md`
(§7 decisioni vincolanti, §9 modello dati, §10 formato export, §11 regole import, §16 test di accettazione, §18 libertà dell'implementatore).
Requisiti: `docs/requisiti/REQUISITI_FUNZIONALI_E_TECNICI.md` (§3.13.1 regole RC-01…12, §4 checklist clinica, §5 dati, §7 UAT).
POC di riferimento per schermate, testi e flusso: https://giornate-prevenzione-demo.frostyhorn16.chatgpt.site

App: Electron 45 + React 19 + TypeScript + Vite (electron-vite), SQLite con `node:sqlite`, offline, export/import cifrato tra operatori.

## Stato dei passi

| # | Passo | Stato |
|---|-------|-------|
| 1 | Scaffold | FATTO |
| 2 | Modello dati (migrazioni, repo, zod, IPC) | FATTO |
| 3 | Motore di regole | FATTO |
| 4 | UI (scheda persona, valutazione, piano) | FATTO |
| 5 | Documenti (PDF / .eml) | FATTO (PDF/Electron non eseguibile qui) |
| 6 | Export cifrato `.gpexport` | FATTO (dialogo di salvataggio Electron non eseguito qui) |
| 7 | Import / unione / annullamento / ripristino | FATTO (dialogo file Electron non eseguito qui) |
| 8 | Packaging, PIN, pulizia orfani, no-rete | FATTO (installer Win/mac non eseguiti qui; `electron-builder --linux dir` OK, `resources/` copiato) |

Passi 1–7 committati (e2841e1), passo 8 nel commit successivo. Verifiche: `npm run typecheck`, `NODE_NO_WARNINGS=1 npx vitest run` (73 test), `npm run build` OK.

Passo 8: `src/main/lock.ts` (PIN 6–12 cifre, scrypt, blocco dopo 20 min, throttling), `documents/cleanup.ts` (all'avvio), `LockScreen`/`SecurityView` in renderer, `electron-builder.yml` (NSIS per-utente, dmg, dati non cancellati in disinstallazione), `.github/workflows/build.yml`, `no-network.test.ts`. Da fare fuori da qui: build reale Win/mac, firma codice, prova su Electron reale, conferma DPO/DPIA.

## Comandi

- `npm run dev` / `build` / `start` / `typecheck`
- Test: `NODE_NO_WARNINGS=1 npx vitest run`
- Electron NON si avvia in questo ambiente (manca `libnspr4`, no sudo): verificare via test (vitest) e build. Il binario Electron richiede `node node_modules/electron/install.js` se manca.

## Architettura

- `src/shared/`: `domain.ts` (enum, `CURRENT_RULE_SET_VERSION`), `schemas.ts` (zod), `normalize.ts`, `dates.ts`, `types.ts` (DTO), `api.ts` (interfaccia `Api`, `CHANNELS`, `ApiResult`), `rules/{ruleset,engine,reconcile}.ts`.
- `src/main/`: `index.ts` (processo main, hardening), `handlers.ts` (`createHandlers`, `invoke`, `toApiError`), `paths.ts`, `db/{migrations,connection,store}.ts`, `repo/{dataset,persons,assessments,consents}.ts`.
- `src/preload/index.ts` + `index.d.ts`; `src/renderer/src/{main.tsx,App.tsx,styles.css}` (oggi: Setup, elenco persone con ricerca/badge sola lettura/elimina, nuova persona con conferma duplicati).
- `package.json` SENZA `"type":"module"` (output CJS, serve al preload sandboxed e a `__dirname`). CSP solo in build di produzione; alias `@shared` in `electron.vite.config.ts`.
- Cartella dati Windows: `%LOCALAPPDATA%\GiornatePrevenzione` (impostata prima di `ready`, copre sessionData/logs/crashDumps).

## Decisioni e invarianti

- **Proprietà**: ogni persona ha `dataset_id`; è scrivibile solo il dataset locale. `Store.assertOwnedPerson` protegge ogni scrittura (persone, valutazioni, consensi, documenti). Le righe importate hanno un altro `dataset_id` → l'import (passo 7) deve aggirare la guardia di scrittura dei repo.
- **Revision** incrementata una volta per `Store.write`. Audit append-only (trigger). Soft-delete persona ⇒ soft-delete delle sue valutazioni. Transazioni manuali (`BEGIN IMMEDIATE`, profondità annidata): `node:sqlite` non ha `.transaction()`.
- **Valutazioni**: tabelle figlie con chiave `(assessment_id, code)`, sostituite a ogni update. Indice unico parziale `(person_code, assessment_date)` dove `deleted_at IS NULL` → `DuplicateAssessmentDateError`.
- **Duplicati persona**: `name_key` (COGNOME|NOME maiuscolo senza accenti) + stessa data di nascita, o stessa età dichiarata se manca; `PossibleDuplicateError` superabile con `confirmDuplicate`.
- **IPC**: l'URL del sender deve corrispondere all'origine dell'app; envelope errore `{ok:false,error:{name,message,details}}`; `webRequest` blocca URL non-file salvo dev server.
- **Limiti misure**: solo valori positivi in zod; l'intervallo plausibile (RF-MI-07) è un avviso in UI.
- **Motore regole**: funzione pura `evaluate(input, ruleSet)`; date con aritmetica di calendario (29 feb + 1 anno = 28 feb; il giorno dell'anniversario è "dovuto"); dato mancante = sconosciuto; BMI/vita solo per adulti (≥18); sesso OTHER/NOT_INDICATED → nessuno screening mammella/cervice né soglia vita; età ignota → non eleggibile; cervice 3 anni se età <30.
- **Task**: codici `screen-breast|cervix|colorectal`, `eyes`, `dentist`, `bp`, `nutrition`, `labs`, `swallow`, `vax-flu|covid|pneumococcus`. Ordine categorie: Screening oncologici → Vaccinazioni → Visite ed esami → Disfagia → Misure e alimentazione.
- **`saveAssessment`**: se `tasks` è omesso li calcola il motore e li riconcilia (RF-RC-11: conserva id, testo personalizzato, completamento per `taskCode`; aperti non più dovuti rimossi; completati non più dovuti mantenuti). Se `tasks` è passato, percorso esplicito.
- Per visita oculistica/dentistica usati i testi lunghi di `baseTasks` della POC (la POC ha due varianti): da confermare con il committente.

## Passo 4 – UI (fatto)

- `src/renderer/src/`: `App.tsx` (setup + navigazione interna list/new/sheet/edit/assessment), `PersonForm.tsx` (crea/modifica), `PersonSheet.tsx` (anagrafica, informativa privacy given/revoked, elenco valutazioni), `AssessmentForm.tsx` (tutti i blocchi + pannello raccomandazioni live), `labels.ts` (testi IT dalla POC, intervalli plausibili), `common.ts`.
- Il form usa `evaluate` + `reconcileTasks` nel renderer e invia al salvataggio i task espliciti (con override testo e completamento); gli screening non pertinenti per età/sesso sono nascosti e non salvati.
- Test UI: `app.test.tsx` usa JSDOM manuale (`test-dom.ts`, ambiente vitest `node` perché importa `node:sqlite`) con `window.api` collegata agli handler reali su DB in memoria. Nessun browser/Electron reale è avviabile qui (manca `libnspr4`): la UI non è stata vista a schermo, solo testata nel DOM.
- tsconfig: i test `.tsx` del renderer sono esclusi da `tsconfig.web.json` e inclusi in `tsconfig.node.json`.
- Mancano nella UI: blocco con PIN, ricerca/ordinamenti avanzati, stampa del piano.

## Passo 5 – note (FATTO)

- `src/main/documents/`: `templates.ts` (HTML A4, corpo e-mail, MIME .eml), `service.ts` (`DocumentService`: PDF raccomandazioni, bozza .eml con PDF+volantino, archivio PDF privacy firmato, `readDocument` con verifica sha256), `electron.ts` (porte reali: `printToPDF` su finestra nascosta sandbox, dialoghi, `shell.openPath`). Test: `service.test.ts` con `renderPdf` finto.
- File in `<dataDir>/documents/<sha256>.pdf|.eml` e `documents/privacy/<codice>-<sha>.pdf`. `resources/` (volantino + font Inter) va incluso nel pacchetto (passo 8: `process.resourcesPath/resources`).
- Handler: `createHandlers(store, {service, dialogs})`, `invokeAsync` in `index.ts`. UI: PersonSheet (destinatario, Genera PDF, Bozza e-mail per valutazione, elenco documenti, Archivia PDF firmato, avviso consenso mancante non bloccante).
- Autorizzazione al destinatario (RF-DOC-09) nell'audit `deliveryAuthorization`.
- NON fatto: pulizia all'avvio dei file orfani/.tmp nella cartella documenti; il percorso Electron (PDF, dialoghi) non è mai stato eseguito.

## Passo 6 – note (FATTO)

- `src/main/exchange/crypto.ts`: file = `GPEXPORT` | versione | log2N | r | p | salt | nonce (intestazione usata come AAD) | ciphertext AES-256-GCM | tag. scrypt N=2^17 (~0,7 s). Password errata/file alterato/troncato → stesso messaggio (`ExportDecryptError`).
- `src/main/exchange/archive.ts`: `buildSnapshot` / `createExport(ctx, password)` (ZIP con `data.json` + `documents/<sha>.pdf|eml`, tutto in memoria, nessun temp in chiaro, hash dei documenti verificato prima di esportare) e `readExport(file, password)` = passo 1 dell'import (versione `1.0`, schema zod, percorsi ammessi, limiti dimensione, conteggi, hash, nessun file non dichiarato). Dipendenza: `fflate`.
- `data.json`: righe con i nomi colonna del DB (`person_code`, non `person_public_code`); `assessment_details` raggruppa wg_answer, dysphagia_*, measurement, exam, screening, vaccination, task; `documents[].archive_path` al posto di `storage_path`; `datasets` include tutte le installazioni (anche la locale, con `exported_by`).
- Handler `exportArchive` (password ≥12 + conferma; audit `export.create` solo se salvato, senza toccare `revision`). UI: `ExportView.tsx` raggiungibile da "Esporta archivio" nell'elenco persone.
- Test: `exchange/archive.test.ts` (KDF ridotto 2^14 nei test).

## Passo 7 – note (FATTO)

- `src/main/exchange/import.ts` (`ImportService`): `preview` (regole §11.1 per dataset con confronto `(restore_epoch, revision)`; nuove/aggiornate/invariate/cancellate/assenti; avvisi duplicati §11.2), `apply` (una transazione; documenti scritti prima in `documents/imported/<sha>` – o `documents/<sha>` nel ripristino – indirizzati per hash; `import_batch` con `before_snapshot`/`added_ids`; non tocca `revision`; audit importato con INSERT OR IGNORE), `undoLast` (solo ultimo batch `applied`; i file documento restano), `list`.
- Rifiuto: stesso `public_code` con `dataset_id` diverso da quello locale. Persone di dataset non dichiarati → errore. Colonne sconosciute → errore.
- Ripristino: `applyImport({token, restoreDatasetId})` solo se `person` è vuota; la riga `dataset` locale assume l'id scelto, `restore_epoch = file+1`; gli altri dataset arrivano in sola lettura; outcome `restored` (non annullabile).
- Handler: `previewImport` (dialogo `pickExport` + `readExport` + cache in memoria con token, TTL 15 min), `applyImport`, `discardImport`, `listImports`, `undoLastImport`. UI: `ImportView.tsx` ("Importa archivio" nell'elenco persone).
- Test: `exchange/import.test.ts` (A→B, reimport idempotente, file vecchio, cancellazioni, proprie schede intatte, conflitto di codice, duplicati, undo, ripristino + export accettato, handler).
- NON fatto: pulizia file documento orfani all'avvio; test su macOS/Windows reali; import interrotto simulato solo via transazione SQL.

## Prossimo passo: 8 – Packaging Windows (electron-builder, includere `resources/` e `fflate`, dati in `%LOCALAPPDATA%`), blocco PIN, pulizia orfani all'avvio, verifica "nessuna chiamata di rete", log senza dati personali.

## Aperti / note

- Serve conferma DPO/DPIA prima di usare dati reali.
- Dopo ogni passo: typecheck + vitest + build, aggiornare questo file e la sezione "Stato" del README.
