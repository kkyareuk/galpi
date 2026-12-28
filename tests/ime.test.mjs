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
 const rich=$('#rich-manuscript');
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
