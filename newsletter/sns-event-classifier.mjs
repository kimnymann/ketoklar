export function classifyVerifiedSesEvent(envelope, expected) {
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
