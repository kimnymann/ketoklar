import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { verifyEnvelope } from './sns-verify.mjs';
const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const wrongKey = generateKeyPairSync('rsa', { modulusLength: 2048 }).publicKey;
const topic = 'arn:aws:sns:eu-north-1:123456789012:synthetic';
const now = Date.parse('2026-12-27T12:00:00Z');
const fixture = { Type:'Notification', MessageId:'00000000-0000-4000-8000-000000000001', TopicArn:topic, Message:'line 1\nline 2', Timestamp:'2026-12-27T12:00:00Z', SignatureVersion:'2', SigningCertURL:'https://sns.eu-north-1.amazonaws.com/SimpleNotificationService-0123456789abcdef0123456789abcdef.pem' };
const options = { topic, now, trustedKey: async () => publicKey };
function signed(m) {
  const fields = m.Type === 'Notification' ? ['Message','MessageId',...(Object.hasOwn(m,'Subject')?['Subject']:[]),'Timestamp','TopicArn','Type'] : ['Message','MessageId','SubscribeURL','Timestamp','Token','TopicArn','Type'];
  const data = fields.map(k => `${k}\n${m[k]}\n`).join('');
  return {...m, Signature:sign('sha256',Buffer.from(data),privateKey).toString('base64')};
}
const valid = signed(fixture);
const verify = (m, opts=options) => verifyEnvelope(JSON.stringify(m),opts);
test('valid notification with newline', async()=>assert.equal((await verify(valid)).message,fixture.Message));
test('valid notification with subject', async()=>assert.equal((await verify(signed({...fixture,Subject:'Test'}))).type,'Notification'));
test('valid confirmation returns no confirmation token or URL', async()=>{const result=await verify(signed({...fixture,Type:'SubscriptionConfirmation',SubscribeURL:'https://example.invalid/',Token:'synthetic'}));assert.equal(result.type,'SubscriptionConfirmation');assert.equal(result.Token,undefined);assert.equal(result.SubscribeURL,undefined)});
test('tampered message', async()=>assert.rejects(verify({...valid,Message:'changed'})));
test('wrong public key', async()=>assert.rejects(verify(valid,{...options,trustedKey:async()=>wrongKey})));
test('wrong topic before certificate lookup', async()=>{let calls=0;await assert.rejects(verify({...valid,TopicArn:topic+'x'},{...options,trustedKey:async()=>{calls++;return publicKey}}));assert.equal(calls,0)});
test('reject SHA1', async()=>assert.rejects(verify({...valid,SignatureVersion:'1'})));
test('reject malicious certificate URLs', async()=>{for(const url of ['https://sns.eu-north-1.amazonaws.com.evil.invalid/SimpleNotificationService-0123456789abcdef0123456789abcdef.pem','http://sns.eu-north-1.amazonaws.com/SimpleNotificationService-0123456789abcdef0123456789abcdef.pem','https://sns.eu-north-1.amazonaws.com/SimpleNotificationService-0123456789abcdef0123456789abcdef.pem?x=1'])await assert.rejects(verify({...valid,SigningCertURL:url}))});
test('reject stale and future signed messages', async()=>{for(const Timestamp of ['2026-12-25T12:00:00Z','2026-12-27T12:06:00Z'])await assert.rejects(verify(signed({...fixture,Timestamp})))});
test('fail closed when trusted certificate provider fails', async()=>assert.rejects(verify(valid,{...options,trustedKey:async()=>{throw Error('not trusted')}})));
test('reject malformed or oversized JSON', async()=>{await assert.rejects(verifyEnvelope('{',options));await assert.rejects(verifyEnvelope('x'.repeat(300001),options))});
