// Shared storage adapter: Durable Objects use synchronous SQLite cursors.
export function partyStore(sql) {
 return {prepare(query){return {bind(...params){return {
  all:async()=>({results:sql.exec(query,...params).toArray()}),
  first:async()=>sql.exec(query,...params).toArray()[0]??null,
  run:async()=>{const cursor=sql.exec(query,...params);cursor.toArray();return {success:true};}
 };}};}};
}
