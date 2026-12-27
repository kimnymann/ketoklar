// Offline verification component only. No HTTP handler, network, or side effects.
import { verify, constants } from 'node:crypto';
import { Buffer } from 'node:buffer';

export async function verifyEnvelope(raw, { topic, trustedKey, now = Date.now() }) {
  const fail = () => { throw new Error('Invalid SNS envelope'); };
  if (typeof raw !== 'string' || Buffer.byteLength(raw, 'utf8') > 300000 ||
      typeof topic !== 'string' || !/^arn:aws:sns:eu-north-1:\d{12}:[A-Za-z0-9_-]+$/.test(topic) ||
      typeof trustedKey !== 'function' || !Number.isFinite(now)) fail();
  let m;
  try { m = JSON.parse(raw); } catch { fail(); }
  if (!m || typeof m !== 'object' || Array.isArray(m) ||
      m.TopicArn !== topic || m.SignatureVersion !== '2' ||
      !['Notification', 'SubscriptionConfirmation', 'UnsubscribeConfirmation'].includes(m.Type)) fail();
  if (typeof m.MessageId !== 'string' || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(m.MessageId) ||
      typeof m.Timestamp !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(m.Timestamp)) fail();
  const stamp = Date.parse(m.Timestamp);
  // Preliminary replay window; review against SNS retry policy before activation.
  if (!Number.isFinite(stamp) || stamp > now + 300000 || stamp < now - 86400000) fail();
  if (typeof m.SigningCertURL !== 'string' ||
      !/^https:\/\/sns\.eu-north-1\.amazonaws\.com\/SimpleNotificationService-[a-f0-9]{32}\.pem$/.test(m.SigningCertURL)) fail();
  if (typeof m.Signature !== 'string' || m.Signature.length > 1024 || !/^[A-Za-z0-9+/]+={0,2}$/.test(m.Signature)) fail();
  const signature = Buffer.from(m.Signature, 'base64');
  if (signature.toString('base64') !== m.Signature) fail();
  const fields = m.Type === 'Notification'
    ? ['Message', 'MessageId', ...(Object.hasOwn(m, 'Subject') ? ['Subject'] : []), 'Timestamp', 'TopicArn', 'Type']
    : ['Message', 'MessageId', 'SubscribeURL', 'Timestamp', 'Token', 'TopicArn', 'Type'];
  if (fields.some(k => typeof m[k] !== 'string' || !Object.hasOwn(m, k))) fail();
  const canonical = fields.map(k => k + '\n' + m[k] + '\n').join('');
  // Caller must supply a key from an independently trusted, chain-validated Amazon SNS certificate.
  // Never obtain a key from the untrusted envelope itself. No fallback on validation failure.
  const key = await trustedKey(m.SigningCertURL, stamp);
  if (key?.type !== 'public' || key.asymmetricKeyType !== 'rsa' ||
      (key.asymmetricKeyDetails?.modulusLength ?? 0) < 2048) fail();
  if (!verify('sha256', Buffer.from(canonical, 'utf8'), { key, padding: constants.RSA_PKCS1_PADDING }, signature)) fail();
  return Object.freeze({ type: m.Type, id: m.MessageId, timestamp: m.Timestamp, message: m.Message });
}
