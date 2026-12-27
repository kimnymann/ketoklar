// Test-only primitive. Invoke only after verifying the SNS signature and topic.
// This does not confirm a subscription, store data or make a network request.
import { Buffer } from 'node:buffer';

export async function sealConfirmationToken(token, publicKeyB64) {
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
