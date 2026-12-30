// Isolated SES v2 adapter draft. No network by default. Not wired to production.
export function createSesAdapter({sendCommand, reserve, sender, configurationSet, enabled=false}) {
  if(typeof sendCommand!=='function'||typeof reserve!=='function') throw Error('Transport and durable reservation required');
  if(typeof sender!=='string'||!/^KetoKlar <[a-z0-9._+-]+@ketoklar\.dk>$/.test(sender)) throw Error('Invalid configured sender');
  if(!/^[A-Za-z0-9_-]{1,64}$/.test(configurationSet??'')) throw Error('Configuration set required');
  return {
    async send(key,message) {
      if(!enabled) return {status:'disabled'};
      if(typeof key!=='string'||!/^[A-Za-z0-9_-]{1,100}$/.test(key)) throw Error('Invalid opaque delivery ID');
      if(!message||!['digest','confirm','manage'].includes(message.kind)||typeof message.to!=='string'||! /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(message.to)||message.to.length>254) throw Error('Invalid message');
      for(const field of ['subject','text','html']) if(typeof message[field]!=='string'||!message[field].length) throw Error('Missing message field');
      if(/[\r\n]/.test(message.subject)||message.subject.length>200||message.text.length+message.html.length>150000) throw Error('Invalid message size');
      const headers=[];
      if(message.kind==='digest'){
        const h=message.headers?.['List-Unsubscribe'];
        if(typeof h!=='string'||!/^<https:\/\/ketoklar\.dk\/nyhedsbrev\/afmeld\?token=[A-Za-z0-9_-]{43}>$/.test(h)||message.headers?.['List-Unsubscribe-Post']!=='List-Unsubscribe=One-Click') throw Error('Missing valid one-click unsubscribe');
        headers.push({Name:'List-Unsubscribe',Value:h},{Name:'List-Unsubscribe-Post',Value:'List-Unsubscribe=One-Click'});
      }
      const payload={FromEmailAddress:sender,Destination:{ToAddresses:[message.to]},ConfigurationSetName:configurationSet,EmailTags:[{Name:'delivery_id',Value:key}],Content:{Simple:{Subject:{Data:message.subject,Charset:'UTF-8'},Body:{Text:{Data:message.text,Charset:'UTF-8'},Html:{Data:message.html,Charset:'UTF-8'}},...(headers.length?{Headers:headers}:{})}}};
      // Reservation must be atomic, durable, per-attempt and bound to the budget and current consent. Never release on an ambiguous outcome.
      if(await reserve(key,message.kind)!==true) return {status:'blocked'};
      try{
        const result=await sendCommand(payload);
        if(typeof result?.MessageId!=='string'||!result.MessageId) return {status:'unknown'};
        return {status:'accepted',providerMessageId:result.MessageId};
      }catch{
        // No automatic retries or raw error logging: acceptance may already have occurred.
        return {status:'unknown'};
      }
    }
  };
}
