import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { X509Certificate, sign } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, test } from 'node:test';
import worker from './worker-sns-e2e-probe.mjs';

const base = readFileSync(new URL('./schema.draft.sql', import.meta.url), 'utf8');
const migration = readFileSync(new URL('./sns-receipts.test-migration.sql', import.meta.url), 'utf8');
const eventKey = '00000000-0000-4000-8000-000000000001';
const topic = 'arn:aws:sns:eu-north-1:123456789012:synthetic';
const certUrl = 'https://sns.eu-north-1.amazonaws.com/SimpleNotificationService-0123456789abcdef0123456789abcdef.pem';
const recipient = 'qa-sns-e2e-001@example.invalid';
const message = JSON.stringify({
  eventType: 'Bounce',
  mail: {
    sendingAccountId: '123456789012',
    sourceArn: 'arn:aws:ses:eu-north-1:123456789012:identity/example.invalid',
    messageId: 'qa-sns-e2e-message-01',
    destination: [recipient],
    tags: { 'ses:configuration-set': ['synthetic'], delivery_id: ['qa-sns-e2e-d01'] },
  },
  bounce: { bounceType: 'Permanent', bouncedRecipients: [{ emailAddress: recipient }] },
});

// Use a locally generated key and certificate. The Worker verifies the
// signature and configured pin through its normal HTTP entry point.
const dir = mkdtempSync(join(tmpdir(), 'ketoklar-sns-e2e-'));
after(() => rmSync(dir, { recursive: true, force: true }));
const keyPath = join(dir, 'key.pem');
const certPath = join(dir, 'cert.pem');
execFileSync('openssl', [
  'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1',
  '-subj', '/CN=synthetic.invalid', '-addext', 'basicConstraints=critical,CA:FALSE',
  '-keyout', keyPath, '-out', certPath,
], { stdio: 'ignore' });
const privateKey = readFileSync(keyPath);
const certificate = new X509Certificate(readFileSync(certPath));
const snsEnv = {
  SNS_TOPIC_ARN: topic,
  SNS_CERT_PIN: JSON.stringify({
    url: certUrl,
    sha256: certificate.fingerprint256.replaceAll(':', '').toLowerCase(),
  }),
  SNS_CERT_DER_B64: certificate.raw.toString('base64'),
};

function fixture(t, { migrated = true } = {}) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(base);
  if (migrated) db.exec(migration);
  db.exec(`
    INSERT INTO subscribers (id, email_normalized, status, generation, recipes, confirmed_at)
    VALUES ('qa-sns-e2e-s01', 'qa-sns-e2e-001@example.invalid', 'active', 2, 1, datetime('now')),
           ('other-subscriber', 'other@example.invalid', 'active', 2, 1, datetime('now'));
    INSERT INTO issues (id, period_key, status, content_snapshot_json)
    VALUES ('qa-sns-e2e-i01', 'synthetic', 'draft', '{}');
    INSERT INTO deliveries (id, issue_id, subscriber_id, generation, status, provider, provider_message_id)
    VALUES ('qa-sns-e2e-d01', 'qa-sns-e2e-i01', 'qa-sns-e2e-s01', 2, 'accepted', 'ses', 'qa-sns-e2e-message-01');
  `);

  // A local D1-shaped binding. Execute the Worker's actual SQL in SQLite.
  const env = {
    ...snsEnv,
    DB: {
      prepare(sql) {
        return {
          first: async () => db.prepare(sql).get() ?? null,
          bind(...args) {
            return { first: async () => db.prepare(sql).get(...args) ?? null };
          },
        };
      },
    },
  };
  return { db, env };
}

async function health(env) {
  const response = await worker.fetch(new Request('https://example.invalid/health'), env);
  return [response.status, await response.json()];
}

async function notify(env) {
  const envelope = {
    Message: message,
    MessageId: eventKey,
    Timestamp: new Date().toISOString(),
    TopicArn: topic,
    Type: 'Notification',
    SignatureVersion: '2',
    SigningCertURL: certUrl,
  };
  const fields = ['Message', 'MessageId', 'Timestamp', 'TopicArn', 'Type'];
  const canonical = fields.map(field => field + '\n' + envelope[field] + '\n').join('');
  envelope.Signature = sign('sha256', Buffer.from(canonical), privateKey).toString('base64');
  const response = await worker.fetch(new Request('https://example.invalid/sns-cert-probe', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(envelope),
  }), env);
  const body = await response.json();
  assert.equal(body.mailSending, false);
  return [response.status, body.status];
}

function subscribers(db) {
  return db.prepare('SELECT status, generation FROM subscribers ORDER BY id')
    .all().map(row => [row.status, row.generation]);
}

function receipts(db) {
  return db.prepare('SELECT disposition FROM ses_event_receipts ORDER BY event_key')
    .all().map(row => row.disposition);
}

const notReady = [503, { status: 'error', database: 'not ready', mailSending: false }];
const bothActive = [['active', 2], ['active', 2]];

test('health accepts the complete schema and performs no writes', async t => {
  const { db, env } = fixture(t);
  assert.deepEqual(await health(env), [200, { status: 'ok', database: 'ok', mailSending: false }]);
  assert.deepEqual(receipts(db), []);
  assert.deepEqual(subscribers(db), bothActive);
});

test('health rejects the seven original tables until the receipt migration is applied', async t => {
  const { db, env } = fixture(t, { migrated: false });
  assert.deepEqual(await health(env), notReady);
  db.exec(migration);
  assert.equal((await health(env))[0], 200);
});

test('health rejects a missing original table', async t => {
  const { db, env } = fixture(t);
  db.exec('DROP TABLE webhook_events');
  assert.deepEqual(await health(env), notReady);
});

test('health reports an unavailable database with a safe response', async () => {
  const env = { DB: { prepare() { throw new Error('test database failure'); } } };
  assert.deepEqual(await health(env), [
    503, { status: 'error', database: 'unavailable', mailSending: false },
  ]);
});

for (const [part, sql] of [
  ['receipt index', 'DROP INDEX ses_event_receipts_delivery'],
  ['suppression trigger', 'DROP TRIGGER ses_event_receipts_suppress'],
  ['suppression trigger on the correct table', `
    DROP TRIGGER ses_event_receipts_suppress;
    CREATE TRIGGER ses_event_receipts_suppress AFTER INSERT ON webhook_events
    BEGIN SELECT 1; END;
  `],
]) {
  test(`health and SNS reject a schema missing the ${part}`, async t => {
    const { db, env } = fixture(t);
    db.exec(sql);
    const readiness = await health(env);
    const [status] = await notify(env);
    assert.deepEqual(receipts(db), []);
    assert.deepEqual(subscribers(db), bothActive);
    assert.equal(status, 503);
    assert.deepEqual(readiness, notReady);
  });
}

test('SNS reports unavailable storage with the receipt table missing', async t => {
  const { db, env } = fixture(t, { migrated: false });
  assert.deepEqual(await notify(env), [503, 'storage-unavailable']);
  assert.deepEqual(subscribers(db), bothActive);
});

test('SNS records and suppresses only the matching recipient; replay changes nothing', async t => {
  const { db, env } = fixture(t);
  assert.deepEqual(await notify(env), [200, 'recorded']);
  assert.deepEqual(receipts(db), ['suppressed']);
  assert.deepEqual(subscribers(db), [['active', 2], ['suppressed', 3]]);
  assert.deepEqual(await notify(env), [200, 'duplicate']);
  assert.deepEqual(receipts(db), ['suppressed']);
  assert.deepEqual(subscribers(db), [['active', 2], ['suppressed', 3]]);
  db.exec('DROP TRIGGER ses_event_receipts_suppress');
  assert.equal((await notify(env))[0], 503);
});

test('SNS does not acknowledge a legacy suppression receipt with no generation change', async t => {
  const { db, env } = fixture(t, { migrated: false });
  const triggerStart = migration.indexOf('CREATE TRIGGER ses_event_receipts_suppress');
  assert.ok(triggerStart > 0);
  db.exec(migration.slice(0, triggerStart));
  db.prepare(`INSERT INTO ses_event_receipts (event_key, delivery_id, event_type, disposition)
    VALUES (?, 'qa-sns-e2e-d01', 'Bounce', 'suppressed')`).run(eventKey);
  db.exec(migration.slice(triggerStart));
  assert.deepEqual(await notify(env), [503, 'unresolved']);
  assert.deepEqual(receipts(db), ['suppressed']);
  assert.deepEqual(subscribers(db), bothActive);
});

test('SNS records an event for an earlier generation without suppressing', async t => {
  const { db, env } = fixture(t);
  db.exec("UPDATE subscribers SET generation = 3 WHERE id = 'qa-sns-e2e-s01'");
  assert.deepEqual(await notify(env), [200, 'recorded']);
  assert.deepEqual(receipts(db), ['review']);
  assert.deepEqual(subscribers(db), [['active', 2], ['active', 3]]);
});

test('suppression guard aborts the receipt if no subscriber row was updated', async t => {
  const { db, env } = fixture(t);
  db.exec(`CREATE TRIGGER skip_suppression BEFORE UPDATE OF status ON subscribers
    WHEN NEW.status = 'suppressed' BEGIN SELECT RAISE(IGNORE); END;`);
  assert.deepEqual(await notify(env), [503, 'storage-unavailable']);
  assert.deepEqual(receipts(db), []);
  assert.deepEqual(subscribers(db), bothActive);
});

test('failure after the subscriber update rolls back both changes and allows a retry', async t => {
  const { db, env } = fixture(t);
  db.exec(`CREATE TRIGGER fail_suppression AFTER UPDATE OF status ON subscribers
    WHEN NEW.status = 'suppressed'
    BEGIN SELECT RAISE(ABORT, 'synthetic failure after update'); END;`);
  assert.deepEqual(await notify(env), [503, 'storage-unavailable']);
  assert.deepEqual(receipts(db), []);
  assert.deepEqual(subscribers(db), bothActive);
  db.exec('DROP TRIGGER fail_suppression');
  assert.deepEqual(await notify(env), [200, 'recorded']);
  assert.deepEqual(receipts(db), ['suppressed']);
  assert.deepEqual(subscribers(db), [['active', 2], ['suppressed', 3]]);
});
