import test from 'node:test';
import assert from 'node:assert/strict';
import {validateCopy,eventDetails} from '../src/event.js';
test('host copy accepts text fields only and preserves event configuration',()=>{
 assert.deepEqual(validateCopy({title:' New title ',genres:[' Blues ','Rock']}),{title:'New title',genres:['Blues','Rock']});
 for(const bad of [{id:'other'},{whatsapp:'anything'},{title:''},{menu:'x'.repeat(501)},{genres:['x'.repeat(36)]}])assert.throws(()=>validateCopy(bad));
 assert.equal(eventDetails({PARTY_DETAILS:JSON.stringify({id:'new-year-2027',...validateCopy({title:'Revised'})})}).id,'new-year-2027');
});
