import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, privateDecrypt, constants } from 'node:crypto';
import { sealConfirmationToken } from './sns-confirmation-seal.mjs';
const pair = generateKeyPairSync('rsa', { modulusLength: 4096 });
const smaller = generateKeyPairSync('rsa', { modulusLength: 2048 });
const pub = p => p.publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
const decrypt = s => privateDecrypt({ key: pair.privateKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, Buffer.from(s, 'base64')).toString('utf8');
const token = 'synthetic-confirmation-token';
test('only ciphertext is returned and owner can decrypt', async () => {
  const sealed = await sealConfirmationToken(token, pub(pair));
  assert.equal(Buffer.from(sealed, 'base64').length, 512);
  assert.equal(sealed.includes(token), false);
  assert.equal(decrypt(sealed), token);
});
test('OAEP uses randomized ciphertext', async () => {
  assert.notEqual(await sealConfirmationToken(token, pub(pair)), await sealConfirmationToken(token, pub(pair)));
});
test('maximum supported token length round trips', async () => {
  assert.equal(decrypt(await sealConfirmationToken('x'.repeat(446), pub(pair))), 'x'.repeat(446));
});
test('oversize, empty and control-containing tokens rejected', async () => {
  for (const bad of ['', 'x'.repeat(447), 'x\ny']) await assert.rejects(sealConfirmationToken(bad, pub(pair)));
});
test('weak key rejected', async () => assert.rejects(sealConfirmationToken(token, pub(smaller))));
test('missing or malformed public key rejected', async () => {
  for (const bad of ['', 'not a key', 'YWJj']) await assert.rejects(sealConfirmationToken(token, bad));
});
