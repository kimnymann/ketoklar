import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createSnsIngress} from './sns-ingress-draft.mjs';
const {publicKey,privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
const now=Date.parse('2026-12-27T12:00:00Z');
const topic='arn:aws:sns:eu-north-1:123456789012:synthetic';
const expected={account:'123456789012',configurationSet:'synthetic',identityArn:'arn:aws:ses:eu-north-1:123456789012:identity/example.invalid'};
const recipient='reader@example.invalid';
const fixture={eventType:'Bounce',mail:{sendingAccountId:expected.account,sourceArn:expected.identityArn,messageId:'synthetic-message',destination:[recipient],tags:{'ses:configuration-set':['synthetic'],delivery_id:['synthetic-delivery']}},bounce:{bounceType:'Permanent',bouncedRecipients:[{emailAddress:recipient}]}};
function signed(event=fixture, overrides={}) {
  const m={Type:'Notification',MessageId:'00000000-0000-4000-8000-000000000001',TopicArn:topic,Message:JSON.stringify(event),Timestamp:new Date(now).toISOString(),SignatureVersion:'2',SigningCertURL:'https://sns.eu-north-1.amazonaws.com/SimpleNotificationService-0123456789abcdef0123456789abcdef.pem',...overrides};
  const fields=m.Type==='Notification'?['Message','MessageId',...(Object.hasOwn(m,'Subject')?['Subject']:[]),'Timestamp','TopicArn','Type']:['Message','MessageId','SubscribeURL','Timestamp','Token','TopicArn','Type'];
  const data=fields.map(k=>k+'\n'+m[k]+'\n').join('');
  return {...m,Signature:sign('sha256',Buffer.from(data),privateKey).toString('base64')};
}
function dbFixture() {
  const db=new DatabaseSync(':memory:');
  db.exec(`PRAGMA foreign_keys=ON;
  CREATE TABLE subscribers(id TEXT PRIMARY KEY,email_normalized TEXT NOT NULL UNIQUE,status TEXT NOT NULL,generation INTEGER NOT NULL,updated_at TEXT);
  CREATE TABLE deliveries(id TEXT PRIMARY KEY,subscriber_id TEXT NOT NULL REFERENCES subscribers(id) ON DELETE CASCADE,generation INTEGER NOT NULL,provider TEXT,status TEXT,provider_message_id TEXT,UNIQUE(provider,provider_message_id));
  INSERT INTO subscribers VALUES('s','reader@example.invalid','active',2,NULL);
  INSERT INTO deliveries VALUES('synthetic-delivery','s',2,'ses','accepted','synthetic-message');`);
  db.exec(readFileSync(new URL('./sns-receipts.test-migration.sql',import.meta.url),'utf8'));
  let accesses=0;
  return {db,adapter:{prepare(sql){accesses++;return {bind(...args){return {first:async()=>db.prepare(sql).get(...args)}}}}},reads:()=>accesses,state:()=>db.prepare('SELECT status,generation FROM subscribers').get(),count:()=>db.prepare('SELECT count(*) n FROM ses_event_receipts').get().n};
}
const request=(data,opts={})=>new Request('https://example.invalid/sns',{method:'POST',headers:{'content-type':'text/plain; charset=UTF-8'},body:JSON.stringify(data),...opts});
const ingress=(overrides={})=>createSnsIngress({enabled:true,topic,expected,trustedKey:async()=>publicKey,clock:()=>now,...overrides});
const result=async(r)=>[r.status,(await r.json()).status];
async function withDb(fn){const f=dbFixture();try{await fn(f)}finally{f.db.close()}}
test('valid signed event suppresses once; exact replay acknowledged',()=>withDb(async f=>{const h=ingress();assert.deepEqual(await result(await h(request(signed()),f.adapter)),[200,'recorded']);assert.deepEqual({...f.state()},{status:'suppressed',generation:3});assert.deepEqual(await result(await h(request(signed()),f.adapter)),[200,'duplicate']);assert.equal(f.count(),1);assert.equal(f.state().generation,3)}));
test('disabled gate makes no DB or trust calls',()=>withDb(async f=>{const h=ingress({enabled:false,trustedKey:()=>{throw Error('must not call')}});assert.deepEqual(await result(await h(request(signed()),f.adapter)),[503,'disabled']);assert.equal(f.reads(),0)}));
test('tampered payload rejected before database',()=>withDb(async f=>{const m=signed();m.Message='tampered';assert.equal((await ingress()(request(m),f.adapter)).status,400);assert.equal(f.reads(),0)}));
test('wrong topic rejected before certificate or database',()=>withDb(async f=>{let called=0;assert.equal((await ingress({trustedKey:()=>{called++;return publicKey}})(request(signed(fixture,{TopicArn:topic+'x'})),f.adapter)).status,400);assert.equal(called,0);assert.equal(f.reads(),0)}));
test('valid signed unrelated SES event rejected',()=>withDb(async f=>{assert.equal((await ingress()(request(signed({...fixture,mail:{...fixture.mail,sendingAccountId:'999999999999'}})),f.adapter)).status,400);assert.equal(f.reads(),0)}));
test('certificate failure is retryable and does not write',()=>withDb(async f=>{assert.deepEqual(await result(await ingress({trustedKey:async()=>{throw Error('untrusted certificate')}})(request(signed()),f.adapter)),[503,'verification-unavailable']);assert.equal(f.reads(),0)}));
test('signed confirmation never confirms or touches DB',()=>withDb(async f=>{const m=signed(fixture,{Type:'SubscriptionConfirmation',SubscribeURL:'https://example.invalid/',Token:'synthetic'});assert.deepEqual(await result(await ingress()(request(m),f.adapter)),[409,'confirmation-not-enabled']);assert.equal(f.reads(),0)}));
test('unknown acceptance not acknowledged',()=>withDb(async f=>{f.db.exec("UPDATE deliveries SET status='unknown'");assert.deepEqual(await result(await ingress()(request(signed()),f.adapter)),[503,'unresolved']);assert.equal(f.count(),0)}));
test('event ID collision with different type not acknowledged',()=>withDb(async f=>{const h=ingress();await h(request(signed()),f.adapter);const e={...fixture,eventType:'Delivery',delivery:{}};assert.deepEqual(await result(await h(request(signed(e)),f.adapter)),[503,'unresolved']);assert.equal(f.count(),1)}));
test('wrong recipient cannot affect state',()=>withDb(async f=>{const e={...fixture,mail:{...fixture.mail,destination:['other@example.invalid']},bounce:{bounceType:'Permanent',bouncedRecipients:[{emailAddress:'other@example.invalid'}]}};assert.equal((await ingress()(request(signed(e)),f.adapter)).status,503);assert.equal(f.count(),0);assert.equal(f.state().status,'active')}));
test('oversize and unsupported content rejected',()=>withDb(async f=>{assert.equal((await ingress()(request(null,{body:'x'.repeat(300001)}),f.adapter)).status,400);assert.equal((await ingress()(request(signed(),{headers:{'content-type':'text/html'}}),f.adapter)).status,415);assert.equal(f.reads(),0)}));
test('database failure not acknowledged',async()=>{const r=await ingress()(request(signed()),{prepare(){throw Error('database failed')}});assert.deepEqual(await result(r),[503,'storage-unavailable'])});
