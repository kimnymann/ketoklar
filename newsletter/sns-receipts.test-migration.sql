-- Test environment only; not a production migration.
-- No raw SNS payload, recipient address or signature is persisted here.
CREATE TABLE ses_event_receipts (
  event_key TEXT PRIMARY KEY NOT NULL CHECK (length(event_key) = 36),
  delivery_id TEXT NOT NULL REFERENCES deliveries(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL CHECK (event_type IN ('Send','Delivery','Bounce','Complaint','Reject','Rendering Failure','DeliveryDelay')),
  disposition TEXT NOT NULL CHECK (disposition IN ('record-only','review','suppressed')),
  received_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (disposition <> 'suppressed' OR event_type IN ('Bounce','Complaint'))
);
CREATE INDEX ses_event_receipts_delivery ON ses_event_receipts(delivery_id);
CREATE TRIGGER ses_event_receipts_suppress
AFTER INSERT ON ses_event_receipts
WHEN NEW.disposition = 'suppressed'
BEGIN
  UPDATE subscribers SET status = 'suppressed', generation = generation + 1,
    updated_at = datetime('now')
  WHERE status = 'active' AND EXISTS (
    SELECT 1 FROM deliveries d
    WHERE d.id = NEW.delivery_id AND d.subscriber_id = subscribers.id
      AND d.generation = subscribers.generation AND d.provider = 'ses'
      AND d.status = 'accepted' AND d.provider_message_id IS NOT NULL
  );
  SELECT CASE WHEN changes() <> 1 THEN RAISE(ABORT, 'Suppression guard failed') END;
END;
