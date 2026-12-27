import {test} from 'node:test';
import assert from 'node:assert/strict';
import {classifyVerifiedSesEvent} from './sns-event-classifier.mjs';
function runCases(classify) {
  const expected={account:'123456789012',configurationSet:'synthetic',identityArn:'arn:aws:ses:eu-north-1:123456789012:identity/example.invalid'};
  const mail={sendingAccountId:expected.account,sourceArn:expected.identityArn,messageId:'synthetic-message',destination:['reader@example.invalid'],tags:{'ses:configuration-set':['synthetic'],delivery_id:['synthetic-delivery']}};
  const event=(type,detail,overrides={})=>({eventType:type,mail:{...mail,...overrides},...detail});
  const run=e=>classify({type:'Notification',message:JSON.stringify(e)},expected);
  const assert=(v)=>{if(!v)throw Error('assertion failed')};
  const rejects=e=>{let failed=false;try{run(e)}catch{failed=true}assert(failed)};
  const cases=[
    ['delivery recorded',()=>assert(run(event('Delivery',{delivery:{}})).disposition==='record-only')],
    ['send recorded',()=>assert(run(event('Send',{send:{}})).disposition==='record-only')],
    ['permanent bounce candidate',()=>assert(run(event('Bounce',{bounce:{bounceType:'Permanent',bouncedRecipients:[{emailAddress:'reader@example.invalid'}]}})).disposition==='suppression-candidate')],
    ['transient bounce review',()=>assert(run(event('Bounce',{bounce:{bounceType:'Transient',bouncedRecipients:[{emailAddress:'reader@example.invalid'}]}})).disposition==='review')],
    ['complaint candidate',()=>assert(run(event('Complaint',{complaint:{complainedRecipients:[{emailAddress:'reader@example.invalid'}]}})).disposition==='suppression-candidate')],
    ['ambiguous complaint review',()=>assert(run(event('Complaint',{complaint:{complainedRecipients:[]}})).disposition==='review')],
    ['wrong recipient review',()=>assert(run(event('Bounce',{bounce:{bounceType:'Permanent',bouncedRecipients:[{emailAddress:'other@example.invalid'}]}})).disposition==='review')],
    ['wrong account rejected',()=>rejects(event('Delivery',{delivery:{}},{sendingAccountId:'999999999999'}))],
    ['wrong identity rejected',()=>rejects(event('Delivery',{delivery:{}},{sourceArn:'wrong'}))],
    ['wrong configuration rejected',()=>rejects(event('Delivery',{delivery:{}},{tags:{...mail.tags,'ses:configuration-set':['wrong']}}))],
    ['missing delivery tag rejected',()=>rejects(event('Delivery',{delivery:{}},{tags:{'ses:configuration-set':['synthetic']}}))],
    ['multiple recipients rejected',()=>rejects(event('Delivery',{delivery:{}},{destination:['reader@example.invalid','other@example.invalid']}))],
    ['tracking events rejected',()=>rejects(event('Open',{open:{}}))],
    ['missing details rejected',()=>rejects(event('Delivery',{}))],
    ['no raw personal data in result',()=>assert(!JSON.stringify(run(event('Delivery',{delivery:{}}))).includes('reader@example.invalid'))],
    ['delivery delay review',()=>assert(run(event('DeliveryDelay',{deliveryDelay:{}})).disposition==='review')],
    ['reject review',()=>assert(run(event('Reject',{reject:{}})).disposition==='review')],
    ['rendering failure review',()=>assert(run(event('Rendering Failure',{failure:{}})).disposition==='review')]
  ];
  for(const [,fn] of cases) fn();
  return cases.map(([name])=>name);
}
test('synthetic classifier cases',()=>assert.equal(runCases(classifyVerifiedSesEvent).length,18));
