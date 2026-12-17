-- Review draft only: do not run against production.
PRAGMA foreign_keys = ON;

CREATE TABLE subscribers (
  id TEXT PRIMARY KEY,
  email_normalized TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL CHECK (status IN ('pending','active','unsubscribed','suppressed')),
  recipes INTEGER NOT NULL DEFAULT 0 CHECK (recipes IN (0,1)),
  anecdotes INTEGER NOT NULL DEFAULT 0 CHECK (anecdotes IN (0,1)),
  articles INTEGER NOT NULL DEFAULT 0 CHECK (articles IN (0,1)),
  frequency TEXT NOT NULL DEFAULT 'weekly' CHECK (frequency IN ('daily','weekly','monthly')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  confirmed_at TEXT,
  CHECK (status <> 'active' OR (confirmed_at IS NOT NULL AND recipes + anecdotes + articles > 0))
);

CREATE TABLE consent_versions (
  id TEXT PRIMARY KEY,
  purpose TEXT NOT NULL CHECK (purpose IN ('newsletter','commercial')),
  text_da TEXT NOT NULL,
  published_at TEXT NOT NULL
);

CREATE TABLE consent_events (
  id TEXT PRIMARY KEY,
  subscriber_id TEXT NOT NULL REFERENCES subscribers(id) ON DELETE CASCADE,
  version_id TEXT NOT NULL REFERENCES consent_versions(id),
  action TEXT NOT NULL CHECK (action IN ('requested','granted','withdrawn')),
  occurred_at TEXT NOT NULL DEFAULT (datetime('now')),
  source TEXT NOT NULL
);
CREATE INDEX consent_events_subscriber ON consent_events(subscriber_id, occurred_at);

CREATE TABLE action_tokens (
  token_hash TEXT PRIMARY KEY,
  subscriber_id TEXT NOT NULL REFERENCES subscribers(id) ON DELETE CASCADE,
  purpose TEXT NOT NULL CHECK (purpose IN ('confirm','manage')),
  expires_at TEXT NOT NULL,
  consumed_at TEXT,
  pending_preferences_json TEXT
);

CREATE TABLE issues (
  id TEXT PRIMARY KEY,
  period_key TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL CHECK (status IN ('draft','approved','queued','completed','cancelled')),
  content_snapshot_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  approved_at TEXT
);

CREATE TABLE deliveries (
  id TEXT PRIMARY KEY,
  issue_id TEXT NOT NULL REFERENCES issues(id),
  subscriber_id TEXT NOT NULL REFERENCES subscribers(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('pending','sending','accepted','failed','unknown','skipped')),
  provider_message_id TEXT UNIQUE,
  attempts INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(issue_id, subscriber_id)
);
CREATE INDEX deliveries_status ON deliveries(status, updated_at);
-- Remaining design: durable suppression policy, webhook event deduplication,
-- consent state derivation, immutable issue enforcement, retention and deletion.
