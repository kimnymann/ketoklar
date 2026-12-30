// Staging E2E probe: only exact synthetic fixture can update synthetic rows. No email or confirmation.
import { X509Certificate, verify } from 'node:crypto';
import { Buffer } from 'node:buffer';
const cert = 'MIIDGTCCAgGgAwIBAgIUPKyLXepcQJILV+YZ9FVTF2U296gwDQYJKoZIhvcNAQELBQAwHDEaMBgGA1UEAwwRc3ludGhldGljLmludmFsaWQwHhcNMjYxMjI3MTMzODM4WhcNMjYxMjI4MTMzODM4WjAcMRowGAYDVQQDDBFzeW50aGV0aWMuaW52YWxpZDCCASIwDQYJKoZIhvcNAQEBBQADggEPADCCAQoCggEBAMNs6LRLYnSXVwNrJWa64jarDVVdD+XsuQc5HmYuotH6bOJ1DKTqj816Wb7Fa7tjGnLK983rwZlHvMx6AeH2mzn/qXmtGI73LICr1U+ANSeZu5bHV4IOLYrItsdPV4u/OK5sg1xSkxjVNZQ++XPKj4OkluwD8chFFBfFrb2jIDff9lF5qYzy71ENkQ6nMadYPMHHLwd/R19tBWKql/We1KUKG//PIBXn7iQb5cmvVn44ItNOzFJ8yaFv1JvbDMtmeyFqCYPfL29BfHQSYD16u1xkLvEUQfFpJOSVugx/FFlhhuzi4ubanSD5ARkHVZuKpghy3nsMv7otnsZCKZsOUccCAwEAAaNTMFEwHQYDVR0OBBYEFPw5C/o5+XijCfqJqmnb2NtrhMUiMB8GA1UdIwQYMBaAFPw5C/o5+XijCfqJqmnb2NtrhMUiMA8GA1UdEwEB/wQFMAMBAf8wDQYJKoZIhvcNAQELBQADggEBAEhxztqi09SRQIytb+dcyxmyI0+kiGfQpjNq0h0HoB3iu/27sWfTgmBIj2HUZWHDr2HPAYDQT8QFbk9Er/SLDEFgbZP3h2OOdJUWyfUwqO/HDUz+D7U1pmO0U7gcd/uABQDZsuBmBOvNovIc2zmaugVp1QDrwO6zet8oxWN3h8eGxLHSEveCj3u4nQJSgRqENKSN4IK//UbPDDPGUx/lDVjtrKdJ9Rg5EO1oNaIJn2z28AHW4EpMccnT96//WzfVMoMZ9evtaP7t8liMynm00oB5AT95Vs+XoumyETUPq3U9D9qUz/xVye4ebONXyMlyV/05Ko9YD0HoxkFvBYsau/8=';
const sig = 'CxEg/1KmtKIQ6hu/NC4i2vLpnCgxxQ6vit+MHoOJsLNZjMfy+zfwwdbmibgWRLkLYI7oP5s7oGtFzk9jQUdkXg1apl5Hpp/YsYGLEVrcmErc8f7dwMFIG6gOMvIP0m2eidR3HIhiXtEn/vSdkgS7m9ns64Ppk+xV+JJ70r2TFj1lQlLNzQ/jD/YmyPnFJsJ6TA1msYdpeHKMA4DxBQpvgcOX4GxLXCUQmBk1owrnlF3oqVta5VxmcIPbKFTOhtdS5zy2sKvAw5U1z2EhB8wiukE2MdjduDGqMJktLKGWvG34c7OGRbvNACsCrjLbB8ZYqqGDQIMQ1IfaBNhur4g7mw==';
// Temporary E2E probe. Never process real SES messages. No token capture or outgoing requests.
const TEST_MESSAGE = "{\"eventType\":\"Bounce\",\"mail\":{\"sendingAccountId\":\"123456789012\",\"sourceArn\":\"arn:aws:ses:eu-north-1:123456789012:identity/example.invalid\",\"messageId\":\"qa-sns-e2e-message-01\",\"destination\":[\"qa-sns-e2e-001@example.invalid\"],\"tags\":{\"ses:configuration-set\":[\"synthetic\"],\"delivery_id\":[\"qa-sns-e2e-d01\"]}},\"bounce\":{\"bounceType\":\"Permanent\",\"bouncedRecipients\":[{\"emailAddress\":\"qa-sns-e2e-001@example.invalid\"}]}}";
const EXPECTED_TEST = Object.freeze({"account":"123456789012","configurationSet":"synthetic","identityArn":"arn:aws:ses:eu-north-1:123456789012:identity/example.invalid"});
async function transportProbe(request,env,reply) {
  if(request.method!=='POST')return reply({status:'method-not-allowed'},405);
  if(!env.SNS_TOPIC_ARN)return reply({status:'disabled'},503);
  const mime=(request.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();
  if(!['text/plain','application/json'].includes(mime)||request.headers.has('content-encoding'))return reply({status:'unsupported'},415);
  const length=request.headers.get('content-length');
  if(length!==null&&(!/^\d+$/.test(length)||Number(length)>16384))return reply({status:'invalid'},400);
  if(!request.body)return reply({status:'invalid'},400);
  const reader=request.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});
  let total=0,raw='';
  try {
    while(true){
      const {done,value}=await reader.read();
      if(done)break;
      total+=value.byteLength;
      if(total>16384)throw Error('size');
      raw+=decoder.decode(value,{stream:true});
    }
    raw+=decoder.decode();
  }catch{
    await reader.cancel().catch(()=>{});
    return reply({status:'invalid'},400);
  }finally{reader.releaseLock();}
  let m;
  try {m=JSON.parse(raw);}catch{return reply({status:'invalid'},400);}
  if(!m||m.Type!=='Notification'||m.Message!==TEST_MESSAGE||
      m.TopicArn!==env.SNS_TOPIC_ARN||m.SignatureVersion!=='2')
    return reply({status:'not-test-message'},400);
  let pin;
  try {pin=JSON.parse(env.SNS_CERT_PIN||'null');}
  catch{return reply({status:'pin-unavailable'},503);}
  try{
    const envelope=await verifyEnvelope(raw,{topic:env.SNS_TOPIC_ARN,
      trustedKey:(url,stamp)=>configuredCertificateKey(pin,env.SNS_CERT_DER_B64,url,stamp)});
    if(envelope.type!=='Notification'||envelope.message!==TEST_MESSAGE)return reply({status:'invalid'},400);
    // Only the exact signed synthetic payload can reach storage.
    try {
      const result = await storeVerifiedSesEvent(env.DB, envelope, EXPECTED_TEST);
      if (result.status === 'recorded') {
        console.log('SNS_E2E_TEST_RECORDED', result.disposition);
        return reply({status:'recorded',mailSending:false},200);
      }
      const match = await env.DB.prepare(FIND_DUPLICATE).bind(envelope.id.toLowerCase()).first();
      if (match) {
        console.log('SNS_E2E_TEST_DUPLICATE');
        return reply({status:'duplicate',mailSending:false},200);
      }
      console.log('SNS_E2E_TEST_UNRESOLVED');
      return reply({status:'unresolved',mailSending:false},503);
    } catch {
      console.log('SNS_E2E_TEST_STORAGE_ERROR');
      return reply({status:'storage-unavailable',mailSending:false},503);
    }
  }catch(e){
    if(e?.message==='Invalid SNS envelope'){
      console.log('SNS_TRANSPORT_TEST_REJECTED');
      return reply({status:'invalid-envelope'},400);
    }
    const safeCodes=['CERT_PIN','CERT_FORMAT','CERT_FINGERPRINT','CERT_PARSE','CERT_DATES','CERT_CA','CERT_KEY_IMPORT','CERT_KEY_SIZE'];
    console.log('SNS_CERT_VERIFICATION_UNAVAILABLE',safeCodes.includes(e?.message)?e.message:'RUNTIME');
    return reply({status:'verification-unavailable'},503);
  }
}

// Staging only. DER is obtained out of band after independent PKIX validation.
// Never fetch a certificate or follow a URL from an incoming request.
const validUrl = url => typeof url === 'string' && /^https:\/\/sns\.eu-north-1\.amazonaws\.com\/SimpleNotificationService-[a-f0-9]{32}\.pem$/.test(url);
async function configuredCertificateKey(pin, der64, url, messageTime, now = Date.now()) {
  const fail = code => { throw Error(code); };
  if (!pin || !validUrl(pin.url) || url !== pin.url ||
      typeof pin.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(pin.sha256))
    fail('CERT_PIN');
  if (typeof der64 !== 'string' || der64.length < 1 || der64.length > 21848 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(der64)) fail('CERT_FORMAT');
  const der = Buffer.from(der64, 'base64');
  if (der.length > 16384 || der.toString('base64') !== der64) fail('CERT_FORMAT');
  const fingerprint = Buffer.from(await crypto.subtle.digest('SHA-256', der)).toString('hex');
  if (fingerprint !== pin.sha256) fail('CERT_FINGERPRINT');
  let cert;
  try { cert = new X509Certificate(der); } catch { fail('CERT_PARSE'); }
  const start = Date.parse(cert.validFrom), end = Date.parse(cert.validTo);
  if (!Number.isFinite(start) || !Number.isFinite(end) ||
      !Number.isFinite(now) || !Number.isFinite(messageTime) ||
      now < start || now > end || messageTime < start || messageTime > end)
    fail('CERT_DATES');
  if (cert.ca !== false) fail('CERT_CA');
  let key;
  try {
    const spki = cert.publicKey.export({type:'spki',format:'der'});
    key = await crypto.subtle.importKey('spki',spki,
      {name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
  } catch { fail('CERT_KEY_IMPORT'); }
  if (key.type !== 'public' || key.algorithm.name !== 'RSASSA-PKCS1-v1_5' ||
      key.algorithm.modulusLength < 2048) fail('CERT_KEY_SIZE');
  return key;
}

// Offline verification component only. No HTTP handler, network, or side effects.

async function verifyEnvelope(raw, { topic, trustedKey, now = Date.now() }) {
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
  if (key?.type !== 'public' || key.algorithm?.name !== 'RSASSA-PKCS1-v1_5' ||
      key.algorithm?.hash?.name !== 'SHA-256' || !(key.algorithm?.modulusLength >= 2048)) fail();
  if (!await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, signature, Buffer.from(canonical, 'utf8'))) fail();
  return Object.freeze({ type: m.Type, id: m.MessageId, timestamp: m.Timestamp, message: m.Message });
}

function classifyVerifiedSesEvent(envelope, expected) {
  // Internal pure function: call only after authenticating the SNS envelope.
  // Never treat client input as verified. No DB updates or outbound calls.
  const fail=()=>{throw Error('Invalid or unrelated SES event')};
  if (!envelope || envelope.type!=='Notification' || typeof envelope.message!=='string' || envelope.message.length>300000) fail();
  if (!expected || !/^\d{12}$/.test(expected.account??'') || !/^[A-Za-z0-9_-]{1,64}$/.test(expected.configurationSet??'') || typeof expected.identityArn!=='string') fail();
  let e; try{e=JSON.parse(envelope.message)}catch{fail()}
  const mail=e?.mail, type=e?.eventType;
  const fields={Send:'send',Delivery:'delivery',Bounce:'bounce',Complaint:'complaint',Reject:'reject','Rendering Failure':'failure',DeliveryDelay:'deliveryDelay'};
  if(!Object.hasOwn(fields,type)||!mail||mail.sendingAccountId!==expected.account||mail.sourceArn!==expected.identityArn) fail();
  const singleTag=(name)=>{const a=mail.tags?.[name];return Array.isArray(a)&&a.length===1&&typeof a[0]==='string'?a[0]:null};
  if(singleTag('ses:configuration-set')!==expected.configurationSet) fail();
  const deliveryId=singleTag('delivery_id');
  if(!/^[A-Za-z0-9_-]{1,100}$/.test(deliveryId??'')||typeof mail.messageId!=='string'||!/^[A-Za-z0-9_-]{1,256}$/.test(mail.messageId))fail();
  if(!Array.isArray(mail.destination)||mail.destination.length!==1||typeof mail.destination[0]!=='string'||mail.destination[0].length>254||!/^[^\s@<>,;]+@[^\s@<>,;]+$/.test(mail.destination[0])) fail();
  const detail=e[fields[type]];
  if(!detail||typeof detail!=='object'||Array.isArray(detail))fail();
  let disposition='record-only';
  const matchesRecipient=(list)=>Array.isArray(list)&&list.length===1&&typeof list[0]?.emailAddress==='string'&&list[0].emailAddress.toLowerCase()===mail.destination[0].toLowerCase();
  if(type==='Bounce'){
    if(!['Permanent','Transient','Undetermined'].includes(detail.bounceType))fail();
    disposition=detail.bounceType==='Permanent'&&matchesRecipient(detail.bouncedRecipients)?'suppression-candidate':'review';
  } else if(type==='Complaint'){
    disposition=matchesRecipient(detail.complainedRecipients)?'suppression-candidate':'review';
  } else if(['Reject','Rendering Failure','DeliveryDelay'].includes(type)) disposition='review';
  // Caller must still correlate message and delivery IDs, recipient and generation
  // with durable send records before any change. Never log the raw event.
  return Object.freeze({eventType:type,deliveryId,providerMessageId:mail.messageId,disposition});
}

// Test-only adapter; call exclusively after SNS envelope verification.
// No route, mail transport, credentials or automatic subscription confirmation.

// Eight tables plus the index and trigger from sns-receipts.test-migration.sql.
// Check readiness in the write itself: health may not have been called.
const DATABASE_READINESS = `SELECT COUNT(*) = 10 AS ready
FROM sqlite_master
WHERE (type = 'table' AND name IN (
  'subscribers', 'consent_versions', 'consent_events', 'action_tokens',
  'issues', 'deliveries', 'webhook_events', 'ses_event_receipts'
)) OR (tbl_name = 'ses_event_receipts' AND (
  (type = 'index' AND name = 'ses_event_receipts_delivery')
  OR (type = 'trigger' AND name = 'ses_event_receipts_suppress')
))`;

// A legacy receipt from before the trigger was installed can say "suppressed"
// even though the subscriber never advanced past the delivery generation.
const FIND_DUPLICATE = `SELECT r.event_key
FROM ses_event_receipts r
JOIN deliveries d ON d.id = r.delivery_id
JOIN subscribers s ON s.id = d.subscriber_id
WHERE r.event_key = ? AND r.event_type = 'Bounce'
  AND d.id = 'qa-sns-e2e-d01' AND d.issue_id = 'qa-sns-e2e-i01' AND d.generation = 2
  AND d.provider = 'ses' AND d.provider_message_id = 'qa-sns-e2e-message-01'
  AND s.id = 'qa-sns-e2e-s01' AND s.email_normalized = 'qa-sns-e2e-001@example.invalid'
  AND (r.disposition <> 'suppressed' OR s.generation > d.generation)
  AND (${DATABASE_READINESS})`;

const INSERT_RECEIPT = `INSERT INTO ses_event_receipts
(event_key, delivery_id, event_type, disposition)
SELECT ?, d.id, ?, CASE
  WHEN ? = 'suppression-candidate' AND s.status = 'active'
    AND s.generation = d.generation THEN 'suppressed'
  WHEN ? = 'record-only' THEN 'record-only'
  ELSE 'review' END
FROM deliveries d JOIN subscribers s ON s.id = d.subscriber_id
WHERE d.id = ? AND d.provider = 'ses' AND d.status = 'accepted'
  AND d.provider_message_id = ? AND s.email_normalized = ?
  AND s.id = 'qa-sns-e2e-s01' AND d.issue_id = 'qa-sns-e2e-i01' AND d.generation = 2
  AND (${DATABASE_READINESS})
ON CONFLICT(event_key) DO NOTHING
RETURNING event_key, disposition`;

async function storeVerifiedSesEvent(db, envelope, expected) {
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

export default {
  async fetch(request, env) {
    const reply = (body, status = 200) => new Response(JSON.stringify(body), {
      status, headers: {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}
    });
    const path = new URL(request.url).pathname;
    if (path === '/sns-cert-probe') return transportProbe(request, env, reply);
    if (request.method !== 'GET') return reply({error:'Method not allowed'},405);
    if (path === '/') return reply({service:'KetoKlar Newsletter',mode:'test',mailSending:false});
    if (path === '/crypto-health') {
      try {
        const key = new X509Certificate(Buffer.from(cert,'base64')).publicKey;
        const signature = Buffer.from(sig,'base64');
        const valid = verify('sha256',Buffer.from('KetoKlar runtime probe v1'),key,signature);
        const tampered = verify('sha256',Buffer.from('modified'),key,signature);
        const ok = valid && !tampered;
        return reply({crypto:ok?'ok':'error',validSignature:valid,tamperedRejected:!tampered,mailSending:false},ok?200:503);
      } catch { return reply({crypto:'unavailable',mailSending:false},503); }
    }
    if (path !== '/health') return reply({error:'Not found'},404);
    try {
      const row = await env.DB.prepare(DATABASE_READINESS).first();
      if (row?.ready !== 1) return reply({status:'error',database:'not ready',mailSending:false},503);
      return reply({status:'ok',database:'ok',mailSending:false});
    } catch { return reply({status:'error',database:'unavailable',mailSending:false},503); }
  }
};
