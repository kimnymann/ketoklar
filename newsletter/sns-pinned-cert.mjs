// STAGING ONLY: pins must be provisioned out of band after independent PKIX
// validation and confirmation of AWS SNS certificate identity. No auto-trust.
import { X509Certificate } from 'node:crypto';
import { Buffer } from 'node:buffer';

const validUrl = url => typeof url === 'string' && /^https:\/\/sns\.eu-north-1\.amazonaws\.com\/SimpleNotificationService-[a-f0-9]{32}\.pem$/.test(url);
const MAX = 16384;
export function pinnedCertificateProvider({ pins, fetcher = fetch, clock = Date.now }) {
  const fail = () => { throw new Error('Untrusted SNS certificate'); };
  if (!Array.isArray(pins) || pins.length < 1 || pins.length > 4) fail();
  const approved = new Map();
  for (const p of pins) {
    if (!p || !validUrl(p.url) || typeof p.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(p.sha256) || approved.has(p.url)) fail();
    approved.set(p.url, p.sha256);
  }
  return async (url, messageTime) => {
    const pin = approved.get(url);
    const now = clock();
    if (!pin || !Number.isFinite(messageTime) || !Number.isFinite(now)) fail();
    const response = await fetcher(url, { method: 'GET', redirect: 'error', signal: AbortSignal.timeout(5000), cache: 'no-store' });
    if (!response.ok || response.redirected || response.url !== url || !response.body) fail();
    const reader = response.body.getReader();
    const chunks = [];
    let total = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > MAX) fail();
        chunks.push(Buffer.from(value));
      }
    } catch (e) {
      await reader.cancel().catch(() => {});
      throw e;
    } finally { reader.releaseLock(); }
    const pem = Buffer.concat(chunks).toString('ascii');
    if (!/^-----BEGIN CERTIFICATE-----\r?\n(?:[A-Za-z0-9+/=]+\r?\n)+-----END CERTIFICATE-----\s*$/.test(pem)) fail();
    const cert = new X509Certificate(pem);
    if (cert.fingerprint256.replaceAll(':', '').toLowerCase() !== pin || cert.ca) fail();
    const start = Date.parse(cert.validFrom), end = Date.parse(cert.validTo);
    if (!Number.isFinite(start) || !Number.isFinite(end) || now < start || now > end || messageTime < start || messageTime > end) fail();
    const key = cert.publicKey;
    if (key.asymmetricKeyType !== 'rsa' || (key.asymmetricKeyDetails?.modulusLength ?? 0) < 2048) fail();
    return key;
  };
}
