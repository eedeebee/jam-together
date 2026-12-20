import { DurableObject } from 'cloudflare:workers';
import { handleApi, respond, renameGuest } from './api.js';
import { schema } from './schema.js';
import { partyStore } from './party-store.js';
import {runAssistant} from './assistant.js';
import {eventDetails,validateCopy} from './event.js';
import {photoMime,MAX_PHOTO_BYTES,MAX_PHOTOS} from './gallery.js';

export class Party extends DurableObject {
 constructor(ctx,env){
  super(ctx,env);
  ctx.blockConcurrencyWhile(async()=>{ctx.storage.sql.exec(schema).toArray();});
  this.store=partyStore(ctx.storage.sql);
 }
 async galleryList(){return this.ctx.storage.sql.exec('SELECT id,digest FROM gallery_photos ORDER BY id').toArray();}
 async galleryPhoto(id){return this.ctx.storage.sql.exec('SELECT mime,bytes FROM gallery_photos WHERE id=?',id).toArray()[0]??null;}
 async galleryAdd(bytes,replaceId=null,expectedDigest=null){
  const mime=photoMime(bytes);if(!mime||bytes.byteLength>MAX_PHOTO_BYTES)return {status:400,error:'Choose a JPEG, PNG or WebP image under 1.5 MB.'};
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
  const sql=this.ctx.storage.sql;
  return this.ctx.storage.transactionSync(()=>{
   const old=sql.exec('SELECT id FROM gallery_photos WHERE digest=?',digest).toArray()[0];
   if(replaceId!==null){
    const current=sql.exec('SELECT digest FROM gallery_photos WHERE id=?',replaceId).toArray()[0];
    if(!current)return {status:404,error:'Photo not found.'};
    if(current.digest!==expectedDigest)return {status:409,error:'Original photo has changed.'};
    if(old&&old.id!==replaceId)return {status:409,error:'Replacement already appears in the gallery.'};
    sql.exec('UPDATE gallery_photos SET digest=?,mime=?,bytes=? WHERE id=?',digest,mime,bytes,replaceId);
    return {status:200,id:replaceId,replaced:true};
   }
   if(old)return {status:200,id:old.id,duplicate:true};
   const count=sql.exec('SELECT COUNT(*) as count FROM gallery_photos').toArray()[0].count;if(count>=MAX_PHOTOS)return {status:409,error:'Gallery is full.'};
   const row=sql.exec('INSERT INTO gallery_photos(digest,mime,bytes) VALUES(?,?,?) RETURNING id',digest,mime,bytes).toArray()[0];
   return {status:201,id:row.id};
  });
 }
 copyRecord(){
  const row=this.ctx.storage.sql.exec('SELECT version,data FROM invitation_copy WHERE id=1').toArray()[0];
  return {version:row?.version??0,copy:JSON.parse(row?.data??'{}')};
 }
 async renameGuest(input){return renameGuest(this.store,input);}
 async readFeedback(){return this.ctx.storage.sql.exec('SELECT id,body,category,created_at,reviewed_at FROM app_feedback ORDER BY id DESC LIMIT 500').toArray();}
 async reviewFeedback(id){return !!this.ctx.storage.sql.exec('UPDATE app_feedback SET reviewed_at=CURRENT_TIMESTAMP WHERE id=? RETURNING id',id).toArray()[0];}
 async readCopy(){const current=this.copyRecord();return {version:current.version,event:{...eventDetails(this.env),...current.copy}};}
 async saveCopy(input){
  let copy;try{copy=validateCopy(input?.copy);}catch(e){return {status:400,error:e.message};}
  return this.ctx.storage.transactionSync(()=>{
   const current=this.copyRecord();
   if(input.version!==current.version)return {status:409,error:'Another host changed the invitation. Cancel and reopen the editor.'};
   const version=current.version+1;
   this.ctx.storage.sql.exec('INSERT INTO invitation_copy(id,version,data) VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET version=excluded.version,data=excluded.data',version,JSON.stringify({...current.copy,...copy}));
   return {status:200,version};
  });
 }
 async handle(input){
  const req=new Request('https://party.internal'+input.path,{method:input.method,headers:input.headers,...(input.method==='POST'?{body:input.body}:{})});
  const r=await handleApi(req,{STORE:this.store,PARTY_CODE:this.env.PARTY_CODE,PARTY_ADDRESS:this.env.PARTY_ADDRESS,PARTY_DETAILS:JSON.stringify((await this.readCopy()).event),WHATSAPP_URL:this.env.WHATSAPP_URL,PREPARE_ASSISTANT:true});
  return {status:r.status,body:await r.json()};
 }
}

export default {
 async fetch(request,env){
  const path=new URL(request.url).pathname;
  if(!path.startsWith('/api/')){
   // The invite shell must always match the current release, including in-app browsers.
   const asset=await env.ASSETS.fetch(request);
   const headers=new Headers(asset.headers);
   headers.set('Cache-Control','no-store, max-age=0');
   headers.set('X-Jam-Release','10');
   return new Response(asset.body,{status:asset.status,statusText:asset.statusText,headers});
  }
  if(!env.PARTY_CODE||request.headers.get('x-party-code')!==env.PARTY_CODE)return respond({error:'Enter the party access code.'},401);
  if(!['GET','POST'].includes(request.method))return respond({error:'Not found'},404);
  const stub=env.PARTIES.getByName(eventDetails(env).id);
  if(path==='/api/host/rename-guest'&&request.method==='POST'){
   const hostCode=env.COPY_ADMIN_CODE||env.GALLERY_ADMIN_CODE;if(!hostCode||request.headers.get('x-gallery-admin')!==hostCode)return respond({error:'Host code required.'},403);
   const raw=await request.text();if(raw.length>2000)return respond({error:'Request too large'},413);
   let input;try{input=JSON.parse(raw);}catch{return respond({error:'Invalid request.'},400);}
   const result=await stub.renameGuest(input);return respond(result,result.status);
  }
  if(path==='/api/host/feedback'){
   const hostCode=env.COPY_ADMIN_CODE||env.GALLERY_ADMIN_CODE;if(!hostCode||request.headers.get('x-gallery-admin')!==hostCode)return respond({error:'Host code required.'},403);
   if(request.method==='GET')return respond({feedback:await stub.readFeedback()});
   let input;try{input=await request.json();}catch{return respond({error:'Invalid request.'},400);}
   if(!Number.isSafeInteger(input?.id)||input.id<1)return respond({error:'Invalid feedback ID.'},400);
   return respond({ok:await stub.reviewFeedback(input.id)});
  }
  if(path==='/api/host/copy'){
   const hostCode=env.COPY_ADMIN_CODE||env.GALLERY_ADMIN_CODE;if(!hostCode||request.headers.get('x-gallery-admin')!==hostCode)return respond({error:'Host code required.'},403);
   if(request.method==='GET')return respond(await stub.readCopy());
   const raw=await request.text();if(raw.length>12000)return respond({error:'Request too large'},413);
   let input;try{input=JSON.parse(raw);}catch{return respond({error:'Invalid request.'},400);}
   const result=await stub.saveCopy(input);return respond(result,result.status);
  }
  if(path==='/api/gallery'&&request.method==='GET')return respond({photos:await stub.galleryList()});
  const replaceMatch=path.match(/^\/api\/gallery\/replace\/([1-9][0-9]{0,5})$/);
  if((path==='/api/gallery/upload'||replaceMatch)&&request.method==='POST'){
   if(!env.GALLERY_ADMIN_CODE||request.headers.get('x-gallery-admin')!==env.GALLERY_ADMIN_CODE)return respond({error:'A host photo-upload code is required.'},403);
   const stated=Number(request.headers.get('content-length'));if(stated>MAX_PHOTO_BYTES)return respond({error:'Photo too large.'},413);
   const reader=request.body?.getReader();if(!reader)return respond({error:'Choose a photo.'},400);const chunks=[];let total=0;
   for(;;){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>MAX_PHOTO_BYTES){await reader.cancel();return respond({error:'Photo too large.'},413);}chunks.push(value);}
   const data=new Uint8Array(total);let offset=0;for(const chunk of chunks){data.set(chunk,offset);offset+=chunk.byteLength;}
   const expected=request.headers.get('x-gallery-expected');if(replaceMatch&&!/^[a-f0-9]{64}$/.test(expected||''))return respond({error:'Expected original photo digest is required.'},400);
   const result=await stub.galleryAdd(data.buffer,replaceMatch?Number(replaceMatch[1]):null,expected);return respond(result,result.status);
  }
  const photoMatch=path.match(/^\/api\/gallery\/photo\/([1-9][0-9]{0,5})$/);
  if(photoMatch&&request.method==='GET'){
   const photo=await stub.galleryPhoto(Number(photoMatch[1]));if(!photo)return respond({error:'Photo not found.'},404);
   return new Response(photo.bytes,{headers:{'content-type':photo.mime,'cache-control':'private, no-store','x-content-type-options':'nosniff'}});
  }
  const body=request.method==='POST'?await request.text():undefined;
  if(body?.length>12000)return respond({error:'Request too large'},413);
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
