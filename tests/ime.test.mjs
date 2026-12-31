import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {mountEditor} from '../dist/editor.js';
import {renderManuscript} from '../dist/manuscript.js';

test('paste, compose at the first character, then edit source and title without intermediate saves',async t=>{
 const dom=new JSDOM('<main></main>');
 const w=dom.window,root=w.document.querySelector('main');
 const globals={document:w.document,getSelection:()=>w.getSelection(),AbortController:w.AbortController,Worker:class{
  postMessage({id,text}){this.onmessage({data:{id,result:renderManuscript(text,[],[])}})}
 }};
 for(const [key,value] of Object.entries(globals)){
  const before=globalThis[key];globalThis[key]=value;
  t.after(()=>{if(before===undefined)delete globalThis[key];else globalThis[key]=before});
 }
 const $=selector=>root.querySelector(selector),c={title:'1화',text:'',id:'c'},saves=[];
 mountEditor(root,{title:'책',id:'b'},c,{changed:()=>saves.push(c.text),toast:assert.fail});
 await new Promise(resolve=>setImmediate(resolve));
 const native=$('#source-manuscript');
 assert.equal(native.hidden,false);
 for(const prefix of ['','봄']){
  native.dispatchEvent(new w.CompositionEvent('compositionstart'));
  for(const part of ['ㅂ','보','봄']){
   native.value=prefix+part;native.dispatchEvent(new w.InputEvent('input',{isComposing:true}));
   assert.equal(c.text,prefix);
  }
  native.dispatchEvent(new w.CompositionEvent('compositionend',{data:'봄'}));
 }
 assert.equal(c.text,'봄봄');
 assert.deepEqual(saves,['봄','봄봄']);
 $('#mode-rich').click();
 await new Promise(resolve=>setImmediate(resolve));
 const rich=$('#rich-manuscript');
 assert.equal(rich.textContent,'봄봄');
 saves.length=0;
 assert.equal(rich.querySelector('button'),null);
 const input=(field,isComposing=false)=>field.dispatchEvent(new w.InputEvent('input',{isComposing}));
 w.document.execCommand=(cmd,ui,value)=>{
  assert.equal(cmd,'insertText');
  rich.innerHTML='<p>'+value+'</p><p>끝</p>';input(rich);return true;
 };
 const paste=new w.Event('paste',{cancelable:true});
 paste.clipboardData={getData:()=> '본문'};
 rich.dispatchEvent(paste);
 assert.deepEqual(saves,['본문\n\n끝']);
 const first=rich.firstChild.firstChild;
 async function compose(field,write){
  const n=saves.length;
  field.dispatchEvent(new w.CompositionEvent('compositionstart'));
  for(const part of ['ㅎ','하','한']){write(part);input(field,true)}
  input(field,false);
  await new Promise(resolve=>setTimeout(resolve,650));
  assert.equal(saves.length,n);
  field.dispatchEvent(new w.CompositionEvent('compositionend',{data:'한'}));
  input(field);
  assert.equal(saves.length,n+1);
 }
 await compose(rich,v=>first.data=v+'본문');
 assert.equal(rich.firstChild.firstChild,first);
 assert.equal(c.text,'한본문\n\n끝');
 rich.firstChild.dispatchEvent(new w.MouseEvent('click',{bubbles:true}));
 $('.block-handle').click();$('#block-down').click();
 assert.equal(c.text,'끝\n\n한본문');
 $('#mode-source').click();
 const src=$('#source-manuscript');
 await compose(src,v=>src.value=v+'글');
 assert.equal(c.text,'한글');
 await compose($('#chapter-title'),v=>$('#chapter-title').value=v+'글 제목');
 assert.equal(c.title,'한글 제목');
 dom.window.close();
});

test('copy shelf preserves previous notes, raw paragraph breaks and separate accounts',async t=>{
 const {mountPractice,references}=await import('../dist/practice.js');
 const dom=new JSDOM('<main></main>',{url:'https://galpi.test'}),w=dom.window;
 const root=w.document.querySelector('main'),q=s=>root.querySelector(s);
 w.scrollTo=()=>{};
 for(const [k,v] of Object.entries({window:w,localStorage:w.localStorage})){
  const old=globalThis[k];globalThis[k]=v;
  t.after(()=>{if(old===undefined)delete globalThis[k];else globalThis[k]=old});
 }
 w.localStorage.setItem('galpi-practice-v2-a',JSON.stringify({history:[{text:'예전 글',title:'연습'}]}));
 const open=()=>mountPractice(root,{owner:'a',toast:assert.fail});
 open();q('#new-copy').click();
 const body='한 문장.\n\n다음 문단. <script>';
 const text=q('textarea');text.value=body;text.dispatchEvent(new w.Event('input'));
 open();q('[data-note]').click();assert.equal(q('textarea').value,body);
 assert.equal(references('a')[1].text,'예전 글');assert.deepEqual(references('b'),[]);
 dom.window.close();
});
