import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createSesAdapter} from './ses-adapter.mjs';
async function runTests(assert,create) {
 const base={sender:'KetoKlar <nyhedsbrev@ketoklar.dk>',configurationSet:'newsletter-staging'};
 const digest={kind:'digest',to:'reader@example.invalid',subject:'Ugens KetoKlar',text:'Test',html:'<p>Test</p>',headers:{'List-Unsubscribe':'<https://ketoklar.dk/nyhedsbrev/afmeld?token='+'a'.repeat(43)+'>','List-Unsubscribe-Post':'List-Unsubscribe=One-Click'}};
 let calls=0, payload; const used=new Set();
 const setup=(opts={})=>create({...base,enabled:true,reserve:async key=>{if(used.has(key))return false;used.add(key);return true},sendCommand:async p=>{calls++;payload=p;return {MessageId:'fake-id'}},...opts});
 const results=[];
 const check=async(name,fn)=>{await fn();results.push(name)};
 await check('disabled by default',async()=>{const a=setup({enabled:undefined});assert((await a.send('one',digest)).status==='disabled'&&calls===0)});
 await check('single recipient and unsubscribe headers',async()=>{const a=setup();const r=await a.send('two',digest);assert(r.status==='accepted'&&r.providerMessageId==='fake-id'&&payload.Destination.ToAddresses.length===1&&payload.Content.Simple.Headers.length===2&&!payload.ListManagementOptions)});
 await check('duplicate reservation blocks second send',async()=>{assert((await setup().send('two',digest)).status==='blocked'&&calls===1)});
 await check('budget denial blocks transport',async()=>{assert((await setup({reserve:async()=>false}).send('three',digest)).status==='blocked'&&calls===1)});
 await check('invalid digest header rejected before reservation',async()=>{let caught=false;try{await setup().send('four',{...digest,headers:{}})}catch{caught=true}assert(caught&&!used.has('four'))});
 await check('ambiguous outcome is never automatically retried',async()=>{const a=setup({sendCommand:async()=>{throw Error('timeout')}});assert((await a.send('five',digest)).status==='unknown');assert((await a.send('five',digest)).status==='blocked')});
 await check('confirmation does not receive marketing unsubscribe headers',async()=>{assert((await setup().send('six',{...digest,kind:'confirm'})).status==='accepted'&&!payload.Content.Simple.Headers)});
 await check('multiple recipient injection rejected',async()=>{let caught=false;try{await setup().send('seven',{...digest,to:'a@b.invalid,c@d.invalid'})}catch{caught=true}assert(caught&&!used.has('seven'))});
 return results;
}
test('SES adapter contract', async()=>{ const results=await runTests(assert.ok,createSesAdapter); assert.equal(results.length,8); });
