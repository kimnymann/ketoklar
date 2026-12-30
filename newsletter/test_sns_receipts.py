"""Local SQLite test of the additive receipt SQL on a synthetic base fixture.
Not a D1/runtime, SNS, or complete schema test.
"""
import pathlib, sqlite3, unittest, re
ROOT = pathlib.Path(__file__).parent
MIGRATION = (ROOT / 'sns-receipts.test-migration.sql').read_text()
SQL = re.search(r'export const INSERT_RECEIPT = `([^`]+)`;', (ROOT / 'sns-event-store.mjs').read_text()).group(1)
BASE = '''PRAGMA foreign_keys=ON;
CREATE TABLE subscribers(id TEXT PRIMARY KEY, email_normalized TEXT NOT NULL UNIQUE,
status TEXT NOT NULL, generation INTEGER NOT NULL, updated_at TEXT);
CREATE TABLE deliveries(id TEXT PRIMARY KEY, subscriber_id TEXT NOT NULL REFERENCES subscribers(id) ON DELETE CASCADE,
generation INTEGER NOT NULL, provider TEXT, status TEXT, provider_message_id TEXT, UNIQUE(provider,provider_message_id));'''
class ReceiptTest(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(':memory:')
        self.db.executescript(BASE + MIGRATION)
        self.db.execute("INSERT INTO subscribers VALUES ('s','reader@example.invalid','active',2,NULL)")
        self.db.execute("INSERT INTO deliveries VALUES ('d','s',2,'ses','accepted','m')")
    def tearDown(self): self.db.close()
    def receive(self, n=1, kind='Bounce', disposition='suppression-candidate', delivery='d', message='m', email='reader@example.invalid'):
        return self.db.execute(SQL,(f'00000000-0000-4000-8000-{n:012d}',kind,disposition,disposition,delivery,message,email)).fetchone()
    def state(self): return self.db.execute('SELECT status,generation FROM subscribers').fetchone()
    def count(self): return self.db.execute('SELECT COUNT(*) FROM ses_event_receipts').fetchone()[0]
    def test_suppression(self):
        self.assertEqual(self.receive()[1],'suppressed'); self.assertEqual(self.state(),('suppressed',3))
    def test_same_id(self):
        self.receive(); self.assertIsNone(self.receive()); self.assertEqual(self.count(),1); self.assertEqual(self.state(),('suppressed',3))
    def test_new_id_same_delivery(self):
        self.receive(); self.assertEqual(self.receive(2)[1],'review'); self.assertEqual(self.state(),('suppressed',3))
    def test_wrong_recipient(self):
        self.assertIsNone(self.receive(email='other@example.invalid')); self.assertEqual(self.count(),0); self.assertEqual(self.state(),('active',2))
    def test_wrong_message(self):
        self.assertIsNone(self.receive(message='unknown')); self.assertEqual(self.count(),0)
    def test_unknown_delivery(self):
        self.assertIsNone(self.receive(delivery='missing')); self.assertEqual(self.count(),0)
    def test_old_generation(self):
        self.db.execute('UPDATE subscribers SET generation=3'); self.assertEqual(self.receive()[1],'review'); self.assertEqual(self.state(),('active',3))
    def test_unsubscribed(self):
        self.db.execute("UPDATE subscribers SET status='unsubscribed'"); self.assertEqual(self.receive()[1],'review'); self.assertEqual(self.state(),('unsubscribed',2))
    def test_unknown_acceptance(self):
        self.db.execute("UPDATE deliveries SET status='unknown'"); self.assertIsNone(self.receive()); self.assertEqual(self.count(),0)
    def test_transient(self):
        self.assertEqual(self.receive(disposition='review')[1],'review'); self.assertEqual(self.state(),('active',2))
    def test_delivery(self):
        self.assertEqual(self.receive(kind='Delivery',disposition='record-only')[1],'record-only'); self.assertEqual(self.state(),('active',2))
    def test_guard_rolls_back(self):
        self.db.execute('UPDATE subscribers SET generation=3')
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO ses_event_receipts(event_key,delivery_id,event_type,disposition) VALUES ('00000000-0000-4000-8000-000000000001','d','Complaint','suppressed')")
        self.assertEqual(self.count(),0); self.assertEqual(self.state(),('active',3))
if __name__ == '__main__': unittest.main(verbosity=2)
