import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('stylesheet remains CSS and contains all invite themes',()=>{
 const css=readFileSync(new URL('../public/style.css',import.meta.url),'utf8');
 assert.ok(css.startsWith(':root{'));
 assert.ok(css.includes('.theme-fillmore header'));
 assert.ok(css.includes('.gallery-slide img'));
 assert.ok(!css.includes('const $=s=>document.querySelector'));
});
