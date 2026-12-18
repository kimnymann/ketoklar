-- Draft v2; local SQLite only. Not a production migration.
PRAGMA foreign_keys = ON;

CREATE TABLE subscribers (
  id TEXT PRIMARY KEY,
  email_normalized TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL CHECK (status IN ('pending','active','unsubscribed','suppressed')),
  generation INTEGER NOT NULL DEFAULT 0 CHECK (generation >= 0),
  recipes INTEGER NOT NULL DEFAULT 0 CHECK (recipes IN (0,1)),
  anecdotes INTEGER NOT NULL DEFAULT 0 CHECK (anecdotes IN (0,1)),
  articles INTEGER NOT NULL DEFAULT 0 CHECK (articles IN (0,1)),
  frequency TEXT NOT NULL DEFAULT 'weekly' CHECK (frequency IN ('daily','weekly','monthly')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  confirmed_at TEXT,
  CHECK (status <> 'active' OR (confirmed_at IS NOT NULL AND recipes + anecdotes + articles > 0))
);
CREATE INDEX subscribers_status ON subscribers(status, frequency, id);

CREATE TABLE consent_versions (
  id TEXT PRIMARY KEY,
  purpose TEXT NOT NULL CHECK (purpose IN ('newsletter','commercial')),
  text_da TEXT NOT NULL,
  published_at TEXT NOT NULL
);
CREATE TRIGGER consent_version_immutable BEFORE UPDATE ON consent_versions
BEGIN SELECT RAISE(ABORT, 'Create a new consent version'); END;

CREATE TABLE consent_events (
  id TEXT PRIMARY KEY,
  subscriber_id TEXT NOT NULL REFERENCES subscribers(id) ON DELETE CASCADE,
  version_id TEXT NOT NULL REFERENCES consent_versions(id),
  generation INTEGER NOT NULL CHECK (generation >= 0),
  action TEXT NOT NULL CHECK (action IN ('requested','granted','withdrawn')),
  occurred_at TEXT NOT NULL DEFAULT (datetime('now')),
  source TEXT NOT NULL,
  preferences_json TEXT NOT NULL CHECK (json_valid(preferences_json))
);
CREATE INDEX consent_events_subscriber ON consent_events(subscriber_id, occurred_at);

CREATE TABLE action_tokens (
  token_hash TEXT PRIMARY KEY CHECK (length(token_hash) = 64),
  subscriber_id TEXT NOT NULL REFERENCES subscribers(id) ON DELETE CASCADE,
  generation INTEGER NOT NULL CHECK (generation >= 0),
  purpose TEXT NOT NULL CHECK (purpose IN ('confirm','manage','unsubscribe')),
  expires_at TEXT,
  consumed_at TEXT,
  version_id TEXT REFERENCES consent_versions(id),
  pending_preferences_json TEXT CHECK (pending_preferences_json IS NULL OR json_valid(pending_preferences_json)),
  CHECK (purpose = 'unsubscribe' OR expires_at IS NOT NULL),
  CHECK (purpose <> 'confirm' OR (version_id IS NOT NULL AND pending_preferences_json IS NOT NULL))
);
CREATE INDEX action_tokens_subscriber ON action_tokens(subscriber_id, generation, purpose);

CREATE TABLE issues (
  id TEXT PRIMARY KEY,
  period_key TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL CHECK (status IN ('draft','approved','queued','completed','cancelled')),
  content_snapshot_json TEXT NOT NULL CHECK (json_valid(content_snapshot_json)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  approved_at TEXT,
  CHECK (status NOT IN ('approved','queued','completed') OR approved_at IS NOT NULL)
);
CREATE TRIGGER approved_issue_snapshot_immutable BEFORE UPDATE ON issues
WHEN OLD.approved_at IS NOT NULL AND (NEW.content_snapshot_json <> OLD.content_snapshot_json OR NEW.period_key <> OLD.period_key OR NEW.approved_at IS NOT OLD.approved_at)
BEGIN SELECT RAISE(ABORT, 'Approved issue is immutable'); END;

CREATE TABLE deliveries (
  id TEXT PRIMARY KEY,
  issue_id TEXT NOT NULL REFERENCES issues(id),
  subscriber_id TEXT NOT NULL REFERENCES subscribers(id) ON DELETE CASCADE,
  generation INTEGER NOT NULL CHECK (generation >= 0),
  status TEXT NOT NULL CHECK (status IN ('pending','sending','accepted','failed','unknown','skipped')),
  provider TEXT,
  provider_message_id TEXT,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(issue_id, subscriber_id),
  UNIQUE(provider, provider_message_id)
);
CREATE INDEX deliveries_status ON deliveries(status, updated_at);

-- Only record stable event IDs or a reviewed canonical digest, never the full payload.
CREATE TABLE webhook_events (
  provider TEXT NOT NULL,
  event_key TEXT NOT NULL,
  received_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY(provider, event_key)
);
-- Before staging: implement atomic generation/token checks, consent derivation,
-- safe outbox/claim/reconciliation, and approved retention/deletion/suppression policy.
-- Suppression after erasure needs a separately approved minimal keyed-digest policy.
