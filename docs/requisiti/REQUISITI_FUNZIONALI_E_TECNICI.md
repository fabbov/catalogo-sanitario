# Requisiti funzionali e tecnici — “Giornate della Prevenzione”

| Campo | Valore |
|---|---|
| Versione | 1.0 — approvata dal medico referente |
| Data | 16 novembre 2026 |
| Aggiornamento | 19 novembre 2026 — approvazione clinica e scelta dello stack back-end |
| Stato | **APPROVATO per le regole cliniche** (medico referente); restano aperte le decisioni organizzative di §8 |
| Fonte funzionale | Prototipo demo: <https://giornate-prevenzione-demo.frostyhorn16.chatgpt.site/> |
| Destinatari | Medico che esegue le Giornate della prevenzione, coordinatore, team di sviluppo |
| Scopo | Descrivere cosa deve fare il software e con quali requisiti tecnici, ai fini dell’implementazione |

> **Avvertenza clinica.** Questo documento non è un protocollo sanitario. Soglie, intervalli, criteri di eleggibilità e testi delle raccomandazioni, ricavati dal prototipo demo, sono stati **approvati dal medico referente in data 19 novembre 2026** (§4 e §12). L’approvazione clinica non sostituisce le verifiche organizzative, privacy e infrastrutturali ancora aperte in §8. Il software non formula diagnosi: produce promemoria e raccomandazioni operative da verificare con MMG/ASL.

## Sintesi per il medico referente

- Il software serve a **registrare le persone e le valutazioni** delle Giornate della prevenzione e a **generare promemoria** (screening, visite, vaccini, disfagia, nutrizione) da consegnare al caregiver.
- **Non** è una cartella clinica: non raccoglie referti, valori di laboratorio, diagnosi o terapie.
- Le regole del demo (**§3.13.1**) e la checklist (**§4**) sono state **approvate dal medico referente**: non sono più in attesa di conferma clinica.
- Le decisioni ancora aperte, di competenza del **committente / DPO / IT**, sono le domande **9, 10, 11, 12, 16, 17, 18, 19, 22, 23, 25, 26 e 27** di **§8** (privacy e retention, integrazioni, dimensione della campagna, offline, invio email, stampa, lingua, go-live, visibilità dei dati, identity provider e hosting, dati pregressi, modalità di svolgimento della Giornata, gestione post-go-live).
- Lo stack back-end adottato è **Java 21 + Spring Boot 3** (§6.1–§6.2): la precedente ipotesi Django/DRF è stata scartata.
- Il resto del documento (§5–§7) è tecnico ed è destinato al team di sviluppo.

## Indice

- [0. Come leggere il documento](#0-come-leggere-il-documento)
- [1. Contesto e obiettivi](#1-contesto-e-obiettivi)
- [2. Ambito funzionale (mappa)](#2-ambito-funzionale-mappa)
- [3. Requisiti funzionali](#3-requisiti-funzionali)
- [4. Regole cliniche approvate](#4-regole-cliniche-approvate-checklist-per-il-medico)
- [5. Modello dati](#5-modello-dati-alto-livello)
- [6. Requisiti tecnici e architettura](#6-requisiti-tecnici-e-architettura)
- [7. Criteri di accettazione (UAT)](#7-criteri-di-accettazione-uat)
- [8. Decisioni approvate e domande aperte](#8-decisioni-approvate-e-domande-ancora-aperte)
- [9. Assunzioni e vincoli](#9-assunzioni-e-vincoli)
- [10. Piano di implementazione](#10-piano-di-implementazione-proposto)
- [11. Tracciabilità demo → requisiti](#11-tracciabilità-demo--requisiti)
- [12. Firme di approvazione](#12-firme-di-approvazione)

---

## 0. Come leggere il documento

### 0.1 Priorità

| Codice | Significato |
|---|---|
| **M** | Must — indispensabile per il rilascio |
| **S** | Should — importante, può slittare di una release |
| **C** | Could — desiderabile, opzionale |

### 0.2 Stato delle regole cliniche

| Stato | Significato |
|---|---|
| ✅ | Comportamento del demo da replicare così com’è, confermato dal medico referente |
| ✅ APPROVATO | Regola precedentemente “da confermare”, ora confermata e firmata (19/11/2026) |
| ➕ PROPOSTA | Aggiunta rispetto al demo, da valutare |

### 0.3 Glossario

| Termine | Significato |
|---|---|
| **Persona** | Cittadino/a che partecipa alla Giornata della prevenzione |
| **Valutazione** | Insieme di dati raccolti in una data (WG, disfagia, misure, esami, screening, vaccini, note) |
| **Task / attività** | Promemoria generato da una regola (es. “prenotare mammografia”) |
| **Raccomandazione** | Testo proposto al caregiver/operatore per un task, modificabile |
| **WG-6** | Washington Group Short Set, 6 domande su funzionamento e disabilità |
| **Dysphagia Diamond** | Questionario di screening della disfagia (7 domande) |
| **MMG** | Medico di Medicina Generale |
| **ADS** | Amministratore di Sostegno |
| **ASL** | Azienda Sanitaria Locale |

---

## 1. Contesto e obiettivi

### 1.1 Contesto

Il prototipo demo è una **applicazione verticale per le Giornate della prevenzione**: raccoglie l’anagrafica delle persone, una valutazione annuale con screening e promemoria, e produce raccomandazioni stampabili/inviabili al caregiver. Il demo è un **singolo file HTML statico** con dati in `localStorage`: non ha backend, login, ruoli, audit né condivisione tra operatori. Non è utilizzabile in produzione.

### 1.2 Obiettivi del prodotto

1. Registrare le persone e le valutazioni in modo **condiviso, sicuro e tracciabile**.
2. Guidare l’operatore nella raccolta dei dati con **form chiari e completabili anche da volontari**.
3. Generare **raccomandazioni coerenti e verificabili** dalle regole approvate dal medico.
4. Consentire il **follow-up** delle attività (pianificate/completate).
5. Produrre **documenti** (PDF, email, stampa) per la persona/caregiver.
6. Dare al coordinatore **indicatori aggregati** per quartiere e periodo.
7. Restare **semplice**: è uno strumento di campagna, non una cartella clinica completa.

### 1.3 Non-obiettivi (espliciti)

- ❌ Sostituire una cartella clinica elettronica (EMR) o il fascicolo sanitario.
- ❌ Registrare referti, valori di laboratorio, diagnosi, prescrizioni o terapie.
- ❌ Gestire appuntamenti, liste d’attesa, pagamenti, magazzino, fatturazione.
- ❌ Telemedicina o refertazione a distanza.
- ❌ Integrazione con FSE/ASL nella prima release (vedi §6.9 per l’evoluzione).

### 1.4 Attori e ruoli

| Ruolo | Descrizione | Permessi principali |
|---|---|---|
| **Operatore** | Volontario/operatore della Giornata | Creare/modificare persone e valutazioni, generare PDF/email, segnare attività completate |
| **Coordinatore** | Responsabile della campagna | Tutto ciò che fa l’operatore + cruscotto, export CSV, operazioni massive, gestione quartieri |
| **Medico referente** | Valida regole e testi clinici | Consultazione, approvazione/versionamento regole, firma delle raccomandazioni; non necessariamente inserimento dati |
| **Amministratore** | Gestione tecnica | Utenti, ruoli, configurazione, audit, backup; **non** può modificare dati clinici senza traccia |

> Nel demo questi ruoli non esistono. Sono un requisito nuovo di produzione (RF-AU-01…06, RT-18…22).

---

## 2. Ambito funzionale (mappa)

```text
Accesso e ruoli
  └─ Elenco persone (ricerca, filtri, ordinamento, selezione multipla)
       ├─ Nuova persona / Import Excel-CSV
       └─ Scheda persona
            ├─ Informazioni generali (anagrafica)
            ├─ Riferimenti (caregiver, email, MMG, ADS/tutore)
            ├─ Panoramica sanitaria (attività aperte, ultime misure, storico)
            ├─ Valutazione (una per data, con storico)
            │    ├─ WG-6
            │    ├─ Dysphagia Diamond
            │    ├─ Misure (PA, peso, altezza, vita, BMI)
            │    ├─ Esami e visite
            │    ├─ Screening oncologici (eleggibilità per età/sesso)
            │    ├─ Vaccinazioni
            │    ├─ Note
            │    └─ Raccomandazioni (generate + modificabili)
            └─ Piano attività / Follow-up (aperte e completate)
Cruscotto (aggregati per quartiere, export CSV)
Documenti (PDF, email .eml con PDF+volantino, stampe massive)
```

---

## 3. Requisiti funzionali

> Formato: **ID — priorità — requisito**. “Il sistema deve…”.
> Le note “Demo” indicano il comportamento attuale del prototipo.

### 3.1 Accesso, utenti e ruoli

| ID | Pri | Requisito |
|---|---|---|
| RF-AU-01 | M | Il sistema deve richiedere autenticazione per ogni accesso; nessuna area con dati personali è pubblica. |
| RF-AU-02 | M | Il sistema deve gestire i ruoli Operatore, Coordinatore, Amministratore (§1.4) e applicare i permessi lato server. |
| RF-AU-03 | M | Il sistema deve permettere all’Amministratore di creare/disabilitare utenti e assegnare ruoli, con registrazione dell’operazione. |
| RF-AU-04 | S | Il sistema dovrebbe supportare l’accesso tramite identity provider aziendale (OIDC/SAML) e, in alternativa, credenziali locali con MFA. |
| RF-AU-05 | M | Il sistema deve disconnettere la sessione dopo un periodo di inattività configurabile (default 30 minuti). |
| RF-AU-06 | M | Il sistema NON permette il recupero password in modo sicuro (token monouso a scadenza) senza rivelare se l’account esiste. Ma permette all'amministartore di gestire anche l'impostazione della password degli utenti |

### 3.2 Anagrafica e gestione persone

| ID | Pri | Requisito |
|---|---|---|
| RF-AN-01 | M | Il sistema deve creare una persona con: **Nome** (obbligatorio), **Cognome** (obbligatorio), **Data di nascita** *oppure* **Età dichiarata** (intero 0–120), **Quartiere**, **Sesso ai fini dei percorsi**, **Persona di riferimento**, **Relazione**, **E-mail persona di riferimento**, **MMG**, **ADS/tutore**, **Nome e cognome ADS/tutore**. |
| RF-AN-02 | M | Il sistema deve accettare **data di nascita oppure età**, non entrambe; se entrambe compilate, deve chiedere quale prevale (default: data di nascita). La data di nascita è preferita. |
| RF-AN-03 | M | Il sistema deve calcolare l’**età alla data della valutazione**; se manca la data di nascita, usare l’età dichiarata. L’età dichiarata è quella al momento dell’inserimento e **non** viene incrementata automaticamente: il sistema deve indicare in scheda che si tratta di un’età dichiarata e non calcolata. |
| RF-AN-04 | M | Il sistema deve validare l’età come intero tra 0 e 120 e rifiutare valori non validi con messaggio chiaro. |
| RF-AN-05 | M | Il sistema deve proporre il **Quartiere** da un elenco configurabile; il demo usa: Primavalle, Testaccio, Garbatella, Laurentino, Tor Bella Monaca, Quarticciolo, Ostia, Prima Porta, Serpentara, Trastevere, Trullo, Tuscolano, Vigne Nuove, Ardeatino, Balduina, Casal Bertone, Casal Bruciato, Centro storico, Centocelle, Colli Aniene, Corviale, EUR, Giardinetti, Magliana, Marconi, Monte Mario, Monteverde, Montesacro, Monti Tiburtini, Ostiense, Pietralata, Pigneto, Ponte Mammolo, Ponte Milvio, Portuense, Rebibbia, San Basilio, San Paolo, Torre Angela, Torre Maura, Torrevecchia, Tor Marancia, Trionfale, **Altro / non indicato**. |
| RF-AN-06 | M | Il sistema deve accettare per il sesso: **Femminile, Maschile, Altro / non specificato, Non indicato**. Il valore è usato solo per l’eleggibilità ai percorsi (§3.10) e non per altri scopi. |
| RF-AN-07 | M | Il sistema deve accettare per ADS/tutore: **Non indicato, Amministratore di sostegno, Tutore, No**, con nome e cognome facoltativo. |
| RF-AN-08 | M | Il sistema deve validare l’e-mail della persona di riferimento, se presente. |
| RF-AN-09 | M | Il sistema usa come ID il codice fiscale, mostrato in scheda e nei documenti. |
| RF-AN-10 | M | Il sistema deve impedire duplicati evidenti: stessa coppia Nome+Cognome con stessa data di nascita (o stessa età se la data manca); in caso di sospetto duplicato deve chiedere conferma, non bloccare silenziosamente. |
| RF-AN-11 | S | Il sistema dovrebbe permettere di modificare l’anagrafica in ogni momento, conservando la traccia delle modifiche (chi, quando, prima/dopo). |
| RF-AN-12 | M | Il sistema deve permettere l’eliminazione di una persona solo con conferma esplicita; l’eliminazione deve essere **logica** (soft delete) e tracciata, salvo diversa indicazione legale. |
| RF-AN-13 | C | Il sistema potrebbe permettere di annotare il consenso al trattamento e la consegna dell’informativa, con data e modalità. |

### 3.3 Elenco persone, ricerca e filtri

| ID | Pri | Requisito |
|---|---|---|
| RF-EL-01 | M | Il sistema deve mostrare l’elenco delle persone con: Nome, Cognome, Età, Quartiere, Data ultima valutazione, azioni (Apri scheda, Elimina). |
| RF-EL-02 | M | Il sistema deve permettere la ricerca per nome o cognome (case-insensitive, senza accenti) e per ID persona. |
| RF-EL-03 | M | Il sistema deve filtrare per Quartiere, Età minima, Età massima, Ultima valutazione dal/al. |
| RF-EL-04 | M | Il sistema deve permettere l’ordinamento per Nome, Cognome, Età, Quartiere, Ultima valutazione (ascendente/discendente). |
| RF-EL-05 | M | Il sistema deve mostrare “X visualizzate su Y” e un pulsante “Azzera filtri”. |
| RF-EL-06 | M | Il sistema deve permettere la selezione multipla (anche fuori filtro) e le operazioni massive: elimina selezionate, scarica ultime schede, prepara email individuali. |
| RF-EL-07 | S | Il sistema dovrebbe mantenere filtri e ordinamento durante la navigazione tra le schede e al ritorno all’elenco. |
| RF-EL-08 | S | Il sistema dovrebbe permettere l’esportazione dell’elenco filtrato in CSV (oltre all’export completo del cruscotto). |

### 3.4 Scheda persona e riferimenti

| ID | Pri | Requisito |
|---|---|---|
| RF-SP-01 | M | La scheda persona deve mostrare: ID, nome completo, età, quartiere, sesso ai fini dei percorsi, persona di riferimento e relazione. |
| RF-SP-02 | M | La scheda deve contenere le sezioni: **Informazioni generali**, **Riferimenti**, **Panoramica sanitaria**, **Valutazioni** (storico), **Piano attività**. |
| RF-SP-03 | M | La modifica dell’anagrafica deve essere possibile solo in modalità “modifica” esplicita (blocco/sblocco), per evitare modifiche accidentali. |
| RF-SP-04 | S | La scheda dovrebbe mostrare un riepilogo delle ultime misure (PA, peso/altezza, vita) con la data della valutazione. |
| RF-SP-05 | S | La scheda dovrebbe mostrare le prime 5 attività aperte con link a “Vedi tutte”. |

### 3.5 Valutazioni

| ID | Pri | Requisito |
|---|---|---|
| RF-VA-01 | M | Il sistema deve permettere **più valutazioni per persona**, ciascuna con una data, e conservarne lo storico. |
| RF-VA-02 | M | Il sistema deve permettere di creare una nuova valutazione, modificarne la data, modificarla e eliminarla con conferma. |
| RF-VA-03 | M | Ogni valutazione deve salvare in modo atomico tutti i blocchi: WG-6, disfagia, misure, esami/visite, screening, vaccinazioni, note, raccomandazioni personalizzate, attività completate. |
| RF-VA-04 | M | Il sistema deve calcolare e mostrare l’**età alla data della valutazione**. |
| RF-VA-05 | M | Il sistema deve mostrare chiaramente quale valutazione è aperta e permettere di passare a una valutazione precedente. |
| RF-VA-06 | S | Il sistema dovrebbe impedire due valutazioni con la stessa data per la stessa persona, chiedendo se sovrascrivere o crearne una nuova. |
| RF-VA-07 | M | Il salvataggio deve essere confermato all’utente e deve essere possibile annullare le modifiche non salvate. |
| RF-VA-08 | S | Il sistema dovrebbe salvare automaticamente una bozza durante la compilazione, per evitare perdita di dati. |
| RF-VA-09 | S | Se richiesto (§8 domanda 20), la valutazione deve avere lo stato **“da validare / validata”** con il sanitario che ha validato e la data; i documenti possono essere emessi solo dopo la validazione. ➕ PROPOSTA |

### 3.6 Washington Group Short Set (WG-6)

| ID | Pri | Requisito |
|---|---|---|
| RF-WG-01 | M | Il sistema deve raccogliere le 6 voci WG: **Vista** (anche con occhiali), **Udito** (anche con apparecchio), **Cammino o scale**, **Ricordare o concentrarsi**, **Cura di sé** (lavarsi o vestirsi), **Comunicare o essere compresi**. |
| RF-WG-02 | M | Le risposte ammesse devono essere: **Non rilevato, Nessuna difficoltà, Qualche difficoltà, Molta difficoltà, Impossibile**. |
| RF-WG-03 | M | Il sistema deve mostrare la formulazione e le categorie originali dello strumento, senza riscriverle. *(Demo: “Per mantenere la comparabilità dello strumento, usare la formulazione e le categorie originali.”)* |
| RF-WG-04 | M | Il WG-6 deve essere registrato **per ogni valutazione**, non una sola volta per persona, per seguirne l’evoluzione. |
| RF-WG-05 | S | Il sistema dovrebbe mostrare un riepilogo “WG: [cammino/scale]” nella panoramica persona. |


### 3.7 Screening della disfagia — Dysphagia Diamond

| ID | Pri | Requisito |
|---|---|---|
| RF-DD-01 | M | Il sistema deve raccogliere le 7 domande del Dysphagia Diamond (elenco in §3.7.1), ciascuna con risposta **Non noto / Sì / No**. |
| RF-DD-02 | M | Il sistema deve mostrare un esito immediato: **“Si raccomanda una valutazione della deglutizione”** se almeno una risposta è Sì; **“Informazioni da completare”** se almeno una è Non noto e nessuna è Sì; **“Nessun segnale riferito dal questionario”** altrimenti. ✅ APPROVATO |
| RF-DD-03 | M | Il sistema deve registrare se è mai stata effettuata una valutazione della deglutizione (Sì/No/Non noto) e la data dell’ultima valutazione. |
| RF-DD-04 | M | Se l’esito è positivo, il sistema deve generare il task “Valutazione della deglutizione” con owner “Caregiver + MMG” e testo “Contattare il MMG per programmare una valutazione foniatrica o logopedica”. ✅ APPROVATO |
| RF-DD-05 | S | Il sistema dovrebbe distinguere visivamente esito positivo, incompleto e negativo. |

#### 3.7.1 Domande del Dysphagia Diamond

1. Ha difficoltà a deglutire cibi o bevande?
2. Ha avuto episodi di soffocamento negli ultimi 12 mesi?
3. Tossisce regolarmente durante o dopo aver mangiato o bevuto?
4. Ha infezioni respiratorie ricorrenti (più di 2 negli ultimi 6 mesi)?
5. Le difficoltà nel mangiare o bere compromettono la sua qualità di vita?
6. Ha perso peso involontariamente oppure è sottopeso?
7. Ha difficoltà ad assumere una quantità sufficiente di liquidi?

### 3.8 Misure registrate

| ID | Pri | Requisito |
|---|---|---|
| RF-MI-01 | M | Il sistema deve raccogliere: **Pressione sistolica** (mmHg), **Pressione diastolica** (mmHg), **Peso** (kg), **Altezza** (cm), **Circonferenza addominale** (cm). |
| RF-MI-02 | M | Il sistema deve calcolare il **BMI** = peso / (altezza in metri)² e mostrarlo con un decimale. |
| RF-MI-03 | M | Il sistema deve evidenziare: PA **alta** se sistolica ≥140 o diastolica ≥90; PA **elevata** se sistolica 120–139 o diastolica 70–89; BMI **≥25** sopra soglia, **≥30** da approfondire; vita sopra soglia se ≥94 cm (uomini) o ≥80 cm (donne), **molto elevata** se ≥102 cm (uomini) o ≥88 cm (donne). ✅ APPROVATO |
| RF-MI-04 | M | Le soglie di BMI e circonferenza si applicano solo agli **adulti (≥18 anni)**; per i minori il sistema non deve generare flag automatici. |
| RF-MI-05 | M | Il sistema deve mostrare le soglie di riferimento accanto ai campi, specificando che sono descrittive e non diagnostiche. |
| RF-MI-06 | M | Il sistema deve preservare i valori inseriti anche se incompleti e segnalare i campi mancanti, senza bloccare il salvataggio. |
| RF-MI-07 | S | Il sistema dovrebbe validare intervalli plausibili (es. sistolica 50–300, diastolica 20–200, peso 1–400 kg, altezza 30–250 cm, vita 20–250 cm) e chiedere conferma per valori fuori intervallo. ✅ APPROVATO |

### 3.9 Esami e visite

| ID | Pri | Requisito |
|---|---|---|
| RF-EV-01 | M | Il sistema deve registrare per **Colesterolo/lipidi**, **Glicemia**, **Visita cardiologica**, **Visita oculistica**, **Visita dentistica**: stato **Fatto / Non fatto / Non verificato** e, dove previsto, la data. |
| RF-EV-02 | M | Per colesterolo e glicemia il sistema **non deve raccogliere il valore** dell’esame, solo stato e data. *(Demo: “Non raccogliere il valore dell’esame.”)* |
| RF-EV-03 | M | Il sistema deve mostrare le note del demo: la visita cardiologica non è automatica per età o pressione isolata; la visita oculistica va verificata se non effettuata negli ultimi 5 anni; la visita dentistica nell’ultimo anno, salvo diversa indicazione del dentista. ✅ APPROVATO |
| RF-EV-04 | S | Il sistema dovrebbe permettere di annotare un esame “Non applicabile” solo se previsto dal protocollo; nel demo gli esami non hanno “Non applicabile”. |

### 3.10 Screening oncologici

| ID | Pri | Requisito |
|---|---|---|
| RF-SC-01 | M | Il sistema deve mostrare i tre screening: **Tumore della mammella** (mammografia), **Tumore della cervice uterina** (Pap test/HPV test), **Tumore del colon-retto** (sangue occulto). |
| RF-SC-02 | M | Il sistema deve mostrare solo gli screening pertinenti a età e sesso: mammella **donne 50–74**; cervice **donne 25–64**; colon-retto **tutti 50–74**. ✅ APPROVATO (programmi regionali) |
| RF-SC-03 | M | Per ogni screening il sistema deve registrare stato **Fatto / Non fatto / Non verificato / Non applicabile** e la data. |
| RF-SC-04 | M | Se lo screening è “Non applicabile”, il sistema non deve generare alcun task. |
| RF-SC-05 | M | Se lo screening è “Non fatto”, “Non verificato” o “Fatto senza data”, il sistema deve generare il task: *“Contattare la ASL nei prossimi 12 mesi per verificare modalità e sede e programmare lo screening.”* ✅ APPROVATO |
| RF-SC-06 | M | Se lo screening è “Fatto” con data, il sistema deve generare il task quando è trascorso l’intervallo: mammella **2 anni**, colon-retto **2 anni**, cervice **5 anni** (3 anni se età <30). ✅ APPROVATO |
| RF-SC-07 | M | Il sistema deve mostrare la nota: “Regole esemplificative del programma regionale. L’applicabilità può dipendere da informazioni individuali e va verificata.” |
| RF-SC-08 | S | Il sistema dovrebbe salvare la versione delle regole usata per la valutazione, per rendere riproducibile il calcolo. |

### 3.11 Vaccinazioni

| ID | Pri | Requisito |
|---|---|---|
| RF-VC-01 | M | Il sistema deve registrare per **Antinfluenzale**, **COVID-19**, **Pneumococco**: stato **Effettuata / Non effettuata / Non verificata / Non applicabile** e data. |
| RF-VC-02 | M | **Antinfluenzale**: il task è dovuto se lo stato non è “Effettuata”, se manca la data, o se la data è precedente all’inizio della stagione influenzale corrente (1 settembre; se la valutazione è da settembre in poi vale l’anno corrente, altrimenti l’anno precedente). Testo: *“Effettuare la vaccinazione antinfluenzale nella prossima campagna vaccinale.”* ✅ APPROVATO |
| RF-VC-03 | M | **COVID-19**: il task è dovuto se lo stato non è “Effettuata” o se l’ultima dose è da ≥12 mesi rispetto alla data della valutazione. Testo: *“Valutare con il MMG o il servizio vaccinale la dose COVID-19 ed effettuarla nei prossimi 12 mesi secondo le raccomandazioni.”* ✅ APPROVATO |
| RF-VC-04 | M | **Pneumococco**: il task è dovuto se lo stato non è “Effettuata”; testo: *“Valutare con il MMG o il servizio vaccinale la vaccinazione antipneumococcica e completare la schedula indicata nei prossimi 12 mesi.”* ✅ APPROVATO |
| RF-VC-05 | M | Se lo stato è “Non applicabile”, il sistema non deve generare il task. |
| RF-VC-06 | S | Il sistema dovrebbe mostrare un indicatore complessivo “N da verificare / Verificate”. |

### 3.12 Note della valutazione

| ID | Pri | Requisito |
|---|---|---|
| RF-NT-01 | M | Il sistema deve permettere di inserire note libere per ogni valutazione (testo, max da definire; il demo non impone un limite). |
| RF-NT-02 | S | Il sistema dovrebbe preservare le note nello storico e nei documenti solo se esplicitamente scelto (le note possono contenere dati sensibili). |

### 3.13 Motore delle raccomandazioni

| ID | Pri | Requisito |
|---|---|---|
| RF-RC-01 | M | Il sistema deve generare automaticamente i task dalle regole approvate, senza intervento manuale, a partire dai dati della valutazione. |
| RF-RC-02 | M | Ogni task deve avere: **categoria**, **titolo**, **problema rilevato**, **raccomandazione proposta**, **owner** (Caregiver / Caregiver + MMG / altro). |
| RF-RC-03 | M | Le categorie e l’ordine di visualizzazione devono essere: **Screening oncologici → Vaccinazioni → Visite ed esami → Disfagia → Misure e alimentazione**. |
| RF-RC-04 | M | Il sistema deve permettere all’operatore di **modificare il testo della raccomandazione** (override) per singolo task, salvando la modifica e usandola in PDF/email/stampe. |
| RF-RC-05 | M | Il sistema deve permettere di **segnare un task come completato**; il task resta nello storico come “Completata” e non compare tra le attività aperte. |
| RF-RC-06 | M | Il sistema deve mostrare “Nessuna attività aperta” quando tutte le verifiche sono completate o non pertinenti. |
| RF-RC-07 | M | Le regole devono essere **configurabili e versionate** (soglie, intervalli, testi, eleggibilità) senza modificare il codice, con approvazione del medico referente. |
| RF-RC-08 | M | Ogni valutazione deve salvare la **versione delle regole** applicata, così da poter ricostruire le raccomandazioni nel tempo. |
| RF-RC-09 | S | Il sistema dovrebbe mostrare, per ogni task, la motivazione (“problema rilevato”) separata dalla raccomandazione. |
| RF-RC-10 | C | Il sistema potrebbe offrire una vista “anteprima raccomandazioni” prima del salvataggio. |
| RF-RC-11 | M | Quando una valutazione viene modificata e i task sono ricalcolati, il sistema deve conservare i **testi personalizzati** e lo **stato di completamento** dei task il cui codice non è cambiato, e deve mostrare esplicitamente quali task sono nuovi e quali non sono più dovuti. ➕ PROPOSTA |

#### 3.13.1 Tabella delle regole del demo (validate e approvate)

| ID | Quando | Allora | Parametri | Stato |
|---|---|---|---|---|
| RC-01 | Screening mammella eleggibile, stato ≠ Fatto/NA, oppure Fatto senza data | Task “Screening mammella”, owner Caregiver | Intervallo 2 anni; donne 50–74 | ✅ APPROVATO |
| RC-02 | Screening cervice eleggibile, stato ≠ Fatto/NA, oppure Fatto senza data | Task “Screening cervice uterina” | Intervallo 5 anni (3 se <30); donne 25–64 | ✅ APPROVATO |
| RC-03 | Screening colon-retto eleggibile, stato ≠ Fatto/NA, oppure Fatto senza data | Task “Screening colon-retto” | Intervallo 2 anni; tutti 50–74 | ✅ APPROVATO |
| RC-04 | Visita oculistica Non fatta/Non verificata, oppure Fatta senza data | Task “Visita oculistica” | Se Fatta con data: task se ≥5 anni | ✅ APPROVATO |
| RC-05 | Visita dentistica Non fatta/Non verificata, oppure senza data | Task “Visita dentistica” | Se Fatta con data: task se ≥1 anno | ✅ APPROVATO |
| RC-06 | Sistolica ≥140 o diastolica ≥90 | Task “Controllo della pressione”; owner Caregiver + MMG | Ricontrollo e confronto con MMG; una misura non è diagnosi | ✅ APPROVATO |
| RC-07 | BMI ≥25 (adulto) e/o vita ≥94 cm (M) / ≥80 cm (F) e/o PA alta | Task “Valutazione nutrizionale” | BMI ≥30 da approfondire; vita molto elevata ≥102/88 | ✅ APPROVATO |
| RC-08 | Colesterolo/lipidi o glicemia Non fatto/Non verificato o senza data | Task “Controlli di glicemia e lipidi”; owner Caregiver + MMG | Non registrare i valori | ✅ APPROVATO |
| RC-09 | Almeno una risposta Sì al Dysphagia Diamond | Task “Valutazione della deglutizione”; owner Caregiver + MMG | Foniaria/logopedia | ✅ APPROVATO |
| RC-10 | Antinfluenzale non effettuata, senza data, o data < 1 settembre della stagione | Task “Vaccinazione antinfluenzale” | Stagione da settembre | ✅ APPROVATO |
| RC-11 | COVID-19 non effettuata o ultima dose ≥12 mesi | Task “Vaccinazione COVID-19” | 12 mesi | ✅ APPROVATO |
| RC-12 | Pneumococco non effettuato | Task “Vaccinazione Pneumococco” | Verificare indicazione anche <65 anni | ✅ APPROVATO |

### 3.14 Piano attività e follow-up

| ID | Pri | Requisito |
|---|---|---|
| RF-AT-01 | M | Il sistema deve mostrare il piano attività dell’anno della valutazione, con attività aperte e completate. |
| RF-AT-02 | M | Il sistema deve mostrare i contatori “aperte” e “completate”. |
| RF-AT-03 | M | Il sistema deve permettere di segnare un’attività come completata e di conservarla nello storico. |
| RF-AT-04 | S | Il sistema dovrebbe permettere di riaprire un’attività completata per errore, con traccia. |
| RF-AT-05 | S | Il sistema dovrebbe permettere di filtrare le attività per categoria e owner. |
| RF-AT-06 | C | Il sistema potrebbe generare un promemoria datato (es. “ricontattare tra 12 mesi”) senza invio automatico. |
| RF-AT-07 | M | Il piano attività deve mostrare le attività aperte della valutazione più recente e le attività completate; le attività di valutazioni precedenti non più dovute non devono essere duplicate. ➕ PROPOSTA |

### 3.15 Cruscotto e indicatori

| ID | Pri | Requisito |
|---|---|---|
| RF-CR-01 | M | Il sistema deve mostrare: **Persone** (nel filtro), **Età media**, **Persone ≥65 anni**, **Valutazioni registrate nell’anno selezionato**. |
| RF-CR-02 | M | Il sistema deve mostrare la tabella per quartiere: Quartiere, Persone, Età media, ≥65 anni, Valutazioni, ordinabile. |
| RF-CR-03 | M | Il sistema deve permettere di filtrare il cruscotto per quartiere. |
| RF-CR-04 | M | Il sistema deve esportare **tutti i dati** in CSV (non solo l’aggregato), con separatore `;`, UTF-8 con BOM, intestazioni leggibili e protezione da formula injection. |
| RF-CR-05 | S | Il sistema dovrebbe permettere di scegliere l’anno di riferimento (il demo usa l’anno corrente). |
| RF-CR-06 | C | Il sistema potrebbe mostrare indicatori di copertura (es. % screening aggiornati) solo se approvati dal medico. |

### 3.16 Import ed export

| ID | Pri | Requisito |
|---|---|---|
| RF-IE-01 | M | Il sistema deve importare persone da **Excel (.xlsx)** e **CSV** con le colonne: Nome, Cognome, Data di nascita (AAAA-MM-GG), Età (anni), Quartiere, Sesso ai fini dei percorsi, Persona di riferimento, Relazione con la persona, E-mail persona di riferimento, MMG, ADS/tutore, Nome e cognome ADS/tutore. |
| RF-IE-02 | M | Il sistema deve fornire un **template Excel scaricabile** con intestazioni e note (data di nascita *oppure* età, non entrambe; età intera 0–120). |
| RF-IE-03 | M | L’import deve validare: nome e cognome obbligatori; data di nascita oppure età; età 0–120; date riconosciute (AAAA-MM-GG, GG/MM/AAAA, seriale Excel); valori di quartiere/sesso/ADS normalizzati o segnalati. |
| RF-IE-04 | M | L’import deve produrre un **report finale**: righe aggiunte, duplicati ignorati, righe senza nome/cognome, righe senza età/data, righe con entrambe, date non riconosciute, età non valide, valori fuori elenco adattati. |
| RF-IE-05 | M | L’import deve essere **transazionale**: nessuna persona parziale; in caso di errore bloccante, non salvare nulla e mostrare il motivo. |
| RF-IE-06 | S | L’import dovrebbe offrire un’**anteprima** (dry-run) con le righe valide/invalide prima della conferma. |
| RF-IE-07 | M | Il sistema deve esportare i dati in CSV come da RF-CR-04. |
| RF-IE-08 | S | Il sistema dovrebbe esportare le raccomandazioni in un formato strutturato (JSON/FHIR) per futura integrazione. |

### 3.17 Documenti: PDF, email, stampe

| ID | Pri | Requisito |
|---|---|---|
| RF-DOC-01 | M | Il sistema deve generare un **PDF “Raccomandazioni per la prevenzione”** con: intestazione “Giornate della prevenzione”, nome persona, data valutazione, raccomandazioni raggruppate per categoria, numerazione pagine. |
| RF-DOC-02 | M | Il sistema deve generare una **bozza email `.eml`** con oggetto “Raccomandazioni della valutazione - [nome]”, corpo con le raccomandazioni, PDF allegato e volantino “Denti e bocca puliti” allegato. |
| RF-DOC-03 | M | L’email deve essere indirizzata all’e-mail della persona di riferimento e il sistema deve rifiutare indirizzi non validi con messaggio esplicito. |
| RF-DOC-04 | M | Il sistema deve permettere la **stampa massiva** delle ultime schede delle persone selezionate, una pagina per persona. |
| RF-DOC-05 | M | Il sistema deve permettere la stampa del volantino/opuscolo di igiene orale “Denti e bocca puliti”. |
| RF-DOC-06 | S | Il sistema dovrebbe permettere l’invio diretto dell’email tramite provider SMTP/transazionale, con traccia dell’invio (data, destinatario, esito). |
| RF-DOC-07 | S | Il sistema dovrebbe salvare una copia del PDF generato (o il suo hash) per riproducibilità e audit. |
| RF-DOC-08 | C | Il sistema potrebbe supportare PDF/A per archiviazione a norma. |
| RF-DOC-09 | S | Il sistema deve registrare l’autorizzazione alla consegna al destinatario (persona, caregiver o ADS/tutore) e, se il DPO lo richiede, bloccare l’emissione di PDF/email in sua assenza. ✅ APPROVATO |

### 3.18 Storico, audit e tracciabilità

| ID | Pri | Requisito |
|---|---|---|
| RF-ST-01 | M | Il sistema deve conservare lo storico di tutte le valutazioni di una persona. |
| RF-ST-02 | M | Il sistema deve registrare un **audit log** append-only per: login/logout, creazione/modifica/eliminazione persona, creazione/modifica/eliminazione valutazione, modifica raccomandazioni, export, invio email, modifica regole, gestione utenti. |
| RF-ST-03 | M | L’audit deve contenere: chi, quando, cosa, entità, ID, valori prima/dopo (o diff), IP/user agent, esito. |
| RF-ST-04 | M | L’audit non deve essere modificabile o cancellabile dagli utenti applicativi. |
| RF-ST-05 | S | Il sistema dovrebbe permettere al Medico/Amministratore di consultare e filtrare l’audit. |
| RF-ST-06 | C | Il sistema potrebbe esportare l’audit per ispezioni. |

### 3.19 Errori, conferme e messaggi

| ID | Pri | Requisito |
|---|---|---|
| RF-ER-01 | M | Ogni azione distruttiva deve richiedere conferma esplicita e indicare cosa verrà eliminato. |
| RF-ER-02 | M | Gli errori di validazione devono essere mostrati vicino al campo, in italiano, con indicazione di come correggere. |
| RF-ER-03 | M | Il sistema non deve perdere i dati inseriti in caso di errore di rete o validazione. |
| RF-ER-04 | S | Il sistema dovrebbe mostrare un messaggio chiaro quando la sessione scade, preservando la bozza. |
| RF-ER-05 | S | Il sistema dovrebbe distinguere errori bloccanti da avvisi (es. “valore fuori intervallo plausibile, confermi?”). |

### 3.20 Configurazione clinica e amministrazione

| ID | Pri | Requisito |
|---|---|---|
| RF-CFG-01 | M | Il Medico referente/Amministratore deve poter configurare: elenco quartieri, soglie, intervalli, eleggibilità, testi delle raccomandazioni, owner. |
| RF-CFG-02 | M | Ogni modifica alle regole deve creare una **nuova versione** con data di decorrenza, autore e approvatore; le valutazioni passate mantengono la versione usata. |
| RF-CFG-03 | M | Il sistema deve permettere di attivare/disattivare singole regole senza eliminare lo storico. |
| RF-CFG-04 | S | Il sistema dovrebbe permettere di esportare/importare la configurazione clinica (JSON) per ambienti diversi. |
| RF-CFG-05 | C | Il sistema potrebbe offrire un “simulatore” per provare una regola su dati fittizi prima dell’attivazione. |

---

## 4. Regole cliniche approvate (checklist per il medico)

> Checklist compilata e **approvata dal medico referente in data 19 novembre 2026**: tutte le voci risultano **Confermato**. Ogni modifica successiva richiede una nuova versione delle regole (RF-CFG-02), con approvazione e firma.
>
> Versione stampabile della stessa checklist: **`SCHEDA_VALIDAZIONE_CLINICA.pdf`** (2 pagine A4, caselle da barrare, spazio per note e firme).

| # | Tema | Regola approvata | Decisione |
|---|---|---|---|
| 1 | Fascia mammella | Donne 50–74, ogni 2 anni | ✅ Confermato |
| 2 | Fascia cervice | Donne 25–64; Pap 25–29, HPV 30–64; 5 anni (3 se <30) | ✅ Confermato |
| 3 | Fascia colon-retto | Tutti 50–74, ogni 2 anni, sangue occulto | ✅ Confermato |
| 4 | Visita oculistica | Task se non fatta/non verificata; richiamo a 5 anni | ✅ Confermato |
| 5 | Visita dentistica | Task se non fatta/non verificata o >1 anno | ✅ Confermato |
| 6 | Pressione alta | Sistolica ≥140 o diastolica ≥90; “elevata” 120–139/70–89 | ✅ Confermato |
| 7 | BMI/vita | BMI ≥25 (adulto), vita ≥94/80; BMI ≥30 e vita ≥102/88 “molto elevato” | ✅ Confermato |
| 8 | Nutrizione | Task se PA alta o BMI ≥25 o vita sopra soglia | ✅ Confermato |
| 9 | Glicemia/lipidi | Task se non fatti/non verificati o senza data; non registrare valori | ✅ Confermato |
| 10 | Disfagia | Qualsiasi Sì → valutazione foniatrica/logopedica | ✅ Confermato |
| 11 | Antinfluenzale | Stagione dal 1 settembre; task se non effettuata o dose precedente | ✅ Confermato |
| 12 | COVID-19 | Task se non effettuata o ultima dose ≥12 mesi | ✅ Confermato |
| 13 | Pneumococco | Task se non effettuato; verificare indicazione anche <65 | ✅ Confermato |
| 14 | “Non noto” | Task per screening/esami; per la disfagia avviso di completezza (“informazioni da completare”) | ✅ Confermato |
| 15 | Età/sesso “Altro/Non specificato” | Nessuno screening di genere automatico; valutazione caso per caso | ✅ Confermato |
| 16 | Minori | Esclusi dalla v1; BMI e flag automatici solo adulti (≥18 anni) | ✅ Confermato |
| 17 | Modifica delle raccomandazioni | L’operatore può modificare il testo; le regole sono validate dal medico | ✅ Confermato |
| 18 | Referral | Percorsi MMG / ASL / foniatra-logopedista come da regole RC-01…12 | ✅ Confermato |
| 19 | Programma regionale | Fasce e intervalli approvati come configurazione iniziale; eventuali adeguamenti ASL via nuova versione | ✅ Confermato |
| 20 | Dati raccolti | Nessun referto, valore di laboratorio, diagnosi o terapia nella v1 | ✅ Confermato |

---

## 5. Modello dati (alto livello)

> Il modello è indipendente dalla tecnologia; è “FHIR-ready” per una futura integrazione (§6.9).

### 5.1 Entità

```text
User (utente)
  id, username, email, role, active, created_at, last_login_at

Person
  id, public_code, first_name, last_name, birth_date, declared_age,
  area_id, sex_at_birth_for_pathways, reference_person, relationship,
  reference_email, mmg, legal_rep_type, legal_rep_name,
  created_at, updated_at, deleted_at, created_by, updated_by

Area (quartiere)
  id, name, active, sort_order

Assessment (valutazione)
  id, person_id, assessment_date, status, rule_set_version_id,
  notes, created_at, updated_at, created_by, updated_by, version (optimistic lock)

WgAnswer
  id, assessment_id, item_code (vision|hearing|mobility|cognition|selfcare|communication),
  value (not_assessed|none|some|lot|impossible)

DysphagiaAnswer
  id, assessment_id, item_code (dd1..dd7), value (unknown|yes|no)

DysphagiaHistory
  id, assessment_id, previous_assessment_done (unknown|yes|no), previous_assessment_date

Measurement
  id, assessment_id, sbp, dbp, weight_kg, height_cm, waist_cm, bmi (calcolato)

Exam
  id, assessment_id, exam_code (cholesterol|glucose|cardiology|eye|dental),
  status (done|not_done|unknown), performed_on

Screening
  id, assessment_id, screening_code (breast|cervix|colorectal),
  status (done|not_done|unknown|not_applicable), performed_on,
  eligible (calcolato), eligibility_reason

Vaccination
  id, assessment_id, vaccine_code (flu|covid|pneumococcus),
  status (done|not_done|unknown|not_applicable), administered_on

Task
  id, assessment_id, task_code, category, title, problem_text,
  recommendation_text_default, recommendation_text_override,
  owner, status (open|completed), completed_at, completed_by,
  rule_id, rule_version

RuleSet / Rule
  id, version, effective_from, approved_by, approved_at, status
  rule: code, enabled, params (JSONB), texts (JSONB)

AuditEvent
  id, occurred_at, actor_id, action, entity_type, entity_id,
  before (JSONB), after (JSONB), ip, user_agent, outcome, request_id

Document
  id, assessment_id, type (pdf|eml), filename, hash, generated_at, generated_by
```

### 5.2 Vincoli e regole dati

- `Person`: almeno uno tra `birth_date` e `declared_age`; `declared_age` 0–120.
- `Assessment`: univoco per `(person_id, assessment_date)` salvo conferma esplicita.
- `Screening`: `eligible=false` ⇒ nessun task; `status=not_applicable` ⇒ nessun task.
- `Task`: `status=completed` ⇒ resta nello storico, non in “aperte”.
- `AuditEvent`: append-only; nessun `UPDATE`/`DELETE` applicativo.
- Cancellazioni: soft delete su `Person` e `Assessment`; i dati restano per l’audit secondo la retention approvata.
- Tutti i timestamp in UTC, visualizzati in `Europe/Rome`.
- Le date “di calendario” (nascita, valutazione, vaccini) sono `DATE`, non timestamp.

---

## 6. Requisiti tecnici e architettura

### 6.1 Architettura di riferimento

```text
[Browser: React + TypeScript SPA]
        │  HTTPS / JSON (REST, OpenAPI)
        ▼
[Reverse proxy / TLS]  ──►  [API backend: Spring Boot 3 (Java 21)]
                                   │
                    ┌──────────────┼─────────────────┐
                    ▼              ▼                 ▼
              [PostgreSQL]   [Redis: cache/queue]  [Object storage opzionale]
                                   │
                                   ▼
                        [Worker: PDF, email, import]
                                   │
                                   ▼
                        [SMTP / provider email]
```

**Scelta adottata:** SPA React + API **Spring Boot 3 / Java 21** + PostgreSQL + worker per documenti.

**Motivazione.** Il dominio è CRUD + regole cliniche versionate + report + audit, con requisiti forti su autorizzazione lato server, transazioni, migrazioni e integrazioni future. Spring Boot copre questi aspetti con componenti maturi e coerenti: Spring Security (OIDC, RBAC, CSRF, MFA), Spring Data JPA + Hibernate, Flyway, Spring Batch/Quartz per i job, Spring Validation, OpenAPI generato dal codice, Actuator per health/metriche, e supporto nativo a container e osservabilità OpenTelemetry. La scelta si allinea inoltre al percorso verso OpenMRS/FHIR (§6.9), senza richiedere una riscrittura del frontend.

**Alternativa scartata:** Django/DRF (ipotesi iniziale della bozza 0.1); non è più lo stack di riferimento per questa soluzione.

| ID | Pri | Requisito |
|---|---|---|
| RT-01 | M | L’applicazione deve essere una web app a tre livelli: frontend, API backend, database relazionale. Nessuna logica clinica solo nel browser. |
| RT-02 | M | Tutte le comunicazioni devono usare HTTPS (TLS 1.2+; preferibile 1.3); HSTS abilitato in produzione. |
| RT-03 | M | Il frontend deve funzionare sugli ultimi due rilasci di Chrome, Edge, Firefox e Safari, su desktop e tablet. |
| RT-04 | S | L’applicazione dovrebbe essere una PWA installabile, con caching dei soli asset statici; i dati clinici non devono essere salvati in chiaro nel browser. |
| RT-05 | M | La logica delle regole cliniche deve essere **server-side**, testabile e versionata; il frontend mostra solo il risultato. |

### 6.2 Stack e componenti adottati

| Livello | Scelta adottata | Alternative |
|---|---|---|
| Frontend | React 19 + TypeScript + Vite, React Router, TanStack Query, React Hook Form + Zod, Radix/shadcn, date-fns, i18n IT | Next.js (SSR), Vue 3, SvelteKit |
| Backend | **Java 21 + Spring Boot 3** (Spring Web MVC, Spring Validation, Spring Data JPA/Hibernate, Spring Security, Bean Validation) | — (scelta definitiva) |
| DB | PostgreSQL 16 | MySQL 8 (se vincolo infrastrutturale) |
| Migrazioni | **Flyway** (versionate, reversibili, testate in staging) | Liquibase |
| Code/queue | **Spring Batch + Quartz** (PDF, email, import), Redis per cache/lock/idempotenza | Spring `@Async` + coda dedicata |
| PDF | **OpenHTMLtoPDF** (HTML→PDF da template versionato, font embedded) o Playwright/Chromium | Apache PDFBox (composizione di pagine) |
| XLSX | **Apache POI** (server, template e import/export) | EasyExcel |
| Email | **Jakarta Mail + Spring Mail**, SMTP aziendale o provider transazionale | solo download `.eml` nella prima release |
| Auth | **Spring Security** con OIDC (Keycloak/Authentik) se previsto da §8 domanda 23; in alternativa credenziali locali con Argon2id + MFA | Auth0/Entra ID |
| Storage | object storage S3-compatibile/MinIO (opzionale, SDK AWS v2) | filesystem locale con backup |
| Deploy | Docker Compose (singola sede), immagine JRE minimal | Kubernetes/managed PaaS |
| Reverse proxy | Nginx/Caddy con TLS | Traefik |
| API docs/observability | springdoc-openapi (OpenAPI 3.1), Spring Boot Actuator + Micrometer, OpenTelemetry | — |

### 6.3 API

| ID | Pri | Requisito |
|---|---|---|
| RT-06 | M | L’API deve essere REST, versionata (`/api/v1`), documentata con OpenAPI 3.1 generato dal codice. |
| RT-07 | M | Le risposte devono usare JSON, con errori in formato Problem Details (RFC 9457) e codici HTTP corretti. |
| RT-08 | M | Le liste devono supportare paginazione, filtri, ordinamento e ricerca; i default devono essere sicuri (es. 25 elementi/pagina). |
| RT-09 | M | Le modifiche concorrenti devono usare optimistic locking (`version`/`updated_at`) e restituire `409 Conflict` in caso di conflitto. |
| RT-10 | S | Le operazioni di creazione import/email/PDF dovrebbero essere idempotenti tramite `Idempotency-Key`. |
| RT-11 | M | L’API non deve mai restituire dati di altre persone non autorizzate; ogni query deve filtrare per permessi e, se previsto, per sede/quartiere. |

### 6.4 Database e integrità

| ID | Pri | Requisito |
|---|---|---|
| RT-12 | M | Ogni tabella deve avere chiave primaria UUID (o UUIDv7) e timestamp `created_at`/`updated_at`. |
| RT-13 | M | Integrità referenziale con foreign key e vincoli `CHECK` per enum e intervalli. |
| RT-14 | M | Le regole e i testi configurabili devono essere salvati in JSONB versionato, con validazione dello schema. |
| RT-15 | M | Le migrazioni devono essere versionate, reversibili e testate in staging prima della produzione. |
| RT-16 | S | Gli indici devono coprire ricerca per nome/cognome, quartiere, data valutazione, stato task. |
| RT-17 | M | Il database deve usare `timestamptz` e la timezone applicativa `Europe/Rome` per la visualizzazione. |

### 6.5 Autenticazione, autorizzazione, sessioni

| ID | Pri | Requisito |
|---|---|---|
| RT-18 | M | Password (se locali) con hash Argon2id e policy di robustezza; MFA per ruoli Medico/Amministratore. |
| RT-19 | M | Ruoli e permessi applicati **lato server** su ogni endpoint, non solo nella UI. |
| RT-20 | M | Sessioni con cookie `Secure`, `HttpOnly`, `SameSite=Lax` (o token con rotazione); timeout configurabile. |
| RT-21 | M | Protezione CSRF per le operazioni state-changing; rate limiting su login e API sensibili. |
| RT-22 | S | Possibilità di revocare sessioni e forzare il logout di un utente. |

### 6.6 Sicurezza e privacy (GDPR)

| ID | Pri | Requisito |
|---|---|---|
| RT-23 | M | I dati sanitari devono essere trattati come categoria particolare (art. 9 GDPR): base giuridica, DPIA e informativa prima del go-live. |
| RT-24 | M | Cifratura in transito (TLS) e a riposo (disco/DB gestito); backup cifrati. |
| RT-25 | M | Minimizzazione: raccogliere solo i campi elencati in §5; nessun valore di laboratorio, diagnosi o terapia. |
| RT-26 | M | Log applicativi **senza dati personali** (o pseudonimizzati); l’audit con dati personali è separato e protetto. |
| RT-27 | M | Retention configurabile e cancellazione/anonymizzazione alla scadenza, con eccezioni per obblighi legali. |
| RT-28 | M | Diritti degli interessati: export dei dati di una persona e cancellazione/anonymizzazione, nei limiti di legge. |
| RT-29 | M | Controllo accessi periodico (access review) e principio del minimo privilegio. |
| RT-30 | M | Nessun dato reale in ambienti di sviluppo/test: solo dati sintetici. |
| RT-31 | S | Registro dei trattamenti e nomina dei responsabili (fornitori hosting/email) aggiornati. |
| RT-32 | S | Valutazione d’impatto (DPIA) prima del rilascio e aggiornamento a ogni modifica sostanziale. |

### 6.7 Documenti e generazione PDF/email

| ID | Pri | Requisito |
|---|---|---|
| RT-33 | M | Il PDF deve essere generato lato server da un template versionato, con font embedded e layout A4. |
| RT-34 | M | Il PDF deve essere deterministico a parità di dati e versione del template (per audit e test). |
| RT-35 | M | L’email `.eml` deve essere conforme MIME, con allegati PDF e PNG, e non deve includere dati in chiaro nel nome file oltre il necessario. |
| RT-36 | S | L’invio email diretto deve usare TLS, tracking dell’esito e retry con backoff; nessun invio silenzioso. |
| RT-37 | S | I documenti generati devono essere conservati (o hashati) secondo la retention approvata. |

### 6.8 Import/export

| ID | Pri | Requisito |
|---|---|---|
| RT-38 | M | L’import XLSX/CSV deve avvenire lato server, con limiti di dimensione (es. 10 MB / 5.000 righe) e timeout. |
| RT-39 | M | L’import deve essere eseguito in transazione e produrre un report strutturato; nessuna scrittura parziale. |
| RT-40 | M | L’export CSV deve essere in streaming, UTF-8 con BOM, separatore configurabile (default `;`), con escaping e protezione da formula injection. |
| RT-41 | S | Gli export devono essere tracciati nell’audit (chi, quando, filtro, numero righe). |

### 6.9 Interoperabilità e percorso verso OpenMRS/FHIR

| ID | Pri | Requisito |
|---|---|---|
| RT-42 | M | Il modello dati deve essere mappabile ai profili FHIR R4: `Patient`, `Encounter`, `Observation` (PA, BMI, vita, WG), `QuestionnaireResponse` (WG, disfagia), `Immunization`, `Procedure`/`ServiceRequest` (screening), `Communication` (raccomandazioni). |
| RT-43 | S | Ogni entità deve avere un identificativo stabile e, dove utile, un campo per l’identificativo esterno (FHIR/OpenMRS). |
| RT-44 | S | Deve essere possibile esportare una persona/valutazione in JSON FHIR-like senza modificare il DB. |
| RT-45 | C | In una fase successiva, integrazione con OpenMRS tramite REST/FHIR (Patient, Encounter, Obs) senza riscrivere il frontend. |
| RT-46 | C | In una fase successiva, integrazione con FSE/ASL secondo le specifiche regionali, previa analisi dedicata. |

### 6.10 Deployment, ambienti, backup

| ID | Pri | Requisito |
|---|---|---|
| RT-47 | M | Ambienti separati: sviluppo, staging, produzione; configurazione via variabili d’ambiente e secret manager. |
| RT-48 | M | Deploy riproducibile con container (Docker) e pipeline CI/CD con test, lint, SAST e dependency scan. |
| RT-49 | M | Backup automatici giornalieri del DB + PITR (se disponibile); backup cifrati e test di ripristino periodici. |
| RT-50 | M | Obiettivi proposti: **RPO ≤ 24 h**, **RTO ≤ 8 h**; da confermare con il committente. |
| RT-51 | M | Healthcheck, readiness e liveness; avvio con migrazioni controllate. |
| RT-52 | S | Hosting in UE con datacenter italiano/UE; accordo sul trattamento dei dati con il fornitore. |
| RT-53 | S | Possibilità di deploy on-premise per enti che non possono usare cloud pubblico. |

### 6.11 Prestazioni e capacità

| ID | Pri | Requisito |
|---|---|---|
| RT-54 | M | Con 10.000 persone e 100.000 valutazioni, l’elenco persone deve rispondere in **p95 < 500 ms** e la scheda in **p95 < 800 ms**. |
| RT-55 | M | La generazione PDF deve completare in **< 5 s** per persona; la stampa massiva deve essere asincrona con avanzamento. |
| RT-56 | S | Supportare almeno 50 utenti concorrenti e 200 valutazioni/ora durante una Giornata. |
| RT-57 | S | L’import di 5.000 righe deve completare in < 60 s (senza contare la validazione clinica). |

### 6.12 Accessibilità e usabilità

| ID | Pri | Requisito |
|---|---|---|
| RT-58 | M | Interfaccia conforme **WCAG 2.2 AA**: contrasto, focus visibile, label, tastiera, messaggi di errore associati ai campi. |
| RT-59 | M | Form utilizzabili su tablet e con una sola mano; target touch ≥ 44 px. |
| RT-60 | M | Linguaggio semplice, italiano, senza gergo tecnico; messaggi chiari per operatori non sanitari. |
| RT-61 | S | Supporto a zoom 200% e a screen reader (NVDA/VoiceOver) sulle schermate principali. |
| RT-62 | S | Nessun dato clinico precompilato o “inventato” in produzione; il demo usa dati fittizi. |

### 6.13 Osservabilità

| ID | Pri | Requisito |
|---|---|---|
| RT-63 | M | Log strutturati (JSON) con `request_id`, livello, endpoint, durata, esito; **senza** dati personali. |
| RT-64 | M | Metriche: richieste, errori 4xx/5xx, latenze, job in coda, fallimenti email/PDF. |
| RT-65 | S | Alert su errori 5xx, coda bloccata, backup fallito, disco DB > 80%. |
| RT-66 | S | Tracing distribuito opzionale (OpenTelemetry) per API + worker. |

### 6.14 Test e qualità

| ID | Pri | Requisito |
|---|---|---|
| RT-67 | M | Test unitari sulle regole cliniche, con **tabella di casi** derivata da §3.13.1 e fixture dedicate. |
| RT-68 | M | Test di integrazione su API + DB (transazioni, permessi, validazioni). |
| RT-69 | M | Test E2E con Playwright sui flussi critici: crea persona → valutazione → raccomandazioni → PDF/email → dashboard. |
| RT-70 | M | Test di import con file validi/invalidi e verifica del report; test di export CSV (encoding, injection). |
| RT-71 | S | Test di accessibilità automatici (axe) sulle schermate principali. |
| RT-72 | S | Test di regressione visiva per PDF e stampe (golden files). |
| RT-73 | M | Definizione di “fatto”: test verdi, code review, migrazione testata, documentazione aggiornata, audit verificato. |

### 6.15 Manutenibilità e documentazione

| ID | Pri | Requisito |
|---|---|---|
| RT-74 | M | Codice tipizzato, lintato e formattato; regole di stile condivise; nessuna logica clinica duplicata tra frontend e backend. |
| RT-75 | M | Documentazione: README di setup, variabili d’ambiente, API OpenAPI, modello dati, runbook operativo, procedura di backup/restore. |
| RT-76 | M | Versionamento semantico dell’app e delle regole cliniche; changelog delle modifiche cliniche. |
| RT-77 | S | Feature flag per attivare nuove regole in staging prima della produzione. |
| RT-78 | S | Dipendenze aggiornate e scansionate; piano di patch di sicurezza. |

### 6.16 Requisiti non funzionali riassuntivi

| Area | Obiettivo |
|---|---|
| Disponibilità | 99,5% in orario di campagna (da confermare) |
| RPO / RTO | 24 h / 8 h (proposta) |
| Utenti | 50 concorrenti, 200 valutazioni/ora |
| Dati | 10.000 persone, 100.000 valutazioni (dimensionamento iniziale) |
| Sicurezza | OWASP ASVS L2, TLS, cifratura a riposo, audit |
| Privacy | GDPR art. 9, DPIA, retention, minimizzazione |
| Accessibilità | WCAG 2.2 AA |
| Browser | Ultimi 2 rilasci Chrome/Edge/Firefox/Safari |
| Lingua | Italiano (i18n predisposta) |
| Manutenzione | Deploy < 30 min, rollback < 15 min |

---

## 7. Criteri di accettazione (UAT)

| # | Scenario | Esito atteso |
|---|---|---|
| 1 | Creo una persona con nome, cognome, data di nascita e quartiere | Persona salvata, ID generato, età calcolata |
| 2 | Provo a salvare senza nome o senza età/data | Errore chiaro, nessun salvataggio parziale |
| 3 | Inserisco PA 152/96 | Evidenza “alta”; task “Controllo della pressione” e “Valutazione nutrizionale” |
| 4 | Inserisco BMI 32 e vita 108 (donna) | Evidenza BMI ≥30 e vita molto elevata; task nutrizionale |
| 5 | Donna di 52 anni: screening | Mammella e colon-retto visibili; cervice visibile (25–64) con intervallo 5 anni |
| 6 | Uomo di 52 anni: screening | Mammella e cervice nascosti; colon-retto visibile |
| 7 | Screening mammella “Fatto” con data di 3 anni fa | Task screening mammella generato |
| 8 | Dysphagia Diamond con una risposta “Sì” | Esito “Si raccomanda una valutazione della deglutizione”; task disfagia |
| 9 | Tutte le risposte disfagia “No” | Nessun task disfagia |
| 10 | Antinfluenzale effettuata a ottobre dell’anno corrente | Nessun task antinfluenzale |
| 11 | Antinfluenzale effettuata a marzo dell’anno precedente | Task antinfluenzale |
| 12 | COVID-19 ultima dose 13 mesi fa | Task COVID-19 |
| 13 | Segno un task come completato | Task in “Completate”, non in “Aperte”; resta nello storico |
| 14 | Modifico il testo di una raccomandazione e genero il PDF | Il PDF contiene il testo modificato |
| 15 | Genero email per una persona senza email | Errore esplicito, nessun `.eml` |
| 16 | Importo 100 righe con 3 duplicate e 2 senza età | Report con 95 aggiunte, 3 duplicate, 2 scartate; nessuna riga parziale |
| 17 | Esporto il CSV | File UTF-8 con BOM, separatore `;`, tutte le colonne, valori pericolosi neutralizzati |
| 18 | Cruscotto con 17 persone | Persone 17, età media coerente, ≥65 coerente, valutazioni dell’anno coerenti |
| 19 | Operatore prova ad accedere al cruscotto/gestione utenti | Accesso negato (403) |
| 20 | Modifico una valutazione | Audit con chi/quando/prima/dopo |
| 21 | Ripristino un backup in staging | Dati coerenti, applicazione funzionante |
| 22 | Navigo da tastiera e con zoom 200% | Flusso completabile, focus visibile, nessun testo tagliato |

---

## 8. Decisioni approvate e domande ancora aperte

> Priorità: **Alta** = cambia l’architettura o il modello dati; **Media** = cambia una regola o un flusso; **Bassa** = rifinitura.
>
> **Stato al 19/11/2026:** tutte le domande di competenza del **medico referente** sono chiuse con esito *Confermato* (✅). Restano aperte (🔴) quelle che richiedono una decisione del **committente / DPO / IT**; sono inoltre marcate come parziali (◐) quelle con una componente clinica approvata e una componente operativa ancora da definire.

| # | Domanda | Per chi | Impatto | Stato | Decisione / proposta |
|---|---|---|---|---|---|
| 1 | Le fasce/intervalli degli screening sono quelli del programma regionale della ASL di riferimento? | Medico | Alta | ✅ Chiusa | Confermato: fasce e intervalli approvati e versionati; eventuali adeguamenti ASL via nuova versione |
| 2 | “Non noto/Non verificato” deve generare un task o solo un avviso di completezza? | Medico | Alta | ✅ Chiusa | Confermato: task per screening/esami, avviso per disfagia (come demo) |
| 3 | La PA alta richiede sempre ricontrollo e confronto con MMG? Una sola misura è sufficiente per il task? | Medico | Alta | ✅ Chiusa | Confermato: task di ricontrollo, nessuna diagnosi |
| 4 | La stagione influenzale inizia il 1° settembre? La regola COVID a 12 mesi è corretta? | Medico | Media | ✅ Chiusa | Confermato: 1° settembre e 12 mesi |
| 5 | Il Pneumococco va proposto anche sotto i 65 anni? Con quali criteri? | Medico | Media | ✅ Chiusa | Confermato: “Verificare indicazione con MMG” |
| 6 | Il Dysphagia Diamond è lo strumento approvato? A chi si invia (foniatra/logopedista/MMG)? | Medico | Alta | ✅ Chiusa | Confermato: testo e percorso MMG → foniatra/logopedista |
| 7 | Le categorie WG-6 sono quelle ufficiali in italiano? | Medico | Media | ✅ Chiusa | Confermato: usare la versione ufficiale validata in italiano |
| 8 | Chi può modificare il testo delle raccomandazioni? Serve una firma o un visto del medico prima della consegna? | Medico/Committente | Media | ◐ Parziale | Confermato: operatore modifica, medico valida le regole; il visto formale dipende dalla domanda 20 |
| 9 | Qual è la base giuridica, la retention e chi può vedere i dati? | Committente/DPO | Alta | 🔴 Aperta | DPIA + informativa prima del go-live |
| 10 | Servono integrazioni con ASL/FSE/MMG nella prima release? | Committente | Alta | 🔴 Aperta | Proposta: no nella v1; modello FHIR-ready |
| 11 | La campagna è una tantum o continuativa? Quante sedi/operatori? | Committente | Alta | 🔴 Aperta | Proposta: dimensionare su 1 sede, 50 utenti, 10k persone |
| 12 | Serve funzionare **offline** durante le Giornate (luoghi senza rete)? | Committente | Alta | 🔴 Aperta | Proposta: se sì, PWA + sincronizzazione (voce di scope a sé) |
| 13 | I minori sono esclusi? Il BMI si applica solo agli adulti? | Medico | Media | ✅ Chiusa | Confermato: escludere i minori dalla v1; BMI solo adulti |
| 14 | Cosa fare per sesso “Altro/Non specificato” nell’eleggibilità agli screening? | Medico | Media | ✅ Chiusa | Confermato: nessuno screening di genere automatico; caso per caso |
| 15 | Le note libere possono contenere dati sensibili? Vanno nei documenti? | Medico/DPO | Media | ◐ Parziale | Confermato dal medico: note interne, non nel PDF di default; conferma DPO ancora attesa |
| 16 | Serve l’invio email diretto o basta la bozza `.eml`? | Committente | Media | 🔴 Aperta | Proposta: v1 bozza `.eml`; v2 invio con provider |
| 17 | Quali sono i requisiti di stampa (A4, fronte/retro, numero copie)? | Committente | Bassa | 🔴 Aperta | Proposta: A4, una pagina/persona |
| 18 | Serve una lingua diversa dall’italiano? | Committente | Bassa | 🔴 Aperta | Proposta: solo italiano nella v1, i18n pronta |
| 19 | Esiste una **data di go-live** o una data della prima Giornata a cui il piano deve agganciarsi? | Committente | Alta | 🔴 Aperta | Fissare la data; se rigida, spostare in fase 2 cruscotto, import e stampe massive |
| 20 | Le valutazioni e i documenti devono essere **vistati da un sanitario** prima della consegna, o l’operatore/volontario può chiudere il flusso da solo? | Medico/Committente | Alta | 🔴 Aperta | Regola clinica confermata; resta da decidere l’obbligo operativo del visto (impatta stato “da validare/validata”) |
| 21 | Chi è il **destinatario legittimo** di PDF/email e quale autorizzazione/consenso va registrata (persona, caregiver, ADS/tutore)? | Medico/DPO | Alta | ◐ Parziale | Confermato il principio: consenso registrato e bloccante; prevale ADS/tutore. Definire con DPO modalità e prove |
| 22 | Un operatore vede **tutta la campagna** o solo le persone assegnate (quartiere/Giornata)? | Committente | Alta | 🔴 Aperta | Proposta: se segregazione, permessi per riga su elenco, cruscotto ed export |
| 23 | Esiste un **identity provider obbligatorio** (SPID/CIE/Keycloak aziendale) e un **hosting imposto** (on-premise ASL, cloud UE, server dell’associazione)? | Committente/IT | Alta | 🔴 Aperta | Decide auth OIDC/SAML vs locale+MFA e modalità di deploy; lo stack Spring Security è pronto a entrambe |
| 24 | Il follow-up è solo una **lista stampabile** o un **ricontatto reale** (telefono, scadenze, responsabile)? | Medico/Committente | Media | ◐ Parziale | Regola clinica confermata; se reale, aggiungere campi di contatto e coda follow-up |
| 25 | Esistono **dati pregressi da migrare** (anni precedenti, export del demo, registri cartacei)? | Committente | Media | 🔴 Aperta | Se sì: mappatura campi legacy, deduplica, quadratura dei conteggi |
| 26 | Come si svolge la Giornata: inserimento **in tempo reale** con la persona davanti o **differito** da schede cartacee? Con quali dispositivi? Si stampa in loco? | Committente | Alta | 🔴 Aperta | Cambia UX, privacy dello schermo, stampanti e priorità delle fasi; legata alla domanda 12 |
| 27 | Chi **gestisce e assiste** il sistema dopo il go-live e chi dà supporto durante le Giornate? | Committente | Media | 🔴 Aperta | Se non c’è struttura di esercizio: runbook, monitoraggio e contratto di assistenza espliciti |

---

## 9. Assunzioni e vincoli

- Il software è uno **strumento di campagna**: non sostituisce la cartella clinica né il MMG.
- I dati del demo sono **fittizi**; nessun dato reale va importato in ambienti di test.
- Le regole cliniche sono **approvate e firmate dal medico referente in data 19/11/2026**; ogni modifica successiva richiede una nuova versione (RF-CFG-02).
- L’accesso avviene da browser; non è prevista un’app mobile nativa nella v1.
- Il sistema è **single-tenant** (una campagna/organizzazione) nella v1; il multi-sede è un’estensione.
- La lingua è l’italiano; il modello dati e le stringhe sono predisposti per la traduzione.
- Il fuso orario è `Europe/Rome`.
- La moneta e la fatturazione non sono in ambito.

---

## 10. Piano di implementazione proposto

| Fase | Contenuto | Durata indicativa |
|---|---|---|
| 0 — Discovery clinica | ✅ **Completata**: validazione §3.13.1 e §4 approvata il 19/11/2026. Residuo non clinico: DPIA, retention, integrazioni (§8 domande 9, 10, 19) | 1–2 settimane (residuo) |
| 1 — MVP | Auth/ruoli (Spring Security), anagrafica, elenco/filtri, valutazione (WG, disfagia, misure, esami, screening, vaccini, note), motore regole v1 lato server, PDF/email, audit | 4–6 settimane |
| 2 — Campagna | Cruscotto, import XLSX/CSV (Apache POI), operazioni massive, stampe, notifiche | 2–3 settimane |
| 3 — Hardening | Sicurezza, backup/restore, accessibilità, test E2E, documentazione, UAT | 2–3 settimane |
| 4 — Evoluzione (opzionale) | FHIR export, integrazione OpenMRS/FSE, PWA offline | da valutare |

> Le durate sono stime di massima per 1–2 sviluppatori, da ricalibrare sulle risposte ancora aperte in §8. Lo stack adottato per il back-end è Spring Boot 3 / Java 21 (§6.1–§6.2).

**Dipendenze che possono cambiare il piano**

- **Data di go-live** (§8 domanda 19): se è rigida, la fase 2 (cruscotto, import, stampe massive) slitta dopo la prima Giornata e la v1 si limita a fase 1 + hardening minimo.
- **Visto del sanitario** (domanda 20, ancora aperta per il committente): se obbligatorio, aggiunge lo stato “da validare/validata” e un ruolo sanitario in Giornata.
- **Segregazione dei dati per operatore** (domanda 22): se richiesta, aggiunge permessi per riga su elenco, cruscotto ed export.
- **Identity provider e hosting** (domanda 23): OIDC/SAML e on-premise ASL cambiano tempi di integrazione, backup e gestione dei segreti.
- **Offline** (domanda 12): se necessario, è una voce di scope a sé (PWA + sincronizzazione + gestione conflitti), non una rifinitura.

---

## 11. Tracciabilità demo → requisiti

| Schermata/funzione del demo | Requisiti |
|---|---|
| Elenco persone, ricerca, filtri, ordinamento | RF-EL-01…08 |
| Nuova persona, anagrafica, riferimenti | RF-AN-01…13, RF-SP-01…05 |
| Scheda persona, panoramica, storico | RF-SP-01…05, RF-VA-01…09 |
| Valutazione, WG-6 | RF-VA, RF-WG-01…06 |
| Dysphagia Diamond | RF-DD-01…05 |
| Misure e flag | RF-MI-01…07 |
| Esami e visite | RF-EV-01…04 |
| Screening oncologici | RF-SC-01…08 |
| Vaccinazioni | RF-VC-01…06 |
| Note | RF-NT-01…02 |
| Raccomandazioni e gruppi | RF-RC-01…11, RC-01…12 |
| Piano attività / completate | RF-AT-01…07 |
| Cruscotto e CSV | RF-CR-01…06 |
| Import/export | RF-IE-01…08 |
| PDF, email, stampe | RF-DOC-01…09 |
| Dati in `localStorage` | Sostituiti da DB + API (RT-01, RT-12…17) |
| Assenza di login | Sostituita da auth/ruoli (RF-AU, RT-18…22) |

---

## 12. Firme di approvazione

| Ruolo | Nome | Data | Firma |
|---|---|---|---|
| Medico referente (regole cliniche) | *da indicare* | 19 novembre 2026 | *approvazione clinica acquisita — firma da acquisire su copia cartacea* |
| Committente / coordinatore | | | |
| Responsabile tecnico (scelta Spring Boot) | | | |
| DPO / privacy (se applicabile) | | | |

---

*Fine documento — versione 1.0. Tutte le regole cliniche risultano approvate (✅); le voci contrassegnate in §8 come aperte (🔴) o parziali (◐) richiedono una decisione del committente/DPO/IT prima del go-live.*
