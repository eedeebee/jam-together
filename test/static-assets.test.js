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
test('mobile tabs wrap, and the invite shell has explicit release URLs',()=>{
 const css=readFileSync(new URL('../public/style.css',import.meta.url),'utf8');
 const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
 const js=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 assert.match(css,/#tabs\{display:flex;flex-wrap:wrap;overflow:visible/);
 assert.match(html,/style\.css\?v=10/);
 assert.match(html,/app\.js\?v=10/);
 assert.match(js,/url\.searchParams\.set\('preview','3'\)/);
});
test('shared links survive messenger fragment removal and strip the access code after use',()=>{
 const js=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 assert.match(js,/inviteUrl\.searchParams\.get\('invite'\)/);
 assert.match(js,/url\.searchParams\.set\('invite',code\)/);
 assert.match(js,/inviteUrl\.searchParams\.delete\('invite'\)/);
});

test('people and RSVP is the first and default tab',()=>{
 const js=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 assert.match(js,/const tabs=\['Musicians','Songs'/);
 assert.match(js,/state=null,tab='Musicians'/);
});

test('home-screen links retain the invite code only on explicit opt-in',()=>{
 const js=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 assert.match(js,/const homeLink=inviteUrl\.searchParams\.get\('home'\)==='1'/);
 assert.match(js,/if\(homeLink\)inviteUrl\.searchParams\.set\('invite',invite\);else inviteUrl\.searchParams\.delete\('invite'\)/);
 assert.match(js,/if\(homeMode\)writeStorage\('localStorage','jam.homeCode',code\)/);
});
