CREATE TABLE IF NOT EXISTS clients (
  id TEXT PRIMARY KEY,
  name_ciphertext TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER
);

CREATE TABLE IF NOT EXISTS assessment_versions (
  id TEXT PRIMARY KEY,
  assessment_id TEXT NOT NULL,
  version TEXT NOT NULL,
  title TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0,1)),
  config_json TEXT NOT NULL,
  content_ciphertext TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  UNIQUE (assessment_id, version)
);

CREATE TABLE IF NOT EXISTS assessment_links (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL REFERENCES clients(id),
  assessment_version_id TEXT NOT NULL REFERENCES assessment_versions(id),
  token_hash TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL CHECK (status IN ('active','started','completed','expired','revoked')),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  attempt_ttl_seconds INTEGER NOT NULL,
  started_at INTEGER,
  completed_at INTEGER,
  revoked_at INTEGER,
  created_by TEXT NOT NULL DEFAULT 'owner'
);
CREATE INDEX IF NOT EXISTS idx_links_client_created ON assessment_links(client_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_links_status_expiry ON assessment_links(status, expires_at);

CREATE TABLE IF NOT EXISTS attempts (
  id TEXT PRIMARY KEY,
  link_id TEXT NOT NULL UNIQUE REFERENCES assessment_links(id),
  state TEXT NOT NULL CHECK (state IN ('in_progress','submitted','expired')),
  started_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  last_saved_at INTEGER,
  submitted_at INTEGER,
  ai_consent INTEGER NOT NULL DEFAULT 0 CHECK (ai_consent IN (0,1)),
  ai_consent_at INTEGER,
  client_session_hash TEXT NOT NULL,
  client_session_expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS responses (
  attempt_id TEXT PRIMARY KEY REFERENCES attempts(id),
  answers_ciphertext TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS results (
  id TEXT PRIMARY KEY,
  attempt_id TEXT NOT NULL UNIQUE REFERENCES attempts(id),
  scoring_version TEXT NOT NULL,
  result_ciphertext TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_reports (
  id TEXT PRIMARY KEY,
  result_id TEXT NOT NULL REFERENCES results(id),
  model TEXT NOT NULL,
  report_ciphertext TEXT NOT NULL,
  consent_recorded_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS admin_sessions (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  revoked_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON admin_sessions(expires_at);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  action TEXT NOT NULL,
  subject_type TEXT,
  subject_id TEXT,
  created_at INTEGER NOT NULL,
  metadata_json TEXT NOT NULL DEFAULT '{}'
);

CREATE INDEX IF NOT EXISTS idx_attempts_state ON attempts(state, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_results_created ON results(created_at DESC);
