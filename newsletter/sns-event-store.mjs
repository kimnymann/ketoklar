// Test-only adapter; call exclusively after SNS envelope verification.
// No route, mail transport, credentials or automatic subscription confirmation.
import { classifyVerifiedSesEvent } from './sns-event-classifier.mjs';

export const INSERT_RECEIPT = `INSERT INTO ses_event_receipts
(event_key, delivery_id, event_type, disposition)
SELECT ?, d.id, ?, CASE
  WHEN ? = 'suppression-candidate' AND s.status = 'active'
    AND s.generation = d.generation THEN 'suppressed'
  WHEN ? = 'record-only' THEN 'record-only'
  ELSE 'review' END
FROM deliveries d JOIN subscribers s ON s.id = d.subscriber_id
WHERE d.id = ? AND d.provider = 'ses' AND d.status = 'accepted'
  AND d.provider_message_id = ? AND s.email_normalized = ?
ON CONFLICT(event_key) DO NOTHING
RETURNING event_key, disposition`;

export async function storeVerifiedSesEvent(db, envelope, expected) {
  const c = classifyVerifiedSesEvent(envelope, expected);
  if (typeof envelope.id !== 'string' || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(envelope.id)) {
    throw Error('Invalid event identifier');
  }
  const recipient = JSON.parse(envelope.message).mail.destination[0].toLowerCase();
  const key = envelope.id.toLowerCase();
  const row = await db.prepare(INSERT_RECEIPT).bind(key, c.eventType,
    c.disposition, c.disposition, c.deliveryId, c.providerMessageId, recipient).first();
  if (row) return { status: 'recorded', disposition: row.disposition };
  // No match may be an early notification or unresolved acceptance; do not
  // acknowledge as processed. Duplicate also requires future reconciliation.
  return { status: 'not-inserted' };
}
