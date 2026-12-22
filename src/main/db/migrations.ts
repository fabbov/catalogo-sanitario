import type { DatabaseSync } from 'node:sqlite'

// Ogni migrazione è applicata una sola volta, in ordine, dentro una transazione.
// `PRAGMA user_version` tiene il numero dell'ultima applicata.
const MIGRATIONS: string[] = [
  /* 1 — schema iniziale */ `
  CREATE TABLE dataset (
    dataset_id    TEXT PRIMARY KEY,
    operator_name TEXT NOT NULL,
    zone          TEXT NOT NULL,
    is_local      INTEGER NOT NULL DEFAULT 0 CHECK (is_local IN (0, 1)),
    restore_epoch INTEGER NOT NULL DEFAULT 0 CHECK (restore_epoch >= 0),
    revision      INTEGER NOT NULL DEFAULT 0 CHECK (revision >= 0)
  );
  CREATE UNIQUE INDEX dataset_single_local ON dataset (is_local) WHERE is_local = 1;

  CREATE TABLE person (
    public_code   TEXT PRIMARY KEY,
    dataset_id    TEXT NOT NULL REFERENCES dataset (dataset_id),
    first_name    TEXT NOT NULL,
    last_name     TEXT NOT NULL,
    name_key      TEXT NOT NULL,
    birth_date    TEXT,
    declared_age  INTEGER CHECK (declared_age BETWEEN 0 AND 120),
    area          TEXT,
    sex_for_pathways TEXT NOT NULL DEFAULT 'NOT_INDICATED',
    reference_person TEXT,
    relationship  TEXT,
    reference_email TEXT,
    mmg           TEXT,
    legal_rep_type TEXT NOT NULL DEFAULT 'NOT_INDICATED',
    legal_rep_name TEXT,
    codice_fiscale TEXT,
    created_at    TEXT NOT NULL,
    updated_at    TEXT NOT NULL,
    deleted_at    TEXT,
    created_by    TEXT,
    updated_by    TEXT,
    CHECK ((birth_date IS NULL) <> (declared_age IS NULL))
  );
  CREATE UNIQUE INDEX person_cf_per_dataset ON person (dataset_id, codice_fiscale)
    WHERE codice_fiscale IS NOT NULL AND deleted_at IS NULL;
  CREATE INDEX person_name_key ON person (name_key);

  CREATE TABLE assessment (
    id            TEXT PRIMARY KEY,
    person_code   TEXT NOT NULL REFERENCES person (public_code),
    assessment_date TEXT NOT NULL,
    rule_set_version TEXT NOT NULL,
    notes         TEXT,
    created_at    TEXT NOT NULL,
    updated_at    TEXT NOT NULL,
    deleted_at    TEXT,
    created_by    TEXT,
    updated_by    TEXT
  );
  CREATE UNIQUE INDEX assessment_person_date ON assessment (person_code, assessment_date)
    WHERE deleted_at IS NULL;

  CREATE TABLE wg_answer (
    assessment_id TEXT NOT NULL REFERENCES assessment (id) ON DELETE CASCADE,
    item_code     TEXT NOT NULL,
    value         TEXT NOT NULL,
    PRIMARY KEY (assessment_id, item_code)
  );
  CREATE TABLE dysphagia_answer (
    assessment_id TEXT NOT NULL REFERENCES assessment (id) ON DELETE CASCADE,
    item_code     TEXT NOT NULL,
    value         TEXT NOT NULL,
    PRIMARY KEY (assessment_id, item_code)
  );
  CREATE TABLE dysphagia_history (
    assessment_id TEXT PRIMARY KEY REFERENCES assessment (id) ON DELETE CASCADE,
    previous_assessment_done TEXT NOT NULL,
    previous_assessment_date TEXT
  );
  CREATE TABLE measurement (
    assessment_id TEXT PRIMARY KEY REFERENCES assessment (id) ON DELETE CASCADE,
    sbp INTEGER, dbp INTEGER, weight_kg REAL, height_cm REAL, waist_cm REAL, bmi REAL
  );
  CREATE TABLE exam (
    assessment_id TEXT NOT NULL REFERENCES assessment (id) ON DELETE CASCADE,
    exam_code     TEXT NOT NULL,
    status        TEXT NOT NULL,
    performed_on  TEXT,
    PRIMARY KEY (assessment_id, exam_code)
  );
  CREATE TABLE screening (
    assessment_id TEXT NOT NULL REFERENCES assessment (id) ON DELETE CASCADE,
    screening_code TEXT NOT NULL,
    status        TEXT NOT NULL,
    performed_on  TEXT,
    eligible      INTEGER CHECK (eligible IN (0, 1)),
    eligibility_reason TEXT,
    PRIMARY KEY (assessment_id, screening_code)
  );
  CREATE TABLE vaccination (
    assessment_id TEXT NOT NULL REFERENCES assessment (id) ON DELETE CASCADE,
    vaccine_code  TEXT NOT NULL,
    status        TEXT NOT NULL,
    administered_on TEXT,
    PRIMARY KEY (assessment_id, vaccine_code)
  );
  CREATE TABLE task (
    id            TEXT PRIMARY KEY,
    assessment_id TEXT NOT NULL REFERENCES assessment (id) ON DELETE CASCADE,
    task_code     TEXT NOT NULL,
    category      TEXT NOT NULL,
    title         TEXT NOT NULL,
    problem_text  TEXT,
    recommendation_default TEXT,
    recommendation_override TEXT,
    owner         TEXT,
    status        TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'completed')),
    completed_at  TEXT,
    completed_by  TEXT,
    rule_id       TEXT,
    rule_version  TEXT
  );
  CREATE INDEX task_assessment ON task (assessment_id);

  CREATE TABLE consent_record (
    id            TEXT PRIMARY KEY,
    person_code   TEXT NOT NULL REFERENCES person (public_code),
    consent_type  TEXT NOT NULL,
    consent_version TEXT NOT NULL,
    status        TEXT NOT NULL CHECK (status IN ('given', 'revoked', 'missing')),
    signed_at     TEXT,
    collected_by  TEXT NOT NULL,
    notes         TEXT,
    created_at    TEXT NOT NULL
  );
  CREATE INDEX consent_person ON consent_record (person_code);

  CREATE TABLE document (
    id            TEXT PRIMARY KEY,
    person_code   TEXT NOT NULL REFERENCES person (public_code),
    assessment_id TEXT REFERENCES assessment (id),
    consent_record_id TEXT REFERENCES consent_record (id),
    type          TEXT NOT NULL CHECK (type IN ('privacy_signed_pdf', 'recommendations_pdf', 'eml')),
    filename      TEXT NOT NULL,
    storage_path  TEXT NOT NULL,
    sha256        TEXT NOT NULL,
    size_bytes    INTEGER NOT NULL CHECK (size_bytes >= 0),
    generated_at  TEXT NOT NULL,
    generated_by  TEXT NOT NULL,
    source        TEXT NOT NULL DEFAULT 'local'
  );
  CREATE INDEX document_person ON document (person_code);

  CREATE TABLE import_batch (
    id            TEXT PRIMARY KEY,
    imported_at   TEXT NOT NULL,
    file_hash     TEXT NOT NULL,
    datasets      TEXT NOT NULL,
    counts        TEXT NOT NULL,
    added_ids     TEXT NOT NULL,
    before_snapshot TEXT NOT NULL,
    outcome       TEXT NOT NULL
  );

  CREATE TABLE audit_event (
    id            TEXT PRIMARY KEY,
    dataset_id    TEXT NOT NULL,
    occurred_at   TEXT NOT NULL,
    actor         TEXT,
    action        TEXT NOT NULL,
    entity_type   TEXT NOT NULL,
    entity_id     TEXT,
    before_json   TEXT,
    after_json    TEXT,
    outcome       TEXT NOT NULL DEFAULT 'success'
  );
  CREATE INDEX audit_entity ON audit_event (entity_type, entity_id);

  CREATE TRIGGER audit_event_no_update BEFORE UPDATE ON audit_event
    BEGIN SELECT RAISE(ABORT, 'audit_event è append-only'); END;
  CREATE TRIGGER audit_event_no_delete BEFORE DELETE ON audit_event
    BEGIN SELECT RAISE(ABORT, 'audit_event è append-only'); END;
  `
]

export function migrate(db: DatabaseSync): void {
  const row = db.prepare('PRAGMA user_version').get() as { user_version: number }
  for (let v = row.user_version; v < MIGRATIONS.length; v++) {
    db.exec('BEGIN IMMEDIATE')
    try {
      db.exec(MIGRATIONS[v] as string)
      db.exec(`PRAGMA user_version = ${v + 1}`)
      db.exec('COMMIT')
    } catch (err) {
      db.exec('ROLLBACK')
      throw err
    }
  }
}

export const SCHEMA_VERSION = MIGRATIONS.length
