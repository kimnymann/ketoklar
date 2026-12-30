// Temporary staging confirmation capture. No confirmation calls, event writes or email sending.
import { X509Certificate, verify } from 'node:crypto';
import { Buffer } from 'node:buffer';
const cert = 'MIIDGTCCAgGgAwIBAgIUPKyLXepcQJILV+YZ9FVTF2U296gwDQYJKoZIhvcNAQELBQAwHDEaMBgGA1UEAwwRc3ludGhldGljLmludmFsaWQwHhcNMjYxMjI3MTMzODM4WhcNMjYxMjI4MTMzODM4WjAcMRowGAYDVQQDDBFzeW50aGV0aWMuaW52YWxpZDCCASIwDQYJKoZIhvcNAQEBBQADggEPADCCAQoCggEBAMNs6LRLYnSXVwNrJWa64jarDVVdD+XsuQc5HmYuotH6bOJ1DKTqj816Wb7Fa7tjGnLK983rwZlHvMx6AeH2mzn/qXmtGI73LICr1U+ANSeZu5bHV4IOLYrItsdPV4u/OK5sg1xSkxjVNZQ++XPKj4OkluwD8chFFBfFrb2jIDff9lF5qYzy71ENkQ6nMadYPMHHLwd/R19tBWKql/We1KUKG//PIBXn7iQb5cmvVn44ItNOzFJ8yaFv1JvbDMtmeyFqCYPfL29BfHQSYD16u1xkLvEUQfFpJOSVugx/FFlhhuzi4ubanSD5ARkHVZuKpghy3nsMv7otnsZCKZsOUccCAwEAAaNTMFEwHQYDVR0OBBYEFPw5C/o5+XijCfqJqmnb2NtrhMUiMB8GA1UdIwQYMBaAFPw5C/o5+XijCfqJqmnb2NtrhMUiMA8GA1UdEwEB/wQFMAMBAf8wDQYJKoZIhvcNAQELBQADggEBAEhxztqi09SRQIytb+dcyxmyI0+kiGfQpjNq0h0HoB3iu/27sWfTgmBIj2HUZWHDr2HPAYDQT8QFbk9Er/SLDEFgbZP3h2OOdJUWyfUwqO/HDUz+D7U1pmO0U7gcd/uABQDZsuBmBOvNovIc2zmaugVp1QDrwO6zet8oxWN3h8eGxLHSEveCj3u4nQJSgRqENKSN4IK//UbPDDPGUx/lDVjtrKdJ9Rg5EO1oNaIJn2z28AHW4EpMccnT96//WzfVMoMZ9evtaP7t8liMynm00oB5AT95Vs+XoumyETUPq3U9D9qUz/xVye4ebONXyMlyV/05Ko9YD0HoxkFvBYsau/8=';
const sig = 'CxEg/1KmtKIQ6hu/NC4i2vLpnCgxxQ6vit+MHoOJsLNZjMfy+zfwwdbmibgWRLkLYI7oP5s7oGtFzk9jQUdkXg1apl5Hpp/YsYGLEVrcmErc8f7dwMFIG6gOMvIP0m2eidR3HIhiXtEn/vSdkgS7m9ns64Ppk+xV+JJ70r2TFj1lQlLNzQ/jD/YmyPnFJsJ6TA1msYdpeHKMA4DxBQpvgcOX4GxLXCUQmBk1owrnlF3oqVta5VxmcIPbKFTOhtdS5zy2sKvAw5U1z2EhB8wiukE2MdjduDGqMJktLKGWvG34c7OGRbvNACsCrjLbB8ZYqqGDQIMQ1IfaBNhur4g7mw==';
// Confirmation-only input screening. Remove this probe before real ingress.
function extractSnsCertificateCandidate(raw, expectedTopic) {
  if(typeof raw!=='string'||raw.length>16384||
     typeof expectedTopic!=='string'||!/^arn:aws:sns:eu-north-1:\d{12}:[A-Za-z0-9_-]+$/.test(expectedTopic)) return null;
  let m;
  try {m=JSON.parse(raw)} catch {return null}
  if(!m||typeof m!=='object'||Array.isArray(m)||m.Type!=='SubscriptionConfirmation'||m.TopicArn!==expectedTopic||m.SignatureVersion!=='2')return null;
  if(typeof m.SigningCertURL!=='string'||!/^https:\/\/sns\.eu-north-1\.amazonaws\.com\/SimpleNotificationService-[a-f0-9]{32}\.pem$/.test(m.SigningCertURL))return null;
  return m.SigningCertURL;
}

async function verifyConfirmationProbe(request,env,reply) {
  if(request.method!=='POST')return reply({status:'method-not-allowed'},405);
  if(!env.SNS_TOPIC_ARN)return reply({status:'disabled'},503);
  const mime=(request.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();
  if(!['text/plain','application/json'].includes(mime)||request.headers.has('content-encoding'))return reply({status:'unsupported'},415);
  const length=request.headers.get('content-length');
  if(length!==null&&(!/^\d+$/.test(length)||Number(length)>16384))return reply({status:'invalid'},400);
  if(!request.body)return reply({status:'invalid'},400);
  const reader=request.body.getReader(), decoder=new TextDecoder('utf-8',{fatal:true});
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
  const candidate=extractSnsCertificateCandidate(raw,env.SNS_TOPIC_ARN);
  if(!candidate)return reply({status:'invalid'},400);
  // This route is verification only: never confirm or write to D1.
  let trustedKey;
  try {
    const pin = JSON.parse(env.SNS_CERT_PIN || 'null');
    trustedKey = (url, stamp) => configuredCertificateKey(pin, env.SNS_CERT_DER_B64, url, stamp);
    if (candidate !== pin.url) return reply({status:'unknown-certificate'},503);
  } catch {return reply({status:'pin-unavailable'},503);}
  try {
    const envelope = await verifyEnvelope(raw,{topic:env.SNS_TOPIC_ARN,trustedKey});
    if(envelope.type !== 'SubscriptionConfirmation')return reply({status:'invalid'},400);
    // No token, message ID, payload or confirmation URL is logged.
    console.log('SNS_SIGNATURE_VERIFIED', 'SubscriptionConfirmation');
    // Capture is opt-in and only after authenticating the exact message.
    if (!env.SNS_CONFIRM_PUBLIC_KEY_B64)
      return reply({status:'signature-verified',confirmed:false},200);
    try {
      const sealed = await sealConfirmationToken(JSON.parse(raw).Token, env.SNS_CONFIRM_PUBLIC_KEY_B64);
      console.log('SNS_CONFIRMATION_SEALED', sealed);
      return reply({status:'signature-verified',confirmed:false},200);
    } catch {
      console.log('SNS_CONFIRMATION_SEAL_FAILED');
      return reply({status:'capture-unavailable',confirmed:false},503);
    }
  } catch (e) {
    // Do not log exceptions or input: they may carry sensitive data.
    if(e?.message === 'Invalid SNS envelope') {
      console.log('SNS_SIGNATURE_REJECTED');
      return reply({status:'invalid-envelope'},400);
    }
    const safeCodes = ['CERT_PIN','CERT_FORMAT','CERT_FINGERPRINT','CERT_PARSE','CERT_DATES','CERT_CA','CERT_KEY_IMPORT','CERT_KEY_SIZE'];
    console.log('SNS_CERT_VERIFICATION_UNAVAILABLE', safeCodes.includes(e?.message) ? e.message : 'RUNTIME');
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

// Test-only primitive. Invoke only after verifying the SNS signature and topic.
// This does not confirm a subscription, store data or make a network request.

async function sealConfirmationToken(token, publicKeyB64) {
  const fail = () => { throw Error('Invalid confirmation capture input'); };
  if (typeof token !== 'string' || !/^[\x21-\x7e]+$/.test(token) ||
      Buffer.byteLength(token, 'utf8') > 446) fail();
  if (typeof publicKeyB64 !== 'string' || publicKeyB64.length > 1200 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(publicKeyB64)) fail();
  const spki = Buffer.from(publicKeyB64, 'base64');
  if (spki.toString('base64') !== publicKeyB64) fail();
  const key = await crypto.subtle.importKey('spki', spki,
    { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['encrypt']);
  if (key.type !== 'public' || key.algorithm.modulusLength !== 4096 ||
      Buffer.from(key.algorithm.publicExponent).toString('hex') !== '010001') fail();
  const ciphertext = await crypto.subtle.encrypt('RSA-OAEP', key, Buffer.from(token, 'utf8'));
  return Buffer.from(ciphertext).toString('base64');
}

export default {
  async fetch(request, env) {
    const reply = (body, status = 200) => new Response(JSON.stringify(body), {
      status, headers: {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}
    });
    const path = new URL(request.url).pathname;
    if (path === '/sns-cert-probe') return verifyConfirmationProbe(request, env, reply);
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
      const row = await env.DB.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table' AND name IN ('subscribers','consent_versions','consent_events','action_tokens','issues','deliveries','webhook_events')").first();
      if (row?.n !== 7) return reply({status:'error',database:'not ready',mailSending:false},503);
      return reply({status:'ok',database:'ok',mailSending:false});
    } catch { return reply({status:'error',database:'unavailable',mailSending:false},503); }
  }
};
