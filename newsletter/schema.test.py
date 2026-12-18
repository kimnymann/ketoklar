"""Local SQLite constraints only, not a D1 integration test."""
import sqlite3
import unittest
from pathlib import Path


class SchemaTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(':memory:')
        self.db.executescript(Path(__file__).with_name('schema.draft.sql').read_text())
        self.db.execute("INSERT INTO subscribers(id,email_normalized,status) VALUES('s','test@example.invalid','pending')")
        self.db.execute("INSERT INTO consent_versions VALUES('v','newsletter','Test','2026-12-18')")
        self.db.execute("INSERT INTO issues(id,period_key,status,content_snapshot_json) VALUES('i','2026-W51','draft','[]')")

    def tearDown(self):
        self.db.close()

    def rejected(self, sql):
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(sql)

    def test_unique_email(self):
        self.rejected("INSERT INTO subscribers(id,email_normalized,status) VALUES('s2','test@example.invalid','pending')")

    def test_active_requires_confirmation_and_preference(self):
        self.rejected("UPDATE subscribers SET status='active' WHERE id='s'")
        self.rejected("UPDATE subscribers SET status='active',confirmed_at='2026-12-18' WHERE id='s'")
        self.db.execute("UPDATE subscribers SET status='active',confirmed_at='2026-12-18',recipes=1 WHERE id='s'")

    def test_consent_version_immutable(self):
        self.rejected("UPDATE consent_versions SET text_da='changed' WHERE id='v'")

    def test_token_scope_and_metadata(self):
        self.rejected("INSERT INTO action_tokens(token_hash,subscriber_id,generation,purpose) VALUES(hex(zeroblob(32)),'s',1,'confirm')")
        self.db.execute("INSERT INTO action_tokens(token_hash,subscriber_id,generation,purpose) VALUES(hex(zeroblob(32)),'s',1,'unsubscribe')")

    def test_approved_issue_immutable(self):
        self.rejected("UPDATE issues SET status='approved' WHERE id='i'")
        self.db.execute("UPDATE issues SET status='approved',approved_at='2026-12-18' WHERE id='i'")
        self.rejected("UPDATE issues SET content_snapshot_json='[1]' WHERE id='i'")

    def test_unique_delivery(self):
        self.db.execute("INSERT INTO deliveries(id,issue_id,subscriber_id,generation,status) VALUES('d','i','s',1,'pending')")
        self.rejected("INSERT INTO deliveries(id,issue_id,subscriber_id,generation,status) VALUES('d2','i','s',1,'pending')")

    def test_webhook_deduplication(self):
        self.db.execute("INSERT INTO webhook_events(provider,event_key) VALUES('mock','event')")
        self.rejected("INSERT INTO webhook_events(provider,event_key) VALUES('mock','event')")

    def test_foreign_key(self):
        self.rejected("INSERT INTO deliveries(id,issue_id,subscriber_id,generation,status) VALUES('d','i','missing',1,'pending')")


if __name__ == '__main__':
    unittest.main()
