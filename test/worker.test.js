import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { handleApi, renameGuest } from '../src/api.js';
import { schema } from '../src/schema.js';
import { partyStore } from '../src/party-store.js';
function fixture(ai){
 const db=new DatabaseSync(':memory:');db.exec('PRAGMA foreign_keys=ON');db.exec(schema);db.exec(schema);
 const sql={exec(query,...params){const stmt=db.prepare(query);return {toArray:()=>stmt.all(...params)};}};
 const env={STORE:partyStore(sql),PARTY_CODE:'test-code',AI:ai};
 const token=crypto.randomUUID(),token2=crypto.randomUUID();
 const call=async(path,body,code='test-code',t=token)=>{const r=await handleApi(new Request('https://test/api/'+path,{method:body?'POST':'GET',headers:{'x-party-code':code,'x-guest-token':t},...(body?{body:JSON.stringify(body)}:{})}),env);return {status:r.status,data:await r.json()};};return {call,token,token2,store:env.STORE};
}
test('private guest data, profile and song workflow',async()=>{const {call,token2}=fixture();assert.equal((await call('state',null,'wrong')).status,401);
 assert.equal((await call('song',{title:'Test'})).status,403);
 assert.equal((await call('guest',{name:'Eric',rsvp:'yes',instruments:'Guitar'})).status,200);
 assert.equal((await call('song',{title:'Tune',link:'javascript:alert(1)'})).status,400);
 assert.equal((await call('song',{title:'Tune',artist:'Band',key:'A'})).status,200);
 const s=(await call('state')).data;assert.equal(s.songs[0].title,'Tune');const songId=s.songs[0].id;
 for(let i=0;i<2;i++)assert.equal((await call('vote',{songId,active:true})).status,200);
 await call('part',{songId,instrument:'Guitar',active:true});
 await call('gear',{name:'Amp'});
 await call('food',{name:'Cookies',note:'Vegetarian'});
 await call('message',{body:'Hello!'});
 let x=(await call('state')).data;assert.equal(x.votes.length,1);assert.equal(x.parts.length,1);assert.equal(x.gear.length,1);assert.equal(x.food.length,1);assert.equal(x.messages[0].body,'Hello!');
 await call('guest',{name:'Other',rsvp:'maybe'},'test-code',token2);
 await call('remove-food',{id:x.food[0].id},'test-code',token2);
 assert.equal((await call('state')).data.food.length,1);
 await call('remove-food',{id:x.food[0].id});
 await call('vote',{songId,active:false});x=(await call('state')).data;assert.equal(x.food.length,0);assert.equal(x.votes.length,0);
});

test('JamBot proposals never mutate until the guest confirms',async()=>{
 const fake={run:async()=>({response:{answer:'I can add cookies.',proposal:{action:'food',data:{name:'Cookies',note:'Homemade',guestId:'spoof'}}}})};
 const {call}=fixture(fake);const answer=await call('assistant',{question:'Add cookies'});
 assert.equal(answer.status,200);assert.deepEqual(answer.data.proposal,{action:'food',data:{name:'Cookies',note:'Homemade'}});
 assert.equal((await call('state')).data.food.length,0);
 assert.equal((await call('food',answer.data.proposal.data)).status,403);
 await call('guest',{name:'Eric',rsvp:'yes'});
 assert.equal((await call('food',answer.data.proposal.data)).status,200);
 assert.equal((await call('state')).data.food.length,1);
 for(let i=0;i<79;i++)assert.equal((await call('assistant',{question:'test'})).status,200);
 assert.equal((await call('assistant',{question:'test'})).status,429);
});
test('JamBot rejects unsupported actions',async()=>{
 const {call}=fixture({run:async()=>({response:JSON.stringify({answer:'No',proposal:{action:'delete-all',data:{}}})})});
 assert.equal((await call('assistant',{question:'delete everything'})).data.proposal,null);
});

test('JamBot handles structured answers with no write operation',async()=>{
 const {call}=fixture({run:async()=>({response:{answer:{music:'Blues',pool:'Bring a towel'},proposal:null}})});
 const result=await call('assistant',{question:'What is planned?'});
 assert.equal(result.status,200);
 assert.match(result.data.answer,/music: Blues/);
 assert.equal(result.data.proposal,null);
});

test('registered guests can edit shared songs without losing votes or parts',async()=>{
 const {call,token2}=fixture();
 await call('guest',{name:'First guest',rsvp:'yes'});
 await call('song',{title:'Original',key:'A'});
 const original=(await call('state')).data.songs[0],songId=original.id;
 await call('vote',{songId,active:true});await call('part',{songId,instrument:'Guitar',active:true});
 const update={songId,title:'Corrected',artist:'The Band',key:'Bb',link:'https://example.com/chart',note:'Slow version'};
 assert.equal((await call('edit-song',update,'wrong',token2)).status,401);
 assert.equal((await call('edit-song',update,'test-code',token2)).status,200);
 await call('guest',{name:'Second guest',rsvp:'maybe'},'test-code',token2);
 assert.equal((await call('edit-song',{...update,link:'javascript:alert(1)'},'test-code',token2)).status,400);
 assert.equal((await call('edit-song',{...update,songId:999},'test-code',token2)).status,404);
 assert.equal((await call('edit-song',update,'test-code',token2)).status,200);
 const state=(await call('state')).data,song=state.songs[0];
 assert.equal(song.id,songId);assert.equal(song.guest_id,original.guest_id);assert.equal(song.title,'Corrected');assert.equal(song.artist,'The Band');assert.equal(song.musical_key,'Bb');assert.equal(song.link,update.link);assert.equal(song.note,update.note);
 assert.equal(state.votes.length,1);assert.equal(state.parts.length,1);
});

test('invite holders can send private feedback without an RSVP',async()=>{
 const {call}=fixture();
 assert.equal((await call('feedback',{body:'Edit sent me to RSVP',category:'bug'},'wrong')).status,401);
 assert.equal((await call('feedback',{body:''})).status,400);
 assert.equal((await call('feedback',{body:'Edit sent me to RSVP',category:'bug'})).status,200);
 assert.equal(Object.hasOwn((await call('state')).data,'feedback'),false);
 for(let i=0;i<9;i++)assert.equal((await call('feedback',{body:'Example'})).status,200);
 assert.equal((await call('feedback',{body:'Limit'})).status,429);
});

test('JamBot can propose private feedback, but confirmation is required',async()=>{
 const {call}=fixture({run:async()=>({response:{answer:'I can report that issue.',proposal:{action:'feedback',data:{body:'Song editing redirects to RSVP',category:'bug',untrusted:'ignore'}}}})});
 const response=await call('assistant',{question:'The Edit button redirects to RSVP.'});
 assert.deepEqual(response.data.proposal,{action:'feedback',data:{body:'Song editing redirects to RSVP',category:'bug'}});
 assert.equal((await call('feedback',response.data.proposal.data)).status,200);
});

test('one device can use separate identities and renaming preserves song participation',async()=>{
 const {call,token2}=fixture();
 await call('guest',{name:'Steve and Ingrid',rsvp:'yes',instruments:'Saxophone'});
 await call('song',{title:'Blues'});
 let state=(await call('state')).data;
 const songId=state.songs[0].id,originalId=state.guests[0].id;
 await call('part',{songId,instrument:'Saxophone',active:true});
 await call('guest',{name:'Steve',rsvp:'yes',instruments:'Saxophone'});
 await call('guest',{name:'Ingrid',rsvp:'yes'},'test-code',token2);
 state=(await call('state')).data;
 assert.equal(state.guests.length,2);
 assert.equal(state.guests.find(x=>x.id===originalId).name,'Steve');
 assert.equal(state.songs[0].suggested_by,'Steve');
 assert.equal(state.parts[0].guest_name,'Steve');
 assert.equal(state.guests.find(x=>x.name==='Ingrid').instruments,'');
 await call('part',{songId,instrument:'Vocals',active:true},'test-code',token2);
 assert.equal((await call('state')).data.parts.find(x=>x.instrument==='Vocals').guest_name,'Ingrid');
});

test('host rename preserves the RSVP, song attribution and player pills',async()=>{
 const {call,store}=fixture();
 await call('guest',{name:'Steve and Ingrid',rsvp:'yes',instruments:'Saxophone'});
 await call('song',{title:'Blues'});
 const before=(await call('state')).data;
 await call('part',{songId:before.songs[0].id,instrument:'Saxophone',active:true});
 const guestId=before.guests[0].id;
 assert.equal((await renameGuest(store,{guestId,name:'Steve',expectedName:'Steve and Ingrid'})).status,200);
 const after=(await call('state')).data;
 assert.equal(after.guests[0].id,guestId);assert.equal(after.guests[0].rsvp,'yes');
 assert.equal(after.songs[0].suggested_by,'Steve');assert.equal(after.parts[0].guest_name,'Steve');
 assert.equal((await renameGuest(store,{guestId,name:'Other',expectedName:'Steve and Ingrid'})).status,409);
});
