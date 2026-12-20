const $=s=>document.querySelector(s),root=$('#content'),status=$('#status');
const readStorage=(kind,key)=>{try{return window[kind].getItem(key);}catch{return null;}};
const writeStorage=(kind,key,value)=>{try{window[kind].setItem(key,value);}catch{}};
const removeStorage=(kind,key)=>{try{window[kind].removeItem(key);}catch{}};
const tokenId=async token=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))),x=>x.toString(16).padStart(2,'0')).join('');
let guestToken=readStorage('localStorage','jam.guest')||crypto.randomUUID(),guestId=await tokenId(guestToken);
let savedTokens=[];try{const raw=JSON.parse(readStorage('localStorage','jam.guestProfiles')||'[]');if(Array.isArray(raw))savedTokens=raw.filter(t=>typeof t==='string'&&/^[0-9a-f-]{36}$/i.test(t));}catch{}
const localProfiles=await Promise.all([...new Set([guestToken,...savedTokens])].map(async token=>({token,id:await tokenId(token)})));
function rememberProfile(){
 if(!localProfiles.some(p=>p.id===guestId))localProfiles.push({token:guestToken,id:guestId});
 writeStorage('localStorage','jam.guest',guestToken);
 writeStorage('localStorage','jam.guestProfiles',JSON.stringify(localProfiles.map(p=>p.token)));
} 
rememberProfile();
const inviteUrl=new URL(location.href);
const homeLink=inviteUrl.searchParams.get('home')==='1';
const homeMode=homeLink||navigator.standalone===true||matchMedia('(display-mode: standalone)').matches;
const invite=new URLSearchParams(inviteUrl.hash.slice(1)).get('invite')||inviteUrl.searchParams.get('invite');
if(invite){
 writeStorage('sessionStorage','jam.code',invite);
 if(homeLink)inviteUrl.searchParams.set('invite',invite);else inviteUrl.searchParams.delete('invite');
 inviteUrl.hash='';
 history.replaceState(null,'',inviteUrl.pathname+inviteUrl.search);
}
let code=invite||readStorage('sessionStorage','jam.code')||(homeMode?readStorage('localStorage','jam.homeCode'):'')||'',state=null,tab='Musicians',busy=false,assistantResult=null;
let editingCopy=false,copyAdmin="",copyVersion=0,copyOriginal={};
let galleryLoaded=false,galleryUrls=[];
const tabs=['Musicians','Songs','Equipment','Food & drinks','Ask JamBot'];
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const link=v=>{try{return ['https:','http:'].includes(new URL(v).protocol)?esc(v):'';}catch{return '';}};
const me=()=>state?.guests.find(g=>g.id===guestId);
const savedProfiles=()=>localProfiles.map(p=>({id:p.id,guest:state?.guests.find(g=>g.id===p.id)})).filter(p=>p.guest);
function showProfiles(){
 const box=$('#profile-controls'),profiles=savedProfiles();
 box.hidden=!profiles.length;
 if(box.hidden)return;
 box.innerHTML=`<label>Acting as <select id="profile-choice">${!me()?'<option value="" selected>New person</option>':''}${profiles.map(p=>`<option value="${p.id}" ${p.id===guestId?'selected':''}>${esc(p.guest.name)}</option>`).join('')}</select></label><button type="button" class="secondary small" id="add-person">Add another person</button>`;
}
async function chooseProfile(id){
 if(busy||editingCopy)return;
 const profile=localProfiles.find(p=>p.id===id);
 if(!profile||!state.guests.some(g=>g.id===id))return;
 guestToken=profile.token;guestId=profile.id;rememberProfile();assistantResult=null;render();notify();
}
async function startPerson(){
 if(busy||editingCopy)return;
 if(!me()){tab='Musicians';render();root.querySelector('input[name=name]')?.focus();return;}
 busy=true;
 try{guestToken=crypto.randomUUID();guestId=await tokenId(guestToken);assistantResult=null;tab='Musicians';render();notify();root.querySelector('input[name=name]')?.focus();}
 finally{busy=false;}
}

const formData=f=>Object.fromEntries(new FormData(f));
function notify(text='',error=false){status.textContent=text;status.className=error?'error':'';}
async function api(path,body){const r=await fetch('/api/'+path,{method:body?'POST':'GET',headers:{'x-party-code':code,'x-guest-token':guestToken,'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});const data=await r.json();if(!r.ok)throw Error(data.error||'Request failed');return data;}
async function load(renderNow=true){state=await api('state');if(homeMode)writeStorage('localStorage','jam.homeCode',code);if(renderNow)render();}
function render(){if(editingCopy)return;document.documentElement.classList.remove('invite-loading');$('#copy-open').hidden=false;$('#guest-rename-open').hidden=false;$('#feedback-open').hidden=false; $('#login').hidden=true;$('#app').hidden=false;const ev=state.event;document.body.classList.add('invited');if(!galleryLoaded){galleryLoaded=true;loadGallery().catch(()=>{});}document.body.classList.toggle('theme-fillmore',ev.theme==='fillmore');$('#hero-first').textContent=ev.headline?'Jam &':'Jam';$('#hero-second').textContent=ev.headline||'together.';$('#hero-year').hidden=!ev.year;$('#hero-year').textContent=ev.year||'';$('#hero-kicker').textContent=ev.theme==='fillmore'?'LIVE MUSIC · GOOD FOOD · GOOD PEOPLE':'MAKE MUSIC. MAKE IT TOGETHER.';$('#seasonal-art').hidden=!ev.seasonal;$('#potluck-summary').hidden=!ev.potluck;$('#potluck-cta').hidden=!ev.potluck;$('#potluck-text').textContent=ev.menu||'Bring something to share if you’d like; no obligation.';$('#rsvp-cta').textContent=me()?'Update my RSVP':'RSVP · add your name';$('#event-title').textContent=ev.title||'Your jam session';for(const key of ['date','time','location']){const el=$('#event-'+key);el.textContent=ev[key]||'';el.hidden=!ev[key];}$('#event-genres').replaceChildren(...(ev.genres||[]).map(g=>{const e=document.createElement('span');e.textContent=g;return e;}));$('#event-note').textContent=ev.guestNote||ev.music||'';$('#event-hosts').textContent=ev.hosts||'';$('#event-hosts').classList.toggle('has-hosts',!!ev.hosts);$('#pool-note').hidden=!ev.pool;$('#event-pool').textContent=ev.pool||'';$('#address').textContent=ev.address||'Address in your private invitation';const w=$('#whatsapp');w.hidden=!link(state.event.whatsapp);if(!w.hidden)w.href=state.event.whatsapp;
 $('#tabs').innerHTML=tabs.map(t=>'<button type="button" data-tab="'+t+'" class="'+(tab===t?'active':'')+'">'+(t==='Musicians'?'People & RSVP':t)+'</button>').join('');
 const g=me();showProfiles();$('#guest-notice').hidden=!!g||savedProfiles().length>0;
 if(tab==='Musicians'){root.innerHTML=`<section class="panel"><h2>${g?'Edit your RSVP &amp; instruments':'RSVP for one person'}</h2><p class="muted">Use one name per person, even if you are coming together. Everyone can listen or play.</p><form data-action="guest"><label>Your name<input name="name" required maxlength="80" value="${esc(g?.name)}"></label><label>RSVP<select name="rsvp">${['yes','maybe','no'].map(v=>`<option value="${v}" ${(g?.rsvp||'yes')===v?'selected':''}>${({yes:"I'm coming",maybe:'Maybe',no:"Can't make it"})[v]}</option>`).join('')}</select></label><label>Instrument or voice (optional — listeners welcome)<input name="instruments" maxlength="160" placeholder="Trumpet, guitar, vocals, or listening!" value="${esc(g?.instruments)}"></label><label>Anything else? (optional)<input name="note" maxlength="300" value="${esc(g?.note)}"></label><button>${g?'Save changes':'Save RSVP'}</button></form></section><section class="panel"><h2>Who's coming? · ${state.guests.filter(x=>x.rsvp==='yes').length} confirmed</h2>${state.guests.map(x=>`<div class="entry"><div class="row spread"><strong>${esc(x.name)}</strong>${localProfiles.some(p=>p.id===x.id)?`<button type="button" class="secondary small" data-edit-person="${x.id}">Edit name / RSVP</button>`:''}<span class="pill">${esc(x.rsvp)}</span></div><div>${esc(x.instruments||'Listening & enjoying')}</div><small>${esc(x.note)}</small></div>`).join('')||'<p>No RSVPs yet.</p>'}</section>`;}
 if(tab==='Songs'){const count=s=>state.votes.filter(v=>v.song_id===s.id).length;root.innerHTML=`<section class="panel"><h2>Suggest a song</h2><form data-action="song"><div class="columns"><label>Song<input name="title" required maxlength="120"></label><label>Artist<input name="artist" maxlength="120"></label><label>Key<input name="key" placeholder="e.g. E♭" maxlength="30"></label><label>Chart or recording URL<input type="url" name="link" maxlength="500"></label></div><label>Notes<input name="note" maxlength="300" placeholder="Version, tempo, arrangement..."></label><button>Add song</button></form></section><h2>Set list</h2>${[...state.songs].sort((a,b)=>count(b)-count(a)).map(s=>{const voted=state.votes.some(v=>v.song_id===s.id&&v.guest_id===guestId);const parts=state.parts.filter(p=>p.song_id===s.id);return `<article class="song"><div class="row spread"><div><h3>${esc(s.title)}</h3><div class="muted">${esc(s.artist)} ${s.musical_key?' · '+esc(s.musical_key):''}</div></div><div class="row song-actions"><button type="button" class="secondary" data-edit-song="${s.id}">Edit song</button><button class="${voted?'selected':'secondary'}" data-vote="${s.id}" data-active="${!voted}" aria-pressed="${voted}">♥ ${count(s)}</button></div></div><small>Suggested by ${esc(s.suggested_by)}</small><p>${esc(s.note)} ${link(s.link)?`<a target="_blank" rel="noopener noreferrer" href="${link(s.link)}">Chart / recording ↗</a>`:''}</p><div class="row">${parts.map(p=>`<span class="pill">${esc(p.guest_name)} · ${esc(p.instrument)}${p.guest_id===guestId?` <button class="secondary" aria-label="Remove part" data-part="${s.id}" data-instrument="${esc(p.instrument)}">×</button>`:''}</span>`).join('')||'<small>No players signed up yet.</small>'}</div><form data-action="part" data-song="${s.id}" class="row"><label>Play this song<select name="instrument">${['Guitar','Bass','Drums','Keys','Saxophone','Trumpet','Trombone','Vocals','Percussion','Other'].map(x=>`<option>${x}</option>`).join('')}</select></label><button class="secondary">Sign up</button></form></article>`;}).join('')||'<p>No songs yet. Get us started!</p>'}`;}
 if(tab==='Equipment'){root.innerHTML=`<section class="panel"><h2>What are you bringing?</h2><form data-action="gear"><label>Equipment<input name="name" required maxlength="100" placeholder="Bass amp, mic stand, drum kit…"></label><label>Notes<input name="note" maxlength="300"></label><button>Add equipment</button></form></section><section class="panel"><h2>Gear list</h2>${state.gear.map(x=>`<div class="entry"><div class="row spread"><b>${esc(x.name)}</b>${x.guest_id===guestId?`<button class="secondary" data-remove="${x.id}">Remove</button>`:''}</div><small>${esc(x.guest_name)} · ${esc(x.note)}</small></div>`).join('')||'<p>No gear listed yet.</p>'}</section>`;}
 if(tab==='Food & drinks'){root.innerHTML=`<section class="panel"><h2>Food &amp; drinks</h2><p>${esc(state.event.menu||"Your hosts will provide food.")}</p><p>Bring absolutely nothing if you like! Drinks, desserts, snacks or anything else are welcome, but completely optional.</p><form data-action="food"><label>What are you bringing?<input name="name" required maxlength="100" placeholder="Dessert, wine, sparkling water…"></label><label>Details (optional)<input name="note" maxlength="300" placeholder="Quantity, dietary notes…"></label><button>Add to food list</button></form></section><section class="panel"><h2>Contributions</h2>${state.food.map(x=>`<div class="entry"><div class="row spread"><b>${esc(x.name)}</b>${x.guest_id===guestId?`<button class="secondary" data-food-remove="${x.id}">Remove</button>`:''}</div><small>${esc(x.guest_name)} · ${esc(x.note)}</small></div>`).join('')||'<p>No contributions listed yet. There’s no obligation to bring anything!</p>'}</section>`;}
 if(tab==='Ask JamBot'){root.innerHTML=`<section class="panel"><h2>Ask JamBot</h2><p>Ask about the set list, who is coming or what's missing. JamBot can suggest adding a song, food, gear or a part; you approve changes before saving. You can also tell JamBot what is not working or what could be better.</p><p class="muted">Your question and relevant party entries are sent to Cloudflare Workers AI. Don't enter sensitive information.</p><form data-action="assistant"><label>Your question<textarea name="question" maxlength="500" required placeholder="Who is bringing a bass? Or add cookies to the food list."></textarea></label><button>Ask JamBot</button></form><div id="assistant-result"></div></section><section class="panel"><h2>App feedback</h2><p>Something confusing or broken? Send a private report to the hosts. No RSVP needed.</p><form data-action="feedback"><label>Type<select name="category"><option value="bug">Something not working</option><option value="suggestion">Suggestion</option><option value="general">Other feedback</option></select></label><label>What happened or what would you improve?<textarea name="body" required maxlength="1000" placeholder="Describe the problem or idea…"></textarea></label><button>Send feedback</button><p id="feedback-status" role="status"></p></form></section>`;showAssistant();}
 if(tab==='Chat'){root.innerHTML=`<section class="panel"><h2>Jam chat</h2><p class="muted">Coordinate arrangements, gear and anything else.</p><div class="chat" id="messages">${state.messages.map(m=>`<div class="entry"><b>${esc(m.guest_name)}</b> <small>${esc(m.created_at)} UTC</small><div class="message">${esc(m.body)}</div></div>`).join('')||'<p>No messages yet. Say hello!</p>'}</div><form data-action="message"><label>Message<textarea name="body" required maxlength="500"></textarea></label><button>Send</button></form></section>`;const c=$('#messages');c.scrollTop=c.scrollHeight;}
}
function showAssistant(){const el=$('#assistant-result');if(!el||!assistantResult)return;el.innerHTML='<div class="entry message"><b>JamBot</b><p>'+esc(assistantResult.answer)+'</p>'+(assistantResult.proposal?'<p><b>Proposed change:</b> '+esc(JSON.stringify(assistantResult.proposal.data))+'</p><button data-confirm-agent>Confirm and save</button>':'')+'</div>';}
async function askAssistant(question){if(busy)return;busy=true;try{assistantResult=await api('assistant',{question});showAssistant();notify();}catch(e){notify(e.message,true);}finally{busy=false;}}
async function confirmAssistant(){if(!assistantResult?.proposal||busy)return;if(!me()&&assistantResult.proposal.action!=='feedback'){notify('Add your name in Musicians before confirming.',true);return;}busy=true;try{const {action,data}=assistantResult.proposal;await api(action,data);assistantResult={answer:action==='feedback'?'Thanks! Your feedback was sent privately to the hosts.':'Saved your change.',proposal:null};await load();notify('Saved.');}catch(e){notify(e.message,true);}finally{busy=false;}}
async function mutate(path,body){if(busy)return;if(path!=='guest'&&!me()){notify('Add your name under Musicians to make changes.',true);return;}busy=true;try{await api(path,body);if(path==='guest')rememberProfile();await load();notify('Saved.');}catch(e){notify(e.message,true);}finally{busy=false;}}
$('#login-form').addEventListener('submit',async e=>{e.preventDefault();code=formData(e.target).code.trim();try{await load(false);writeStorage('sessionStorage','jam.code',code);tab='Musicians';render();notify();}catch(err){notify(err.message,true);}});
$('#logout').onclick=()=>{if(editingCopy)return;$('#copy-open').hidden=true;$('#guest-rename-open').hidden=true;$('#feedback-open').hidden=true;removeStorage('sessionStorage','jam.code');removeStorage('localStorage','jam.homeCode');inviteUrl.searchParams.delete('invite');history.replaceState(null,'',inviteUrl.pathname+inviteUrl.search);code='';state=null;galleryLoaded=false;galleryUrls.forEach(URL.revokeObjectURL);galleryUrls=[];$('#gallery-track').replaceChildren();$('#gallery').hidden=true;document.body.classList.remove('invited','theme-fillmore');$('#hero-first').textContent='Jam';$('#hero-second').textContent='together.';$('#hero-year').hidden=true;$('#hero-kicker').textContent='MAKE MUSIC. MAKE IT TOGETHER.';$('#app').hidden=true;$('#login').hidden=false;$('#login-form').reset();notify();};
$('#app').addEventListener('click',e=>{const b=e.target.closest('button');if(!b||editingCopy)return;if(b.hasAttribute('data-confirm-agent')){confirmAssistant();return;}if(b.dataset.tab){tab=b.dataset.tab;render();notify();if(b.id==='rsvp-cta'||b.id==='potluck-cta'||b.closest('#guest-notice')){root.scrollIntoView({behavior:'smooth',block:'start'});if(tab==='Musicians')root.querySelector('input[name=name]')?.focus({preventScroll:true});}}if(b.id==='add-person'){startPerson();return;}if(b.dataset.editPerson){tab='Musicians';chooseProfile(b.dataset.editPerson).then(()=>root.querySelector('input[name=name]')?.focus());return;}if(b.dataset.editSong){openSongEdit(Number(b.dataset.editSong));return;}if(b.dataset.vote)mutate('vote',{songId:Number(b.dataset.vote),active:b.dataset.active==='true'});if(b.dataset.part)mutate('part',{songId:Number(b.dataset.part),instrument:b.dataset.instrument,active:false});if(b.dataset.foodRemove)mutate('remove-food',{id:Number(b.dataset.foodRemove)});if(b.dataset.remove)mutate('remove-gear',{id:Number(b.dataset.remove)});});
$('#profile-controls').addEventListener('change',e=>{if(e.target.id==='profile-choice'&&e.target.value)chooseProfile(e.target.value);});
root.addEventListener('submit',e=>{e.preventDefault();const f=e.target,b=formData(f),a=f.dataset.action;if(a==='assistant'){askAssistant(b.question);return;}if(a==='feedback'){submitFeedback(f,b);return;}if(a==='part')Object.assign(b,{songId:Number(f.dataset.song),active:true});mutate(a,b);});
setInterval(async()=>{if(!code||!state||busy||editingCopy||document.hidden||root.contains(document.activeElement))return;try{const before=JSON.stringify(state);await load(false);if(before!==JSON.stringify(state))render();}catch(e){notify(e.message,true);}},30000);
if(code)load().catch(()=>{document.documentElement.classList.remove('invite-loading');$('#login').hidden=false;removeStorage('sessionStorage','jam.code');removeStorage('localStorage','jam.homeCode');code='';notify('Please enter your invitation code again.',true);});

async function loadGallery(){
 const access=code;const data=await api('gallery');if(access!==code||!state)return;
 const track=$('#gallery-track');const prior=new Map([...track.children].map(el=>[Number(el.dataset.id),el]));
 for(const {id} of data.photos){
  if(prior.has(id))continue;
  const figure=document.createElement('figure');figure.dataset.id=id;figure.className='gallery-slide';
  const img=document.createElement('img');img.alt='Party gallery photo';img.loading='lazy';img.decoding='async';figure.append(img);track.append(figure);
  try{const res=await fetch('/api/gallery/photo/'+id,{headers:{'x-party-code':access}});if(!res.ok)throw Error('Photo unavailable');const blob=await res.blob();if(access!==code||!state)return;const url=URL.createObjectURL(blob);galleryUrls.push(url);img.src=url;}catch{figure.remove();}
 }
 $('#gallery').hidden=false;$('#gallery-count').textContent=data.photos.length?data.photos.length+' photos · swipe to see more':'More photos coming soon.';
}
$('#gallery-prev').onclick=()=>$('#gallery-track').scrollBy({left:-Math.max(200,$('#gallery-track').clientWidth*.75),behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
$('#gallery-next').onclick=()=>$('#gallery-track').scrollBy({left:Math.max(200,$('#gallery-track').clientWidth*.75),behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
$('#gallery-upload').addEventListener('submit',async e=>{
 e.preventDefault();const f=e.target,admin=f.elements.admin.value,files=[...f.elements.photos.files],out=$('#gallery-status');const button=f.querySelector('button');button.disabled=true;
 let count=0;try{for(const file of files){if(file.size>1500000)throw Error(file.name+' exceeds 1.5 MB.');const res=await fetch('/api/gallery/upload',{method:'POST',headers:{'x-party-code':code,'x-gallery-admin':admin,'content-type':'application/octet-stream'},body:file});const result=await res.json();if(!res.ok)throw Error(result.error||'Upload failed.');count++;out.textContent=count+' of '+files.length+' photos uploaded.';}f.reset();await loadGallery();out.textContent='Photos added.';}catch(err){out.textContent=err.message;await loadGallery().catch(()=>{});}finally{button.disabled=false;}
});

const editableCopy={headline:'hero-second',year:'hero-year',title:'event-title',date:'event-date',time:'event-time',location:'event-location',hosts:'event-hosts',guestNote:'event-note',pool:'event-pool',menu:'potluck-text',genres:'event-genres'};
async function hostCopy(admin,body){
 const r=await fetch('/api/host/copy',{method:body?'POST':'GET',headers:{'x-party-code':code,'x-gallery-admin':admin,'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
 const data=await r.json();if(!r.ok)throw Error(data.error||'Could not update invitation.');return data;
}
$('#copy-open').onclick=()=>{if(!state||editingCopy)return;$('#copy-login').reset();$('#copy-login-status').textContent='';$('#copy-dialog').showModal();};
$('#copy-close').onclick=()=>$('#copy-dialog').close();
$('#copy-login').onsubmit=async e=>{
 e.preventDefault();const f=e.target,admin=f.elements.admin.value,button=f.querySelector('button');button.disabled=true;
 try{
  const data=await hostCopy(admin);copyAdmin=admin;copyVersion=data.version;copyOriginal=data.event;editingCopy=true;
  $('#copy-dialog').close();f.reset();document.body.classList.add('editing-copy');$('#copy-toolbar').hidden=false;$('#copy-status').textContent='';
  $('#pool-note').hidden=false;$('#potluck-summary').hidden=false;
  for(const [key,id] of Object.entries(editableCopy)){
   const el=$('#'+id);el.hidden=false;el.textContent=key==='genres'?(data.event.genres||[]).join(', '):data.event[key]||'';
   el.setAttribute('contenteditable','plaintext-only');el.setAttribute('role','textbox');el.setAttribute('aria-label',key==='genres'?'Genres, separated by commas':key);el.dataset.placeholder=key;el.spellcheck=true;
  }
  window.scrollTo({top:0,behavior:'instant'});$('#event-title').focus({preventScroll:true});
 }catch(err){$('#copy-login-status').textContent=err.message;}finally{button.disabled=false;}
};
function endCopy(){
 editingCopy=false;copyAdmin='';copyOriginal={};document.body.classList.remove('editing-copy');$('#copy-toolbar').hidden=true;
 for(const id of Object.values(editableCopy)){const el=$('#'+id);el.removeAttribute('contenteditable');el.removeAttribute('role');el.removeAttribute('aria-label');delete el.dataset.placeholder;}
 render();
}
$('#copy-cancel').onclick=()=>{endCopy();load().catch(()=>{});};
$('#copy-save').onclick=async()=>{
 if(!editingCopy)return;
 const button=$('#copy-save');button.disabled=true;$('#copy-cancel').disabled=true;
 const copy={};
 for(const [key,id] of Object.entries(editableCopy)){
  const value=$('#'+id).innerText.trim();const next=key==='genres'?value.split(',').map(v=>v.trim()).filter(Boolean):value;
  if(JSON.stringify(next)!==JSON.stringify(copyOriginal[key]))copy[key]=next;
 }
 try{
  if(Object.keys(copy).length)await hostCopy(copyAdmin,{version:copyVersion,copy});
  state.event={...state.event,...copy};endCopy();notify('Invitation saved.');await load();
 }catch(err){$('#copy-status').textContent=err.message;}finally{button.disabled=false;$('#copy-cancel').disabled=false;}
};


// Reconstruct the private invite URL after the access fragment was removed.
$('#share-invite').onclick=()=>{
 if(!code||!state||editingCopy)return;
 const url=new URL(location.pathname,location.origin);
 // Fresh preview URL for messengers that cached the previous page title.
 url.searchParams.set('preview','3');
 url.searchParams.set('invite',code);
 $('#share-url').value=url.href;
 $('#share-native').hidden=typeof navigator.share!=='function';
 $('#share-status').textContent='';
 $('#share-dialog').showModal();
};
$('#share-close').onclick=()=>$('#share-dialog').close();
$('#share-dialog').addEventListener('close',()=>{$('#share-url').value='';});
$('#share-copy').onclick=async()=>{
 const field=$('#share-url');
 try{await navigator.clipboard.writeText(field.value);$('#share-status').textContent='Invitation link copied!';}
 catch{field.focus();field.select();let copied=false;try{copied=document.execCommand('copy');}catch{}$('#share-status').textContent=copied?'Invitation link copied!':'Link selected. Copy it using your device’s copy command.';}
};
$('#share-native').onclick=async()=>{
 try{await navigator.share({title:state.event.title,url:$('#share-url').value});$('#share-status').textContent='Share menu completed.';}
 catch(err){if(err.name!=='AbortError')$('#share-status').textContent='Use Copy link to share the invitation.';}
};


let editingSongId=null;
function openSongEdit(songId){
 if(busy)return;
 const song=state.songs.find(s=>s.id===songId);if(!song)return;
 editingSongId=songId;
 const f=$('#song-edit-form');
 for(const [field,value] of Object.entries({title:song.title,artist:song.artist,key:song.musical_key,link:song.link,note:song.note}))f.elements[field].value=value||'';
 $('#song-edit-status').textContent='';
 $('#song-edit-dialog').showModal();
}
$('#song-edit-cancel').onclick=()=>$('#song-edit-dialog').close();
$('#song-edit-dialog').addEventListener('close',()=>{editingSongId=null;$('#song-edit-form').reset();});
$('#song-edit-form').onsubmit=async e=>{
 e.preventDefault();if(busy||editingSongId===null)return;
 const f=e.target,save=f.querySelector('button[type=submit]');busy=true;save.disabled=true;$('#song-edit-cancel').disabled=true;
 try{await api('edit-song',{...formData(f),songId:editingSongId});$('#song-edit-dialog').close();await load();notify('Song updated.');}
 catch(err){$('#song-edit-status').textContent=err.message;}
 finally{busy=false;save.disabled=false;$('#song-edit-cancel').disabled=false;}
};


async function submitFeedback(form,body){
 if(busy)return;busy=true;const button=form.querySelector('button');button.disabled=true;
 try{await api('feedback',body);form.reset();$('#feedback-status').textContent='Thank you! Your feedback was sent privately to the hosts.';}
 catch(err){$('#feedback-status').textContent=err.message;}
 finally{busy=false;button.disabled=false;}
}

$('#feedback-open').onclick=()=>{if(!state||editingCopy)return;tab='Ask JamBot';render();root.querySelector('form[data-action=feedback]').scrollIntoView({behavior:'smooth',block:'start'});};


let renameGuests=[];
const renameForm=$('#guest-rename-form');
function fillRenameName(){
 const guest=renameGuests.find(g=>g.id===renameForm.elements.guestId.value);
 renameForm.elements.name.value=guest?.name||'';
 $('#guest-rename-status').textContent='';
}
$('#guest-rename-open').onclick=()=>{
 if(!state||busy||editingCopy)return;
 renameGuests=state.guests.map(g=>({id:g.id,name:g.name}));
 renameForm.reset();
 renameForm.elements.guestId.replaceChildren(...renameGuests.map(g=>{const option=document.createElement('option');option.value=g.id;option.textContent=g.name;return option;}));
 fillRenameName();$('#guest-rename-dialog').showModal();
};
renameForm.elements.guestId.onchange=fillRenameName;
$('#guest-rename-cancel').onclick=()=>$('#guest-rename-dialog').close();
$('#guest-rename-dialog').addEventListener('close',()=>{renameForm.reset();renameGuests=[];});
renameForm.onsubmit=async e=>{
 e.preventDefault();if(busy)return;
 const fields=formData(renameForm),guest=renameGuests.find(g=>g.id===fields.guestId);if(!guest)return;
 const button=renameForm.querySelector('button[type=submit]');busy=true;button.disabled=true;
 try{
  const response=await fetch('/api/host/rename-guest',{method:'POST',headers:{'x-party-code':code,'x-gallery-admin':fields.admin,'content-type':'application/json'},body:JSON.stringify({guestId:guest.id,expectedName:guest.name,name:fields.name})});
  const result=await response.json();if(!response.ok)throw Error(result.error||'Could not rename guest.');
  $('#guest-rename-dialog').close();await load();notify('Guest name updated throughout the app.');
 }catch(err){$('#guest-rename-status').textContent=err.message;}
 finally{busy=false;button.disabled=false;}
};
