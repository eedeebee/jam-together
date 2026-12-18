// Event information is independent of the app. Configure PARTY_DETAILS at runtime.
export function eventDetails(env){
 let source={};try{source=JSON.parse(env.PARTY_DETAILS||'{}')||{};}catch{}
 const string=(key,fallback='')=>typeof source[key]==='string'?source[key].slice(0,500):fallback;
 const id=string('id','default-party');
 return {theme:source.theme==='fillmore'?'fillmore':'default',headline:string('headline'),year:string('year'),seasonal:source.seasonal===true,potluck:source.potluck===true,id:/^[a-z0-9-]{1,64}$/.test(id)?id:'default-party',title:string('title','Your jam session'),date:string('date'),time:string('time'),location:string('location'),hosts:string('hosts'),music:string('music'),guestNote:string('guestNote'),pool:string('pool'),menu:string('menu'),genres:Array.isArray(source.genres)?source.genres.filter(x=>typeof x==='string').slice(0,8).map(x=>x.slice(0,35)):[]};
}
