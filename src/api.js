import {runAssistant} from './assistant.js';
import {eventDetails} from './event.js';
export const respond=(obj,status=200)=>new Response(JSON.stringify(obj),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'}});
const fail=(message,status=400)=>Object.assign(new Error(message),{status});
function str(value,max,required=false){if(typeof value!=='string')value='';value=value.trim();if(value.length>max||required&&!value)throw fail(`Please enter valid text (maximum ${max} characters).`);return value;}
function id(value){if(typeof value!=='string'||!/^[0-9a-f-]{36}$/i.test(value))throw fail('Invalid guest ID');return value;}
function num(value){if(!Number.isSafeInteger(value)||value<1)throw fail('Invalid ID');return value;}
function url(value){value=str(value,500);if(value){try{const u=new URL(value);if(!['http:','https:'].includes(u.protocol))throw Error();}catch{throw fail('Use an http or https link.');}}return value;}
function safeEqual(a,b){if(typeof a!=='string'||typeof b!=='string')return false;const x=new TextEncoder().encode(a),y=new TextEncoder().encode(b);let diff=x.length^y.length;for(let i=0;i<Math.max(x.length,y.length);i++)diff|=(x[i]||0)^(y[i]||0);return diff===0;}
async function api(request,env){
 const {pathname}=new URL(request.url),method=request.method;
 if(!env.PARTY_CODE||!safeEqual(request.headers.get('x-party-code'),env.PARTY_CODE))return respond({error:'Enter the party access code.'},401);
 const db=env.STORE, q=(sql,...args)=>db.prepare(sql).bind(...args), all=async(sql,...args)=>(await q(sql,...args).all()).results;
 if(method==='GET'&&pathname==='/api/state'){
  const [guests,songs,votes,parts,gear,food,messages]=await Promise.all([
   all('SELECT * FROM guests ORDER BY name'),all('SELECT songs.*,guests.name AS suggested_by FROM songs JOIN guests ON guests.id=songs.guest_id ORDER BY songs.id DESC'),all('SELECT * FROM votes'),all('SELECT parts.*,guests.name AS guest_name FROM parts JOIN guests ON guests.id=parts.guest_id'),all('SELECT gear.*,guests.name AS guest_name FROM gear JOIN guests ON guests.id=gear.guest_id ORDER BY gear.id DESC'),all('SELECT food.*,guests.name AS guest_name FROM food JOIN guests ON guests.id=food.guest_id ORDER BY food.id DESC'),all('SELECT * FROM (SELECT messages.*,guests.name AS guest_name FROM messages JOIN guests ON guests.id=messages.guest_id ORDER BY messages.id DESC LIMIT 100) ORDER BY id')]);
  return respond({guests,songs,votes,parts,gear,food,messages,event:{...eventDetails(env),address:env.PARTY_ADDRESS||'',whatsapp:env.WHATSAPP_URL||''}});
 }
 if(method!=='POST')return respond({error:'Not found'},404);
 const raw=await request.text();if(raw.length>12000)throw fail('Request too large',413);let b;try{b=JSON.parse(raw)}catch{throw fail('Invalid JSON')};if(!b||typeof b!=='object')throw fail('Invalid JSON');const token=id(request.headers.get('x-guest-token'));const g=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))),x=>x.toString(16).padStart(2,'0')).join('');
 if(pathname==='/api/assistant'){
  const question=str(b.question,500,true);if(!env.AI&&!env.PREPARE_ASSISTANT)throw fail('JamBot is not configured yet.',503);
  const day=new Date().toISOString().slice(0,10);
  const usage=await q('INSERT INTO assistant_usage(day,calls) VALUES (?,1) ON CONFLICT(day) DO UPDATE SET calls=calls+1 WHERE calls<80 RETURNING calls',day).first();
  if(!usage)throw fail('JamBot has reached its daily request limit. The party app is still available.',429);
  const [guests,songs,parts,gear,food]=await Promise.all([all('SELECT name,instruments,rsvp FROM guests LIMIT 50'),all('SELECT id,title,artist,musical_key FROM songs LIMIT 100'),all('SELECT parts.song_id,parts.instrument,guests.name FROM parts JOIN guests ON guests.id=parts.guest_id LIMIT 150'),all('SELECT gear.name,guests.name AS contributor FROM gear JOIN guests ON guests.id=gear.guest_id LIMIT 100'),all('SELECT food.name,guests.name AS contributor FROM food JOIN guests ON guests.id=food.guest_id LIMIT 100')]);
  const event=eventDetails(env);const context={guests,songs,parts,gear,food,event:{title:event.title,date:event.date,time:event.time,menu:event.menu,music:event.music,pool:event.pool,guestNote:event.guestNote}};
  if(env.PREPARE_ASSISTANT)return respond({context});
  try{return respond(await runAssistant(env.AI,question,context));}catch(e){console.error('JamBot inference failed');return respond({error:'JamBot is temporarily unavailable. You can still use the party lists.'},503);}
 }
 if(pathname==='/api/guest'){
  const name=str(b.name,80,true),instruments=str(b.instruments,160),note=str(b.note,300),rsvp=b.rsvp;if(!['yes','maybe','no'].includes(rsvp))throw fail('Choose an RSVP.');
  await q('INSERT INTO guests(id,name,instruments,rsvp,note) VALUES (?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,instruments=excluded.instruments,rsvp=excluded.rsvp,note=excluded.note,updated_at=CURRENT_TIMESTAMP',g,name,instruments,rsvp,note).run();return respond({ok:true});
 }
 if(pathname==='/api/feedback'){
  const body=str(b.body,1000,true),category=['bug','suggestion','general'].includes(b.category)?b.category:'general';
  const result=await q("INSERT INTO app_feedback(guest_id,body,category) SELECT ?,?,? WHERE (SELECT COUNT(*) FROM app_feedback WHERE guest_id=? AND created_at>=datetime('now','-1 day'))<10 AND (SELECT COUNT(*) FROM app_feedback)<500 RETURNING id",g,body,category,g).first();
  if(!result)throw fail('Feedback limit reached. Please try again later.',429);
  return respond({ok:true,id:result.id});
 }
 if(pathname!=='/api/edit-song'&&!await q('SELECT id FROM guests WHERE id=?',g).first())throw fail('Save your RSVP/profile first.',403);
 switch(pathname){
 case '/api/song':await q('INSERT INTO songs(title,artist,musical_key,link,note,guest_id) VALUES (?,?,?,?,?,?)',str(b.title,120,true),str(b.artist,120),str(b.key,30),url(b.link),str(b.note,300),g).run();break;
 case '/api/edit-song':{
  const songId=num(b.songId);
  const edited=await q('UPDATE songs SET title=?,artist=?,musical_key=?,link=?,note=? WHERE id=? RETURNING id',str(b.title,120,true),str(b.artist,120),str(b.key,30),url(b.link),str(b.note,300),songId).first();
  if(!edited)throw fail('That song is no longer on the list.',404);
  break;
 }
 case '/api/vote':{const s=num(b.songId);if(b.active===true)await q('INSERT OR IGNORE INTO votes(song_id,guest_id) VALUES (?,?)',s,g).run();else await q('DELETE FROM votes WHERE song_id=? AND guest_id=?',s,g).run();break;}
 case '/api/part':{const s=num(b.songId),instrument=str(b.instrument,60,true);if(b.active===true)await q('INSERT OR IGNORE INTO parts(song_id,guest_id,instrument) VALUES (?,?,?)',s,g,instrument).run();else await q('DELETE FROM parts WHERE song_id=? AND guest_id=? AND instrument=?',s,g,instrument).run();break;}
 case '/api/gear':await q('INSERT INTO gear(name,note,guest_id) VALUES (?,?,?)',str(b.name,100,true),str(b.note,300),g).run();break;
 case '/api/food':await q('INSERT INTO food(name,note,guest_id) VALUES (?,?,?)',str(b.name,100,true),str(b.note,300),g).run();break;
 case '/api/remove-food':await q('DELETE FROM food WHERE id=? AND guest_id=?',num(b.id),g).run();break;
 case '/api/message':await q('INSERT INTO messages(guest_id,body) VALUES (?,?)',g,str(b.body,500,true)).run();break;
 case '/api/remove-gear':await q('DELETE FROM gear WHERE id=? AND guest_id=?',num(b.id),g).run();break;
 default:return respond({error:'Not found'},404);
 }return respond({ok:true});
}
export async function handleApi(request,env){try{return await api(request,env);}catch(e){if(!e.status)console.error(e);return respond({error:e.status?e.message:'Something went wrong. Please try again.'},e.status||500);}}


// A host rename changes only the display name, never the guest identity or RSVP.
export async function renameGuest(store,input){
 try{
  const guestId=input?.guestId;
  if(typeof guestId!=='string'||!(/^[0-9a-f]{64}$/).test(guestId))throw fail('Invalid guest.');
  const name=str(input.name,80,true),expected=str(input.expectedName,80,true);
  const changed=await store.prepare('UPDATE guests SET name=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND name=? RETURNING id').bind(name,guestId,expected).first();
  if(!changed)return {status:409,error:'That RSVP changed. Reopen the editor and try again.'};
  return {status:200,ok:true};
 }catch(e){if(!e.status)throw e;return {status:e.status,error:e.message};}
}
