// Event information is independent of the app. Configure PARTY_DETAILS at runtime.
export function eventDetails(env){
 let source={};try{source=JSON.parse(env.PARTY_DETAILS||'{}')||{};}catch{}
 const string=(key,fallback='')=>typeof source[key]==='string'?source[key].slice(0,500):fallback;
 const id=string('id','default-party');
 return {theme:source.theme==='fillmore'?'fillmore':'default',headline:string('headline'),year:string('year'),seasonal:source.seasonal===true,potluck:source.potluck===true,id:/^[a-z0-9-]{1,64}$/.test(id)?id:'default-party',title:string('title','Your jam session'),date:string('date'),time:string('time'),location:string('location'),hosts:string('hosts'),music:string('music'),guestNote:string('guestNote'),pool:string('pool'),menu:string('menu'),genres:Array.isArray(source.genres)?source.genres.filter(x=>typeof x==='string').slice(0,8).map(x=>x.slice(0,35)):[]};
}

// Only invitation text can be changed by hosts, never event identity or access.
export const copyFields=['headline','year','title','date','time','location','hosts','guestNote','pool','menu','genres'];
export function validateCopy(input){
 if(!input||typeof input!=='object'||Array.isArray(input))throw Error('Invalid invitation text.');
 const copy={};
 for(const [key,value] of Object.entries(input)){
  if(!copyFields.includes(key))throw Error('Unknown invitation field.');
  if(key==='genres'){
   if(!Array.isArray(value)||value.length>8||value.some(v=>typeof v!=='string'||v.length>35))throw Error('Use up to eight genres, 35 characters each.');
   copy[key]=value.map(v=>v.trim()).filter(Boolean);
  }else{
   if(typeof value!=='string'||value.length>500||(key==='title'&&!value.trim()))throw Error('Invalid or overly long invitation text.');
   copy[key]=value.trim();
  }
 }
 return copy;
}
