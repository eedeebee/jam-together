import { DurableObject } from 'cloudflare:workers';
import { handleApi, respond } from './api.js';
import { schema } from './schema.js';
import { partyStore } from './party-store.js';
import {runAssistant} from './assistant.js';
import {eventDetails} from './event.js';

export class Party extends DurableObject {
 constructor(ctx,env){
  super(ctx,env);
  ctx.blockConcurrencyWhile(async()=>{ctx.storage.sql.exec(schema).toArray();});
  this.store=partyStore(ctx.storage.sql);
 }
 async handle(input){
  const req=new Request('https://party.internal'+input.path,{method:input.method,headers:input.headers,...(input.method==='POST'?{body:input.body}:{})});
  const r=await handleApi(req,{STORE:this.store,PARTY_CODE:this.env.PARTY_CODE,PARTY_ADDRESS:this.env.PARTY_ADDRESS,PARTY_DETAILS:this.env.PARTY_DETAILS,WHATSAPP_URL:this.env.WHATSAPP_URL,PREPARE_ASSISTANT:true});
  return {status:r.status,body:await r.json()};
 }
}

export default {
 async fetch(request,env){
  const path=new URL(request.url).pathname;
  if(!path.startsWith('/api/'))return env.ASSETS.fetch(request);
  if(!env.PARTY_CODE||request.headers.get('x-party-code')!==env.PARTY_CODE)return respond({error:'Enter the party access code.'},401);
  if(!['GET','POST'].includes(request.method))return respond({error:'Not found'},404);
  const body=request.method==='POST'?await request.text():undefined;
  if(body?.length>12000)return respond({error:'Request too large'},413);
  const stub=env.PARTIES.getByName(eventDetails(env).id);
  const headers={};for(const k of ['x-party-code','x-guest-token']){const v=request.headers.get(k);if(v!==null)headers[k]=v;}
  try{const result=await stub.handle({path,method:request.method,headers,body});
   if(path==='/api/assistant'&&result.status===200){
    try{return respond(await runAssistant(env.AI,JSON.parse(body).question,result.body.context));}
    catch(e){console.error('JamBot inference failed', {name:e?.name,code:e?.code,category:/quota|limit|rate/i.test(String(e?.message))?'quota':/binding|not a function|undefined/i.test(String(e?.message))?'binding':/model|inference|provider/i.test(String(e?.message))?'model':/invalid assistant|json|parse/i.test(String(e?.message))?'format':'other'});return respond({error:'JamBot is temporarily unavailable. You can still use the party lists.'},503);}
   }
   return respond(result.body,result.status);}
  catch(e){console.error('Party request failed',e);return respond({error:'Please try again in a moment.'},503);}
 }
};
