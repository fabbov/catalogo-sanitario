# Proposta di approvazione — Schede compilate offline su PC portatili

| Campo | Valore |
|---|---|
| Data | 27 novembre 2026 |
| Destinatario | Responsabile tecnico |
| Proponente | Responsabile di progetto |
| Decisione richiesta | Approvare lo stack desktop, la deroga privacy locale e il protocollo di sincronizzazione |
| Allegati | `REQUISITI_FUNZIONALI_E_TECNICI.md` v1.0; `docs/superpowers/specs/2026-11-24-offline-laptop-design.md` |

## 1. Di cosa parla, in breve

L'applicazione servo a registrare le persone e le valutazioni delle "Giornate della prevenzione" e a produrre promemoria (screening, visite, vaccini, disfagia, nutrizione) per il caregiver. Non è una cartella clinica: non raccoglie referti, valori di laboratorio, diagnosi o terapie. Le regole cliniche sono già state approvate e firmate dal medico referente il 19 novembre 2026. Il backend scelto è **Spring Boot 3 / Java 21** con PostgreSQL.

Finora il piano prevedeva un operatore online con la persona davanti, in un browser. È emerso che durante la Giornata la rete può mancare e che ogni operatore lavora sul proprio PC portatile. Chiediamo quindi di passare a un modello **offline-first**.

## 2. Cosa cambia rispetto al piano approvato

| Aspetto | Piano attuale | Proposta |
|---|---|---|
| Postazione di lavoro | Browser, sempre online | App desktop sul PC portatile, offline |
| Dati durante la compilazione | Solo nel server | Copia locale in chiaro su SQLite, cancellata dopo conferma del server |
| Assegnazione delle schede | Non prevista | Ogni scheda è assegnata in modo esclusivo a un operatore |
| Identificativo persona | Codice fiscale | Codice fiscale quando noto; persona provvisoria con `public_code` quando manca |
| Regole cliniche | Solo sul server | Bundle versionato inviato al PC per mostrare le raccomandazioni mentre si compila; il server ricalcola e fa fede |
| Consegna delle schede al PC | Download da API | Download se c'è rete, oppure pacchetto firmato su USB se non c'è |
| PDF e email | Generati dal server | Invariato: si emettono solo dopo il rientro online |

## 3. Alternative valutate e scelta

| Soluzione | Pro | Contro |
|---|---|---|
| PWA con dati nel browser | Un solo programma, nessuna installazione | Dati sanitari in uno storage gestito dal browser, cancellazione non garantita |
| **App desktop con SQLite (Tauri)** | Database locale reale, transazioni, cancellazione verificabile, installazione leggera | Secondo programma da installare e aggiornare su ~50 PC |
| Spring Boot installato su ogni PC | Stesse regole ovunque | JRE/Docker per PC, aggiornamenti pesanti, difficile per volontari |

**Scelta consigliata: app desktop con Tauri + SQLite**, riutilizzando la interfaccia React già prevista. Motivo: con codice fiscale e dati sanitari temporaneamente in chiaro sul PC, un database locale offre garanzie di integrità e di cancellazione che il browser non dà.

## 4. Come funziona nella pratica

L'operatore riceve le proprie schede prima della Giornata (download oppure pacchetto su chiavetta), compila anche senza rete e vede le raccomandazioni generate dalle regole approvate. Quando torna la connessione, invia il lotto: il server verifica i dati, tiene la versione più recente, ricalcola i task, scrive l'audit e risponde con una conferma per singola scheda. Il PC cancella solo le schede confermate; gli errori restano visibili e si correggono. Se una persona arriva senza codice fiscale, viene registrata come provvisoria e il codice viene completato dopo, online.

## 5. Cosa chiedo al responsabile tecnico

1. Approvare **Tauri + SQLite** come client desktop e il riutilizzo della UI React.
2. Approvare la **deroga a RT-04**: dati in chiaro sul PC solo per il tempo necessario, cancellati dopo ack del server, con accesso al file limitato all'utente e divieto di cartelle cloud sincronizzate.
3. Approvare il **pacchetto campagna firmato** come canale di consegna quando non c'è rete.
4. Approvare l'**autenticazione offline**: login online prima della Giornata, token nel keychain del PC, blocco dopo 30 minuti di inattività con sblocco via PIN.
5. Confermare i punti ancora aperti:
   - chi genera i pacchetti e con quali tempi (si assume il coordinatore, con accesso online prima dell'evento);
   - come i PC raggiungono il server per il sync (internet pubblico, VPN o rete della sede);
   - se sono disponibili un certificato di firma per Windows e un account Apple Developer per la notarizzazione del `.dmg` (§6.1).

## 6. Installazione e aggiornamento sui PC

Si assumono PC **Windows 10/11 e macOS 12+**. Il programma è distribuito come installatore "per utente", senza bisogno di diritti di amministratore.

### 6.1 Preparazione a cura del coordinatore

1. Preparare una chiavetta (o una cartella condivisa) con: installatore Windows `.msi`, installatore macOS `.dmg` universale (Intel e Apple Silicon), pacchetti campagna firmati e un foglio operatore → PC → versione.
2. Pubblicare gli hash SHA-256 degli installatori: l'operatore verifica l'hash prima di avviarli. Se disponibili, firmare il `.msi` con un certificato code-signing e notarizzare il `.dmg` con un account Apple Developer, così Windows SmartScreen e macOS Gatekeeper non bloccano l'avvio.
3. Non serve la rete per installare e compilare: serve al login iniziale e al sync, oppure si importa il pacchetto dalla chiavetta.

### 6.2 Installazione su Windows

1. Copiare il `.msi` sul PC, verificarne l'hash ed eseguirlo.
2. Scegliere **"Installa per questo utente"**, non "per tutti gli utenti": così non serve l'amministratore.
3. Il runtime WebView2 è di norma già presente su Windows 10/11; se manca, l'installatore lo aggiunge tramite bootstrapper.
4. Primo avvio: impostare il PIN, accedere online oppure importare il pacchetto campagna, verificare che il numero di schede assegnate sia corretto.

### 6.3 Installazione su macOS

1. Copiare il `.dmg` sul Mac, verificarne l'hash, aprirlo e trascinare l'app in `Applicazioni` (o in `~/Applicazioni` per un'installazione solo utente).
2. Se l'app non è notarizzata, macOS la blocca: usarla con "Apri comunque" dal menu contestuale o autorizzarla da Impostazioni → Privacy e sicurezza.
3. Al primo avvio concedere l'accesso al portachiavi per salvare il token, impostare il PIN e importare il pacchetto.
4. Non serve installare alcun WebView: macOS usa WKWebView già presente nel sistema.

### 6.4 Dove finiscono i dati

Il database SQLite non sta nella cartella dell'applicazione, ma nella directory dati dell'utente:

- Windows: `%APPDATA%\GiornatePrevenzione\`
- macOS: `~/Library/Application Support/GiornatePrevenzione/`

Così aggiornare o reinstallare l'app non cancella le schede. Va verificato che queste cartelle non siano sincronizzate da OneDrive, iCloud Drive, Dropbox o equivalenti.

### 6.5 Aggiornamenti e controllo

- Il numero di versione è visibile nelle impostazioni dell'app. Il coordinatore distribuisce un nuovo installatore a ogni release; installare sopra la versione precedente conserva il database.
- Se una release va ritirata, si reinstalla la versione precedente: i dati restano intatti.
- Tenere un foglio di controllo con operatore, sistema operativo, versione dell'app, versione del pacchetto campagna e data dell'ultimo sync riuscito.
- La disinstallazione rimuove l'app ma lascia il database: la cancellazione definitiva avviene solo con la procedura concordata e dopo che le schede sono state confermate dal server.

## 7. Impatto su tempi e risorse

- Aggiunge un secondo programma da costruire, installare e aggiornare su circa 50 PC, Windows e macOS.
- Aggiunge un protocollo di sincronizzazione con audit, idempotenza e gestione errori.
- Stima: **+2/3 settimane** rispetto al MVP, da ricalibrare dopo le risposte del punto 5 e la disponibilità dei certificati di firma.
- Restano invariati regole cliniche, backend Spring Boot, PostgreSQL, generazione PDF/email lato server, ruoli e audit.

## 8. Rischi e mitigazioni

| Rischio | Mitigazione |
|---|---|
| PC smarrito o guasto prima dell'invio | Dati persi: rischio accettato; in opzione un comando "Esporta copia di sicurezza" su chiavetta |
| Dati sanitari in chiaro sul portatile | File con permessi utente, cancellazione dopo ack, divieto di cartelle cloud; da sottoporre anche al DPO |
| Orologi dei PC non allineati | Confronto delle versioni basato sul timestamp assegnato dal server |
| Regole aggiornate dopo la consegna del pacchetto | L'anteprima sul PC viene segnalata come non autorevole fino al sync |
| Persona senza codice fiscale | Registrazione provvisoria con `public_code` e completamento del CF online |

## 9. Firma

| Ruolo | Nome | Data | Firma |
|---|---|---|---|
| Responsabile tecnico | | | |
| Responsabile di progetto | | | |
| DPO / privacy (se richiesto) | | | |
