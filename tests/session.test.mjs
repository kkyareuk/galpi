import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {JSDOM} from 'jsdom';
import {IDBFactory} from 'fake-indexeddb';
import * as appearance from '../dist/appearance.js';
import * as text from '../dist/text-tools.js';
import * as manuscript from '../dist/manuscript.js';
import * as model from '../dist/library-model.js';
import {stepper} from '../dist/editor.js';
const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
async function boot(hash='library'){
 const dom=new JSDOM(fs.readFileSync(new URL('../dist/index.html',import.meta.url),'utf8'),{url:'https://galpi.test/#'+hash,runScripts:'outside-only'}),w=dom.window;
 const idb=new IDBFactory();const db=await new Promise(resolve=>{const r=idb.open('galpi-library',2);r.onupgradeneeded=()=>{r.result.createObjectStore('books',{keyPath:'key'});r.result.createObjectStore('fonts')};r.onsuccess=()=>resolve(r.result)});
 await new Promise(resolve=>{const t=db.transaction('books','readwrite');t.objectStore('books').put({key:'owner:b',owner:'owner',book:{id:'b',title:'저장된 소설',au:'원작',couple:'크로네리',updated:1,chapters:[{id:'c',title:'1화',text:'기기에 보관된 본문',updated:1}]}});t.oncomplete=resolve});db.close();w.localStorage.setItem('galpi-last-owner','owner');
 let authCallback,resolveRemote;const remote=new Promise(resolve=>resolveRemote=resolve);
 const fakeAuth={signOut:async()=>authCallback(null),getAuth:()=>({currentUser:null}),onAuthStateChanged:(_auth,cb)=>authCallback=cb};
 const fakeStore={getFirestore:()=>({}),collection:(_db,...path)=>path.join('/'),getDocs:()=>remote,doc:()=>({}),setDoc:async()=>{}};
 Object.assign(w,text,manuscript,model,{mountEditor:(root,b,c,api)=>{w.editorTest={b,c,api};root.innerHTML='<div id="draft-status"></div>'},indexedDB:idb,structuredClone,scrollTo:()=>{},requestAnimationFrame:fn=>fn(),setupInstall:()=>{},checkForUpdate:()=>{},stepper,bindSteppers:()=>{},setTypography:()=>{},manuscriptJob:async({text})=>'<p>'+text+'</p>',applyPaper:p=>appearance.applyPaper(p,w.document),applyMotion:p=>appearance.applyMotion(p,w.document),normalizeAppearance:appearance.normalizeAppearance,paperPicker:appearance.paperPicker,bindPaperPicker:appearance.bindPaperPicker,__loadFirebase:async path=>path.includes('firebase-app')?{initializeApp:()=>({})}:path.includes('firebase-auth')?fakeAuth:fakeStore});
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true};w.HTMLDialogElement.prototype.close=function(){this.open=false};
 const source=fs.readFileSync(new URL('../dist/app.js',import.meta.url),'utf8').replace(/^import .*;\r?$/gm,'').replaceAll('import(base+','__loadFirebase(base+');
 await w.eval('(async()=>{'+source+'})()');for(let n=0;n<10&&!authCallback;n++)await tick();
 return {w,dom,auth:async user=>{authCallback(user);for(let n=0;n<5;n++)await tick()},remote:async()=>{resolveRemote({docs:[]});for(let n=0;n<8;n++)await tick()}};
}
test('cached account library appears before auth and remains readable when signed out',async()=>{
 const {w,dom,auth}=await boot();assert.match(w.document.querySelector('#app').textContent,/저장된 소설/);
 w.document.querySelector('#new-series').click();assert.match(w.document.querySelector('#modal').textContent,/글을 쓰려면 로그인/);
 await auth(null);assert.equal(w.document.querySelector('#modal').open,true);assert.match(w.document.querySelector('#app').textContent,/저장된 소설/);assert.equal(w.localStorage.getItem('galpi-last-owner'),'owner');assert.ok(!w.document.querySelector('#app').inert);dom.window.close();
});
test('slow cloud fetch never locks reader or replaces the displayed chapter after auth restores',async()=>{
 const {w,dom,auth,remote}=await boot('read/b/c');const reader=w.document.querySelector('.reader');assert.match(reader.textContent,/기기에 보관된 본문/);
 await auth({uid:'owner',displayName:'작성자'});assert.equal(w.document.querySelector('.reader'),reader);assert.ok(!w.document.querySelector('#app').inert);
 await remote();assert.equal(w.document.querySelector('.reader'),reader);dom.window.close();
});
test('authenticated writing does not wait for cloud manuscript downloads',async()=>{
 const {w,dom,auth}=await boot();await auth({uid:'owner',displayName:'작성자'});w.document.querySelector('#new-series').click();const form=w.document.querySelector('#series-form');assert.ok(form);form.elements.title.value='로그인 후 새 글';form.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));for(let n=0;n<10;n++)await tick();assert.match(w.document.querySelector('#app').textContent,/로그인 후 새 글/,JSON.stringify({toast:w.document.querySelector('#toast').textContent,hash:w.location.hash,form:[...new w.FormData(form)]}));assert.match(w.location.hash,/#series\//);dom.window.close();
});


test('explicit logout stops reopening the account library without deleting its saved records',async()=>{
 const {w,dom,auth}=await boot();await auth({uid:'owner',displayName:'작성자'});
 w.document.querySelector('#settings').click();w.document.querySelector('#google-action').click();for(let n=0;n<10;n++)await tick();
 assert.equal(w.localStorage.getItem('galpi-last-owner'),null);assert.doesNotMatch(w.document.querySelector('#app').textContent,/저장된 소설/);
 await auth({uid:'owner',displayName:'작성자'});assert.match(w.document.querySelector('#app').textContent,/저장된 소설/);dom.window.close();
});
test('switching Google accounts cannot carry the previous account library into the new account',async()=>{
 const {w,dom,auth,remote}=await boot();await auth({uid:'owner',displayName:'첫 계정'});await auth({uid:'another',displayName:'다른 계정'});await remote();
 assert.equal(w.localStorage.getItem('galpi-last-owner'),'another');assert.doesNotMatch(w.document.querySelector('#app').textContent,/저장된 소설/);dom.window.close();
});


test('new chapter remains a recoverable draft until explicitly published',async()=>{
 const {w,dom,auth}=await boot('series/b');await auth({uid:'owner',displayName:'작성자'});
 w.document.querySelector('#add-chapter').click();for(let n=0;n<12;n++)await tick();
 const {b,c,api}=w.editorTest;assert.equal(c.draft,true);c.text='봄봄';await api.saveState(true);
 const saved=await new Promise((resolve,reject)=>{
  const request=w.indexedDB.open('galpi-library',2);
  request.onsuccess=()=>{const db=request.result,r=db.transaction('books').objectStore('books').get('owner:b');
   r.onsuccess=()=>{resolve(r.result.book.chapters.find(ch=>ch.id===c.id));db.close()};r.onerror=()=>reject(r.error)};
 });
 assert.equal(saved.text,'봄봄');
 w.location.hash='series/b';for(let n=0;n<8;n++)await tick();assert.match(w.document.querySelector('#app').textContent,/임시저장/);
 w.location.hash='read/b/c';for(let n=0;n<8;n++)await tick();assert.doesNotMatch(w.document.querySelector('.reader-toc').textContent,/2화/);
 w.location.hash='edit/b/'+c.id;for(let n=0;n<8;n++)await tick();assert.equal(w.editorTest.c.text,'봄봄');
 assert.equal(await w.editorTest.api.saveState(false),true);
 w.location.hash='read/b/c';for(let n=0;n<8;n++)await tick();assert.match(w.document.querySelector('.reader-toc').textContent,/2화/);dom.window.close();
});

test('only explicit continue restores a saved scroll position after manuscript rendering',async()=>{
 const {w,dom}=await boot();
 try{
  const positions=[];
  w.scrollTo=(_,y)=>positions.push(y);
  w.localStorage.setItem('galpi-position-owner-b/c','1790');
  const go=async action=>{positions.length=0;action();for(let i=0;i<8;i++)await tick()};
  await go(()=>w.location.hash='read/b/c');
  assert.ok(w.document.querySelector('.reader-text').textContent.includes('본문'));
  assert.equal(positions.at(-1),0);
  await go(()=>w.location.hash='library');
  await go(()=>w.document.querySelector('#continue-read').click());
  assert.equal(positions.at(-1),1790);
  await go(()=>w.location.hash='series/b');
  await go(()=>w.document.querySelector('[data-read]').click());
  assert.equal(positions.at(-1),0);
 }finally{dom.window.close()}
});

test('pair navigation and rating survive reopening the book',async()=>{
 const {w,dom,auth,remote}=await boot('worlds');await auth({uid:'owner'});await remote();
 const $=s=>w.document.querySelector(s);
 const settle=async()=>{for(let i=0;i<9;i++)await tick()};
 assert.equal($('[data-couple]').dataset.couple,'크로네리');
 $('[data-couple]').click();await settle();
 assert.equal($('#sort').value,'rating');
 $('.book-card').click();await settle();
 $('[data-score="4"]').click();await settle();
 assert.equal($('#vote'),null);
 w.location.hash='library';await settle();
 assert.match($('.numbers').textContent,/★ 4.*♥ 0/);
 $('.book-card').click();await settle();
 assert.equal($('[data-score="4"]').getAttribute('aria-pressed'),'true');
 dom.window.close();
});
test('Korean midnight, daily vote guard and independent shelf ordering',()=>{
 const b={title:'가',score:3,shelfOrder:0},a={title:'나',score:5,shelfOrder:1};
 const day=model.voteDay(new Date('2026-12-28T14:59:59Z'));
 assert.equal(model.voteOnce(b,day),true);assert.equal(model.voteOnce(b,day),false);
 assert.equal(model.voteOnce(b,model.voteDay(new Date('2026-12-28T15:00:00Z'))),true);
 assert.equal(b.votes,2);
 for(const [mode,first] of [['rating',a],['manual',b],['votes',b]])assert.equal(model.rankBooks([a,b],mode)[0],first);
});

test('cover gallery preserves the original until saving, and lists 108 choices with stable IDs',async()=>{
 const {w,dom,auth,remote}=await boot('series/b');await auth({uid:'owner'});await remote();
 const $=s=>w.document.querySelector(s);
 $('#edit-series').click();
 assert.ok([...w.document.querySelectorAll('[data-tag]')].some(tag=>tag.textContent==='베단'));
 $('#browse-jackets').click();
 assert.equal(w.document.querySelectorAll('[data-jacket]').length,108);
 for(const [id,title] of Object.entries({'kuro-56': '검지만 한 네리네', 'kuro-57': '벽난로 앞의 입맞춤', 'kuro-58': '새로 온 사모님', 'kuro-59':'독립운동가와 백작 영애','kuro-60':'양반과 노비','kuro-61':'잿빛 새벽', 'bedan-4': '천막 속 체스', 'bedan-5': '가면무도회의 왈츠', 'bedan-6': '소나기를 피하는 법', 'bedan-7': '새벽의 외투', 'ether-11': '누아르의 두 킬러', 'ether-12': '교수와 회장', 'ether-13': '대천사와 악마', 'ether-14': '마지막 숨'})){
  assert.equal($('[data-jacket="'+id+'"]').textContent,title);
 }
 for(const [id,title] of Object.entries({'kuro-55':'바닷가의 입맞춤','varis-6':'부채 뒤의 키스','rolan-1':'마탑의 입맞춤','levi-3':'빗속의 키스','ether-10':'예배당의 입맞춤','zen-0':'첫 키스','bedan-0':'철창 너머','bedan-1':'복구 작전 회의','bedan-2':'마법과 검','bedan-3':'발코니의 입맞춤'})){
  assert.equal($('[data-jacket="'+id+'"]').textContent,title);
 }
 assert.match($('[data-jacket="zen-0"]').closest('details').textContent,/젠짒/);
 assert.match($('[data-jacket="bedan-0"]').closest('details').textContent,/베단/);
 assert.match($('[data-jacket="ether-0"]').closest('details').textContent,/엩짒/);
 const cache=fs.readFileSync(new URL("../dist/sw.js",import.meta.url),"utf8");
 for(const id of ['kuro','varis','levi','rolan','ether','zen','bedan']){
  for(let i=0;i<({kuro:62,varis:7,levi:4,rolan:2,ether:15,zen:4,bedan:8})[id];i++){
   const src=$('[data-jacket="'+id+'-'+i+'"] img').getAttribute('src');
   assert.ok(cache.includes(src));
   assert.equal(src,'./covers/'+id+'-'+i+'.jpg');
   assert.ok(fs.statSync(new URL('../dist/'+src,import.meta.url)).size>10000);
  }
 }
 assert.equal($('details[open] [data-jacket]').dataset.jacket,'kuro-61');
 for(const [i,name] of [[6,'아빠를 닮은 아이'],[8,'세이렌'],[10,'고양이손톱'],[11,'담담한 이별'],[13,'바닷가 예식'],[19,'가을의 종이새'],[27,'비 내리는 회랑'],[30,'서명하는 날'],[35,'등불 축제'],[37,'무대 뒤 두 사람'],[38,'첫 자수 수업'],[39,'저편의 수면'],[41,'1920년대의 당구장'],[50,'계획의 신과 바다의 여신'],[44, '마피아의 의뢰와 킬러'],[43, '촬영 사이의 두 사람'],[47, '야간 당번'],[46, '선장과 말단 선원'],[51, '도둑과 안드로이드'],[52, '설원의 비밀요원']]){
  assert.equal($('[data-jacket="kuro-'+i+'"]').textContent,name);
 }
 assert.match($('[data-jacket="kuro-3"]').textContent,/잉크 대소동/);
 assert.match($('[data-jacket="varis-3"]').textContent,/깃펜 장난/);
 assert.match($('[data-jacket="varis-5"]').textContent,/반지의 맹세/);
 $('[data-jacket="varis-2"]').click();
 assert.ok($('#jacket-preview img').src.endsWith('varis-2.jpg'));
 $('#modal').close();$('#edit-series').click();
 assert.equal($('#jacket-preview img'),null);
 $('#browse-jackets').click();$('[data-jacket="levi-1"]').click();
 $('#series-form').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
 for(let n=0;n<10;n++)await tick();
 assert.ok($('.detail img').src.endsWith('levi-1.jpg'));
 dom.window.close();
});

test('light and dark cover palettes use contrasting text and respect the cover hue',()=>{
 const pale=model.bannerPalette([248,227,202,255,240,212,197,255]);
 assert.equal(pale.ink,'#29221f');
 assert.equal(model.bannerPalette([4,20,70,255]).ink,'#fff');
 const rgb=pale.background.match(/\d+/g).map(Number);
 assert.ok(rgb[0]>rgb[2]);
});
test('Galpi keeps the existing install identity and ships all icon files',()=>{
 const manifest=JSON.parse(fs.readFileSync(new URL('../dist/manifest.webmanifest',import.meta.url)));
 assert.equal(manifest.short_name,'갈피');
 assert.equal(manifest.id,'./');
 for(const icon of manifest.icons){
  const png=fs.readFileSync(new URL('../dist/'+icon.src,import.meta.url));
  assert.equal(png.readUInt32BE(16)+'x'+png.readUInt32BE(20),icon.sizes);
 }
});

test('multiple tags, duel, custom shortlist and trash restoration',async()=>{
 const {w,dom,auth,remote}=await boot('series/b');await auth({uid:'owner'});await remote();
 const $=s=>w.document.querySelector(s), $$=s=>w.document.querySelectorAll(s);
 const settle=async()=>{for(let i=0;i<10;i++)await tick()};
 $('#edit-series').click();$('[data-tag="1"]').click();$('#save-series').click();await settle();
 w.location.hash='worlds';await settle();assert.equal($$('[data-couple]').length,2);
 assert.equal($$('.pair-shelf .book-rail .book-card').length,2);
 assert.deepEqual(Array.from($$('.book-rail .rank'),el=>el.textContent),['1','1']);
 $('[data-couple="리바안테"]').click();await settle();assert.ok($('.book-card'));
 for(const title of ['둘','셋']){
  $('#new-series').click();$('#series-form').elements.title.value=title;$('#save-series').click();await settle();
  w.location.hash='library';await settle();
 }
 w.location.hash='vote';await settle();$('#duel-tab').click();assert.equal($$('[data-pick]').length,2);
 $('#choose-pool').click();$('.pool-item input:not(:checked)').click();$('#start-match').click();
 assert.equal($$('[data-pick]').length,3);$('[data-pick]').click();await settle();
 assert.match($('.standings').textContent,/오늘 선택 · 1표/);
 $('#shuffle').click();assert.equal($$('[data-pick]').length,2);
 $('#top-tab').click();assert.equal($$('[data-top]').length,3);
 $$('[data-top]').forEach(el=>el.click());$('#send-three').click();await settle();
 assert.equal($$('.top-results a').length,3);assert.match($('.standings').textContent,/2표/);
 w.location.hash='series/b';await settle();$('[data-delete-chapter]').click();$('#confirm-chapter-delete').click();await settle();
 assert.equal($('.chapter-trash'),null);$('#settings').click();$('#trash').click();$('[data-recover]').click();await settle();
 $('#modal').close();assert.ok($('[data-delete-chapter]'));
 $('[data-delete-chapter]').click();$('#confirm-chapter-delete').click();await settle();
 $('#settings').click();$('#trash').click();$('#purge').click();$('#confirm-purge').click();await settle();
 assert.match($('#modal').textContent,/비어/);$('#modal').close();
 $('#edit-series').click();$('#trash-series').click();$('#confirm-series-delete').click();await settle();
 assert.equal($$('.book-card').length,2);
 $('#settings').click();$('#trash').click();$('[data-recover]').click();await settle();$('#modal').close();
 assert.equal($$('.book-card').length,3);dom.window.close();
});

test('a full round shows every title and TOP 3 persists only three daily votes',async t=>{
 const {w,dom,auth,remote}=await boot();t.after(()=>dom.window.close());
 await auth({uid:'owner'});await remote();
 const $=s=>w.document.querySelector(s),all=s=>Array.from(w.document.querySelectorAll(s));
 const settle=async()=>{for(let i=0;i<10;i++)await tick()};
 for(let i=1;i<6;i++){
  $('#new-series').click();$('#series-form').elements.title.value='작품 '+i;$('#save-series').click();await settle();
  w.location.hash='library';await settle();
 }
 w.location.hash='vote';await settle();
 assert.equal(all('[data-top]').length,6);$('#duel-tab').click();
 const seen=new Set();
 for(let i=0;i<3;i++){
  for(const el of all('[data-pick] strong'))seen.add(el.textContent);
  if(i<2)$('#shuffle').click();
 }
 assert.equal(seen.size,6);
 $('#top-tab').click();const rows=all('[data-top]');
 rows[0].click();rows[1].click();assert.ok($('#send-three').disabled);
 rows[2].click();rows[0].click();assert.ok($('#send-three').disabled);
 rows[3].click();$('#send-three').click();await settle();
 w.location.hash='library';await settle();w.location.hash='vote';await settle();
 assert.equal(all('.standings span').filter(x=>x.textContent.includes('오늘 선택')).length,3);
 assert.equal(all('[data-top]').length,0);
 assert.equal(all('.top-results a').length,3);
 assert.equal($('#send-three'),null);
 $('#duel-tab').click();assert.equal(all('[data-pick]').length,2);
 $('#top-tab').click();assert.equal(all('[data-top]').length,0);
 const RealDate=w.Date;
 w.voteDay=()=>model.voteDay(new w.Date());
 w.Date=class extends RealDate{constructor(...args){super(...(args.length?args:[RealDate.now()+86400000]))}static now(){return RealDate.now()+86400000}};
 w.location.hash='library';await settle();w.location.hash='vote';await settle();
 assert.equal(all('[data-top]').length,6);
 assert.equal(all('.standings span').filter(x=>x.textContent.includes('오늘 선택')).length,0);
});

test('series keywords round trip, filter ranking, search and remove',async()=>{
 const {w,dom,auth,remote}=await boot('series/b');
 try{
  await auth({uid:'owner'});await remote();
  const $=s=>w.document.querySelector(s);
  const settle=async()=>{for(let i=0;i<10;i++)await tick()};
  $('#edit-series').click();
  $('[name=keywords]').value='#재회， #AU #재회 au';
  $('#save-series').click();await settle();
  assert.equal(w.document.querySelectorAll('[data-related]').length,2);
  $('[data-related="재회"]').click();await settle();
  assert.ok($('[data-keyword="재회"][aria-pressed=true]'));
  assert.equal($('.book-rail .rank').textContent,'1');
  $('.book-rail .book-card').click();await settle();$('#edit-series').click();
  assert.equal($('[name=keywords]').value,'#재회 #AU');
  $('[data-word="재회"]').click();$('#save-series').click();await settle();
  assert.equal($('[data-related="재회"]'),null);
  w.location.hash='library';await settle();
  for(const [term,found] of [['#재회',false],['#au',true]]){
   $('#search').value=term;$('#search').dispatchEvent(new w.Event('input'));
   assert.equal(!!$('.book-card'),found);
  }
 }finally{dom.window.close()}
});
