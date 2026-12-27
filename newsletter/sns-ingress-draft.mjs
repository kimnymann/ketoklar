// Isolated staging HTTP adapter. No live routing or subscription confirmation.
import { verifyEnvelope } from './sns-verify.mjs';
import { classifyVerifiedSesEvent } from './sns-event-classifier.mjs';
import { storeVerifiedSesEvent } from './sns-event-store.mjs';

const MAX_BODY = 300000;
const reply = (status, body) => new Response(JSON.stringify(body), {
  status, headers: {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}
});
async function boundedBody(request) {
  const length = request.headers.get('content-length');
  if (length !== null && (!/^\d+$/.test(length) || Number(length) > MAX_BODY)) throw Error('size');
  if (!request.body) throw Error('body');
  const reader = request.body.getReader();
  const decoder = new TextDecoder('utf-8', {fatal:true});
  let total = 0, text = '';
  try {
    while (true) {
      const {done,value} = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_BODY) throw Error('size');
      text += decoder.decode(value,{stream:true});
    }
    return text + decoder.decode();
  } catch (e) {
    await reader.cancel().catch(()=>{});
    throw e;
  } finally { reader.releaseLock(); }
}
const MATCH_RECEIPT = `SELECT r.event_key FROM ses_event_receipts r
JOIN deliveries d ON d.id = r.delivery_id
JOIN subscribers s ON s.id = d.subscriber_id
WHERE r.event_key = ? AND r.event_type = ? AND d.id = ?
AND d.provider = 'ses' AND d.provider_message_id = ? AND s.email_normalized = ?`;

export function createSnsIngress({enabled=false, topic, expected, trustedKey, clock=Date.now} = {}) {
  return async (request, db) => {
    if (new URL(request.url).pathname !== '/sns') return reply(404,{status:'not-found'});
    if (request.method !== 'POST') return reply(405,{status:'method-not-allowed'});
    if (enabled !== true) return reply(503,{status:'disabled'});
    if (!db || typeof trustedKey !== 'function') return reply(503,{status:'unavailable'});
    const mime = (request.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!['text/plain','application/json'].includes(mime) || request.headers.has('content-encoding')) return reply(415,{status:'unsupported'});
    let raw;
    try {raw = await boundedBody(request);} catch {return reply(400,{status:'invalid-body'});}
    let envelope;
    try {envelope = await verifyEnvelope(raw,{topic,trustedKey,now:clock()});}
    catch (e) {return e?.message === 'Invalid SNS envelope' ? reply(400,{status:'invalid-envelope'}) : reply(503,{status:'verification-unavailable'});}
    // Never follow a SubscribeURL, nor return tokens or payloads.
    if (envelope.type !== 'Notification') return reply(409,{status:'confirmation-not-enabled'});
    let c;
    try {c = classifyVerifiedSesEvent(envelope,expected);} catch {return reply(400,{status:'invalid-event'});}
    try {
      const stored = await storeVerifiedSesEvent(db,envelope,expected);
      if (stored.status === 'recorded') return reply(200,{status:'recorded'});
      // Only a positively correlated, already committed receipt is a duplicate.
      const recipient = JSON.parse(envelope.message).mail.destination[0].toLowerCase();
      const match = await db.prepare(MATCH_RECEIPT).bind(envelope.id.toLowerCase(),c.eventType,c.deliveryId,c.providerMessageId,recipient).first();
      return match ? reply(200,{status:'duplicate'}) : reply(503,{status:'unresolved'});
    } catch {return reply(503,{status:'storage-unavailable'});}
  };
}
