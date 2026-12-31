import {selectedEffect,selectionOffsets,restoreSelection} from './editor-selection.js';
import {FONT_PRESETS,EFFECTS,cleanMarks,remapMarks,clearMarks,formatText} from './text-tools.js';
import {normalizePaste,renderManuscript,escapeHTML as esc,typography} from './manuscript.js';
import {serializeEditor} from './rich-editor.js';
import {imageData} from './media.js';
let worker,job=0;const jobs=new Map();
export function manuscriptJob(payload){
 if(!worker){worker=new Worker(new URL('./manuscript-worker.js',import.meta.url),{type:'module'});worker.onmessage=({data})=>{const pending=jobs.get(data.id);if(pending){jobs.delete(data.id);data.error?pending.reject(Error(data.error)):pending.resolve(data.result)}};worker.onerror=()=>{for(const p of jobs.values())p.reject(Error('원고 처리 중 문제가 발생했습니다. 다시 시도해 주세요.'));jobs.clear();worker.terminate();worker=null}}
 return new Promise((resolve,reject)=>{const id=++job;jobs.set(id,{resolve,reject});worker.postMessage({...payload,id},payload.buffer?[payload.buffer]:[])});
}
const fontOptions=key=>Object.entries(FONT_PRESETS).map(([id,f])=>`<option value="${id}" ${key===id?'selected':''}>${f.name}</option>`).join('');
export function stepper(id,label,value,min,max,step,unit=''){return `<label class="number-control"><span>${label}</span><span class="stepper"><button type="button" data-step="${id}" data-delta="-${step}" aria-label="${label} 줄이기">−</button><input id="${id}" aria-label="${label}" type="number" min="${min}" max="${max}" step="${step}" value="${value}"><button type="button" data-step="${id}" data-delta="${step}" aria-label="${label} 늘리기">+</button></span><small>${unit}</small></label>`}
export function bindSteppers(root){root.querySelectorAll('[data-step]').forEach(button=>button.onclick=()=>{const input=root.querySelector('#'+button.dataset.step);input.value=String(Math.max(+input.min,Math.min(+input.max,+(+input.value+ +button.dataset.delta).toFixed(2))));input.dispatchEvent(new Event('change'))})}
export function setTypography(element,settings){const t=typography(settings);element.style.setProperty('--reader-size',t.size+'px');element.style.setProperty('--reader-line',t.line);element.style.setProperty('--reader-letter',t.letter+'px');element.style.setProperty('--paragraph-gap',t.paragraph+'em');element.style.setProperty('--paragraph-indent',t.indent+'em')}
export function mountEditor(root,b,c,{getNotes=()=>[],changed,flush,saveState,toast,openDialog,uploadFont,openSettings}){
 c.marks=cleanMarks(c.marks,c.text.length);c.layout=typography(c.layout);c.font=c.font||'kopub';
 // Plain manuscripts use the browser's native IME and caret. Keep formatted
 // chapters in the visual editor unless the author explicitly chooses source.
 const nativeEntry=()=>c.text.length>60000||(!c.marks.length&&!/(^|\n)(?:#{1,6} |:::|>|[-*+] |\d+\. |---|```)|[*_`]|~~|\]\(/.test(c.text));
 let source=nativeEntry(),range=null,revision=0,composing=null,importing=false;
 const $=s=>root.querySelector(s);
 root.innerHTML=`<div class="writing-bar"><div class="document-top"><a class="back" href="#series/${b.id}">← ${esc(b.title)}</a><span class="save-dot" title="자동 저장"></span><span id="draft-status">${c.draft?'임시저장 원고':'서재에 있는 회차'}</span><button class="btn small" id="compare" aria-pressed="false">필사 대조</button><label class="adult-control"><input id="chapter-adult" type="checkbox" ${c.adult?'checked':''}>19</label><div class="document-actions"><button class="btn small" id="toggle-tools" aria-expanded="true" aria-controls="format-tools">서식 접기</button><a class="btn small" href="#read/${b.id}/${c.id}">미리보기</a><button class="btn small" id="save-now">임시저장</button><button class="btn small primary" id="publish-chapter">${c.draft?"서재에 올리기":"변경 저장"}</button></div></div>
 <div class="document-tools" id="format-tools"><div class="format-toolbar"><div class="primary-tools"><button id="undo-edit" aria-label="실행 취소">↶</button><button id="redo-edit" aria-label="다시 실행">↷</button><span class="toolbar-divider"></span><select id="chapter-font" aria-label="글꼴">${fontOptions(c.font)}</select><button id="own-font" title="폰트 파일 추가">＋ 폰트</button>${stepper('doc-size','크기',c.layout.size,12,36,1,'px')}<span class="toolbar-divider"></span><button data-format="bold" aria-label="굵게"><b>B</b></button><button data-format="italic" aria-label="기울임"><i>I</i></button><button data-format="underline" aria-label="밑줄"><u>U</u></button><button data-format="strike" aria-label="취소선"><s>S</s></button><label class="color-control" title="글자색">A<input type="color" id="text-color" aria-label="글자색" value="#333333"></label><span class="toolbar-divider"></span>${['left','center','right'].map((align,i)=>'<button data-align="'+align+'" aria-label="'+['왼쪽 정렬','가운데 정렬','오른쪽 정렬'][i]+'" title="'+['왼쪽 정렬','가운데 정렬','오른쪽 정렬'][i]+'"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5h18M3 13h18M'+(align==='right'?9:align==='center'?6:3)+' 9h12M'+(align==='right'?9:align==='center'?6:3)+' 17h12"/></svg></button>').join('')}<button id="insert-dialogue" title="인물 대사 삽입">인물 대사</button><button id="clear-format">서식 지우기</button><button id="layout-toggle" aria-expanded="false">문서 설정</button><button id="paper-theme">화면 설정</button><button id="import-text">파일 가져오기</button></div><div class="effect-tools" id="effects" hidden><span class="effect-label">문장 효과</span>${Object.entries(EFFECTS).filter(([id])=>id!=='none').map(([id,name])=>'<button class="effect-button" data-effect="'+id+'" aria-label="'+name+' 효과" title="'+name+' · 다시 누르면 해제" aria-pressed="false"><span aria-hidden="true">'+({tremble:'≋',float:'↟',pulse:'◉',fade:'◐',neon:'N',glow:'✧',glitch:'G̸'}[id])+'</span><small>'+name+'</small></button>').join('')}<select id="effect-strength" aria-label="효과 강도"><option value="1">약하게</option><option value="2">보통</option><option value="3">강하게</option></select></div></div>
 <div id="layout-panel" class="layout-panel" hidden><label>문서 너비 <select id="page-width"><option value="640">A5</option><option value="800">A4</option><option value="1000">넓게</option></select></label>${stepper('page-padding','좌우 여백',c.padding??60,16,120,8,'px')}${stepper('doc-line','행간',c.layout.line,1,2.5,.1,'배')}${stepper('doc-letter','자간',c.layout.letter,-2,5,.1,'px')}${stepper('doc-paragraph','문단 간격',c.layout.paragraph,0,3,.1,'em')}${stepper('doc-indent','들여쓰기',c.layout.indent,0,4,.5,'em')}<button class="btn small" id="layout-reset">기본값</button></div>
 <div class="document-mode"><button class="text-btn" id="effects-toggle" aria-expanded="false" aria-controls="effects">문장 효과 ▾</button><button id="mode-rich" class="text-btn">서식 편집</button><button id="mode-source" class="text-btn">바로 쓰기</button><button id="markdown-help" class="text-btn">문법 안내</button><span id="selection-info">본문을 선택해 서식을 적용하세요.</span></div></div>
 <div class="block-actions"><span id="block-label">문단을 누르면 이동하거나 삭제할 수 있어요.</span><button id="block-up" title="문단 위로 이동">↑ 위로</button><button id="block-down" title="문단 아래로 이동">↓ 아래로</button><button id="block-delete">문단 삭제</button></div></div><div class="document-desk">
 <section hidden class="document-sheet reference"><select class="editor-title" id="reference-title" aria-label="필사본 선택"></select>
 <textarea class="editor-body" id="reference-text" readonly aria-label="필사본"></textarea><div class="document-content" id="reference-rich" hidden></div></section>
 <section class="document-sheet draft-sheet"><input id="chapter-title" autocomplete="off" autocorrect="off" autocapitalize="off" class="editor-title" aria-label="회차 제목" spellcheck="false" maxlength="100" value="${esc(c.title)}"><div class="manuscript-area"><button type="button" class="block-handle" draggable="true" aria-label="문단 선택 및 드래그 이동" hidden>⠿</button><div id="rich-manuscript" autocomplete="off" autocorrect="off" autocapitalize="off" class="document-content rich-editor" contenteditable="true" role="textbox" aria-label="소설 원고" aria-multiline="true" spellcheck="false"></div></div><textarea id="source-manuscript" autocomplete="off" autocorrect="off" autocapitalize="off" class="editor-body" aria-label="마크다운 원문" maxlength="180000" spellcheck="false"></textarea></section></div><div class="editor-stats"><span id="char-count" class="toolbar-count"></span><span id="no-space"></span><span id="editor-note"></span></div>`;
 const rich=$('#rich-manuscript'),text=$('#source-manuscript'),sheet=$('.draft-sheet');text.value=c.text;
 const desk=$('.document-desk'),ref=$('.reference'),picker=$('#reference-title'),compare=$('#compare');
 let notes=[];
 function showNote(){
  const body=notes[+picker.value]?.text||'';
  $('#reference-text').hidden=!source;$('#reference-rich').hidden=source;
  if(source){$('#reference-text').value=body;fitCopy()}
  else $('#reference-rich').innerHTML=renderManuscript(body,[],[],false);
 }
 picker.onchange=()=>{showNote();ref.scrollTop=0};
 compare.onclick=()=>{
  if(ref.hidden){
   try{notes=getNotes().filter(n=>n.text.trim())}catch{return toast('필사본을 불러올 수 없어요.')}
   if(!notes.length){openDialog('<h2>필사본이 없어요</h2><p>연습 노트에 글을 옮겨 적고 다시 열어 주세요.</p><div class="dialog-actions"><button class="btn" data-close>닫기</button><a class="btn primary" id="open-practice" href="#practice">연습 노트 열기</a></div>');document.querySelector("#open-practice").onclick=()=>document.querySelector("#modal").close();return}
   picker.innerHTML=notes.map((n,i)=>'<option value="'+i+'">'+esc([n.title||'제목 없는 필사',n.source].filter(Boolean).join(' · '))+'</option>').join('');
   showNote();
  }
  const split=ref.hidden;
  const pos=split?Math.max(0,$('.writing-bar').offsetHeight-sheet.getBoundingClientRect().top):sheet.scrollTop;
  ref.hidden=!split;desk.classList.toggle('split',split);
  compare.setAttribute('aria-pressed',String(split));compare.textContent=split?'대조 닫기':'필사 대조';
  fit();
  if(split){window.scrollTo(0,0);sheet.scrollTop=pos}
  else window.scrollTo(0,pos);
 };
 if(typeof ResizeObserver!=='undefined'){
  const head=$('.writing-bar'),measure=new ResizeObserver(()=>{
   if(!root.contains(head))return measure.disconnect();
   desk.style.setProperty('--head-height',head.offsetHeight+'px');
  });
  measure.observe(head);
 }
 const count=()=>{const visible=c.text.replace(/^:::dialogue [a-zA-Z0-9-]+\n/gm,'').replace(/^:::\s*$/gm,'');$('#char-count').textContent=Array.from(visible).length.toLocaleString()+' 자';$('#no-space').textContent='공백 제외 '+Array.from(visible.replace(/\s/g,'')).length.toLocaleString()+'자'};
 const save=()=>{changed();count();$('#draft-status').textContent='저장 중…'};
 const styles=()=>{setTypography(sheet,c.layout);sheet.style.setProperty('--reading-font',FONT_PRESETS[c.font]?.family||FONT_PRESETS.serif.family);sheet.style.setProperty('--page-padding',(c.padding??60)+'px');sheet.style.maxWidth=(c.width||800)+'px';sheet.style.textAlign=c.align||'left';ref.style.cssText=sheet.style.cssText;if(!ref.hidden)fit();root.querySelectorAll('[data-align]').forEach(el=>el.setAttribute('aria-pressed',String(el.dataset.align===(c.align||'left'))))};
 const render=async()=>{const rev=++revision;rich.setAttribute('aria-busy','true');rich.contentEditable='false';try{const html=await manuscriptJob({type:'render',text:c.text,marks:c.marks,characters:b.characters||[],markdown:true});if(rev===revision&&root.contains(rich)){rich.innerHTML=html||'<p><br></p>';prepareBlocks();rich.removeAttribute('aria-busy');rich.contentEditable='true'}}catch(e){rich.contentEditable='true';rich.removeAttribute('aria-busy');toast(e.message)}};
 const fitCopy=()=>{
  if(ref.hidden||!source)return;
  const field=$('#reference-text');
  field.style.height='auto';field.style.height=field.scrollHeight+'px';
 };
 const fit=()=>{fitCopy();if(source&&root.contains(text)){text.style.height='auto';text.style.height=text.scrollHeight+'px'}};
 const mode=async next=>{source=next;if(!ref.hidden)showNote();range=null;text.hidden=!source;rich.hidden=source;rich.parentElement.hidden=source;$('#mode-rich').classList.toggle('selected',!source);$('#mode-source').classList.toggle('selected',source);$('#editor-note').textContent=source?'마크다운 지원 · 서식 편집에서 효과 확인':'서식이 적용된 문서에서 바로 편집합니다.';$('.block-actions').hidden=true;if(source){text.value=c.text;fit()}else await render()};
 const snapshot=()=>({text:c.text,marks:structuredClone(c.marks)});let history=[snapshot()],historyIndex=0;
 const checkpoint=()=>{if(history[historyIndex]?.text===c.text&&JSON.stringify(history[historyIndex]?.marks)===JSON.stringify(c.marks))return;history=history.slice(0,historyIndex+1);history.push(snapshot());if(history.length>30)history.shift();historyIndex=history.length-1};
 const effectState=()=>{if(!source)return selectedEffect(rich,range);const {start,end}=selection();if(start===end)return 'none';const edges=[start,...c.marks.flatMap(m=>[m.start,m.end]).filter(n=>n>start&&n<end),end].sort((a,b)=>a-b);const values=edges.slice(0,-1).map((n,i)=>Object.assign({},...c.marks.filter(m=>m.start<=n&&m.end>=edges[i+1]).map(m=>m.attrs)).effect||'none');return values.every(v=>v===values[0])?values[0]:'mixed'};
 const updateEffects=()=>{const effect=effectState();root.querySelectorAll('[data-effect]').forEach(el=>el.setAttribute('aria-pressed',effect==='mixed'?'mixed':String(el.dataset.effect===effect)))};
 const capture=()=>{if(composing)return;const s=getSelection();if(s?.rangeCount&&rich.contains(s.anchorNode)&&rich.contains(s.focusNode)){range=s.getRangeAt(0).cloneRange();$('#selection-info').textContent=range.collapsed?'본문을 선택해 서식을 적용하세요.':s.toString().length+'자 선택됨';updateEffects()}};
 rich.onkeyup=capture;rich.onmouseup=capture;rich.ontouchend=()=>requestAnimationFrame(capture);const abort=new AbortController();document.addEventListener('selectionchange',()=>{if(!root.contains(rich))return abort.abort();capture()},{signal:abort.signal});text.onselect=()=>updateEffects();
 let inputRevision=0;
 const sync=()=>{if(composing)return;inputRevision++;pointAt(null);const next=serializeEditor(rich);if(next.text.length>180000){toast('회차당 최대 18만 자입니다.');render();return}if(next.text!==c.text||JSON.stringify(next.marks)!==JSON.stringify(c.marks)){
  c.text=next.text;c.marks=next.marks;checkpoint();save()
 }capture()};
 // Keep IME pre-edit text out of history, local saves and cloud writes.
 function bindInput(field,commit){
  field.addEventListener('compositionstart',()=>{composing=field;handle.hidden=true});
  function finish(){
   if(composing===field)composing=null;
   if(root.contains(field))commit();
  }
  field.addEventListener('compositionend',finish);
  field.addEventListener('blur',()=>{if(composing===field)finish()});
  field.addEventListener('focus',()=>{if(composing&&composing!==field)composing=null});
  field.addEventListener('input',event=>{
   if(event.isComposing||composing===field)return;
   commit();
  });
 }
 bindInput(rich,sync);
 rich.onpaste=e=>{
  e.preventDefault();
  const value=normalizePaste(e.clipboardData.getData('text/plain'));
  if(c.text.length+value.length>180000)return toast('회차당 최대 18만 자입니다.');
  // Most engines dispatch input synchronously, some omit it.
  const before=inputRevision;
  document.execCommand('insertText',false,value);
  if(before===inputRevision)sync();
 };
 bindInput(text,()=>{
  if(c.text===text.value)return;
  if(c.marks.length)c.marks=remapMarks(c.marks,c.text,text.value);
  c.text=text.value;checkpoint();save();
  if(text.scrollHeight>text.clientHeight)text.style.height=text.scrollHeight+'px'
 });
 const selection=()=>source?{start:text.selectionStart,end:text.selectionEnd}:null;
 const apply=attrs=>{if(c.marks.length>=400)return toast('회차당 서식은 400개까지 사용할 수 있습니다.');if(source){const {start,end}=selection();if(start===end)return toast('본문에서 문장을 선택해 주세요.');c.marks.push({start,end,attrs});checkpoint();save();updateEffects();return}if(!range||range.collapsed||!rich.contains(range.commonAncestorContainer))return toast('본문에서 문장을 선택해 주세요.');const before=selectionOffsets(rich,range);rich.querySelectorAll('.fx-letter').forEach(el=>el.replaceWith(...el.childNodes));rich.normalize();range=restoreSelection(rich,before)||range;const selected=range.cloneRange(),walker=document.createTreeWalker(rich,NodeFilter.SHOW_TEXT),nodes=[];let node;while((node=walker.nextNode()))if(selected.intersectsNode(node)&&!node.parentElement.closest('[contenteditable="false"]')){const start=selected.startContainer===node?selected.startOffset:0,end=selected.endContainer===node?selected.endOffset:node.length;if(end>start)nodes.push({node,start,end})}if(nodes.length+c.marks.length>400)return toast('선택 범위가 너무 큽니다. 원문 모드에서 적용하거나 범위를 줄여 주세요.');const wrappers=[];for(const item of nodes){const r=document.createRange();r.setStart(item.node,item.start);r.setEnd(item.node,item.end);const template=document.createElement('template');template.innerHTML=formatText('x',[{start:0,end:1,attrs}]);const span=template.content.firstElementChild;span.textContent='';span.append(r.extractContents());r.insertNode(span);wrappers.push(span)}if(wrappers.length){range=document.createRange();range.setStartBefore(wrappers[0]);range.setEndAfter(wrappers.at(-1));const selection=getSelection();selection.removeAllRanges();selection.addRange(range)}const offsets=range?selectionOffsets(rich,range):null;sync();rich.innerHTML=renderManuscript(c.text,c.marks,b.characters||[]);prepareBlocks();range=restoreSelection(rich,offsets);updateEffects()};
 // Preserve the text selection when clicking a toolbar button.
 root.querySelectorAll('.format-toolbar button').forEach(el=>el.onmousedown=e=>e.preventDefault());
 root.querySelectorAll('[data-format]').forEach(el=>el.onclick=()=>{const key=el.dataset.format;let active=false;if(source){const {start,end}=selection();active=c.marks.some(m=>m.start<=start&&m.end>=end&&m.attrs[key]===true)}else if(range){let node=range.startContainer;if(node.nodeType===1)node=node.childNodes[range.startOffset]||node;const element=node.nodeType===1?node:node.parentElement;const style=getComputedStyle(element);active=key==='bold'?+style.fontWeight>=600:key==='italic'?style.fontStyle==='italic':style.textDecorationLine.includes(key==='strike'?'line-through':'underline')}apply({[key]:!active})});
 $('#text-color').onchange=e=>apply({color:e.target.value});root.querySelectorAll('[data-effect]').forEach(el=>el.onclick=()=>apply({effect:effectState()===el.dataset.effect?'none':el.dataset.effect,intensity:+$('#effect-strength').value}));$('#effect-strength').onchange=()=>{const effect=effectState();if(effect!=='none'&&effect!=='mixed')apply({effect,intensity:+$('#effect-strength').value})};
 $('#clear-format').onclick=()=>{if(source){const {start,end}=selection();c.marks=clearMarks(c.marks,start,end);checkpoint();save();return}apply({bold:false,italic:false,underline:false,strike:false,effect:'none',font:c.font,px:c.layout.size,color:'inherit'})};
 $('#chapter-title').onfocus=()=>{range=null;updateEffects();$('#selection-info').textContent='본문을 선택해 서식을 적용하세요.'};
 $('#chapter-adult').onchange=e=>{c.adult=e.target.checked;save()};
 const title=$('#chapter-title');
 bindInput(title,()=>{if(c.title!==title.value){c.title=title.value;save()}});
 $('#chapter-font').onchange=e=>{if(source?text.selectionStart!==text.selectionEnd:range&&!range.collapsed){apply({font:e.target.value})}else{c.font=e.target.value;styles();save()}};
 $('#own-font').onclick=()=>uploadFont(()=>{c.font='custom';$('#chapter-font').value='custom';styles();save()});
 root.querySelectorAll('[data-align]').forEach(el=>el.onclick=()=>{c.align=el.dataset.align;styles();save()});
 for(const [id,key] of [['doc-size','size'],['doc-line','line'],['doc-letter','letter'],['doc-paragraph','paragraph'],['doc-indent','indent']])$('#'+id).onchange=e=>{if(key==='size'&&(source?text.selectionStart!==text.selectionEnd:range&&!range.collapsed)){apply({px:Math.max(12,Math.min(36,+e.target.value))});return}c.layout=typography({...c.layout,[key]:e.target.value});e.target.value=c.layout[key];styles();save()};
 $('#page-width').value=c.width||800;$('#page-width').onchange=e=>{c.width=+e.target.value;styles();save()};$('#page-padding').onchange=e=>{c.padding=Math.min(120,Math.max(16,+e.target.value));e.target.value=c.padding;styles();save()};
 $('#paper-theme').onclick=()=>openSettings();
 $('#effects-toggle').onclick=e=>{
  const panel=$('#effects');panel.hidden=!panel.hidden;
  e.currentTarget.setAttribute('aria-expanded',String(!panel.hidden));
  e.currentTarget.textContent=panel.hidden?'문장 효과 ▾':'문장 효과 ▴';
 };
 $('#layout-toggle').onclick=()=>{const panel=$('#layout-panel');panel.hidden=!panel.hidden;$('#layout-toggle').setAttribute('aria-expanded',String(!panel.hidden))};
 $('#layout-reset').onclick=()=>{c.layout=typography();c.padding=60;c.width=800;for(const [id,key] of [['doc-size','size'],['doc-line','line'],['doc-letter','letter'],['doc-paragraph','paragraph'],['doc-indent','indent']])$('#'+id).value=c.layout[key];$('#page-padding').value=60;$('#page-width').value=800;styles();save()};bindSteppers(root);
 $('#mode-rich').onclick=()=>{if(source)mode(false)};$('#mode-source').onclick=()=>{if(!source)mode(true)};
 $('#undo-edit').onclick=()=>{if(historyIndex>0){Object.assign(c,structuredClone(history[--historyIndex]));mode(source);save()}};$('#redo-edit').onclick=()=>{if(historyIndex<history.length-1){Object.assign(c,structuredClone(history[++historyIndex]));mode(source);save()}};
 const saveStateUI=async draft=>{if(!c.draft&&draft&&!confirm('이 회차를 임시저장으로 옮길까요? 서재의 읽기 목록에서는 빠지고 집필실에서 계속 수정할 수 있습니다.'))return;const buttons=[$('#save-now'),$('#publish-chapter')];buttons.forEach(b=>b.disabled=true);try{const ok=await saveState(draft);if(!root.contains(rich))return;$('#draft-status').textContent=ok?(draft?'임시저장됨 · 이 기기':'서재에 저장됨 · 이 기기'):'저장하지 못했어요. 다시 시도해 주세요.';if(ok)$('#publish-chapter').textContent=draft?'서재에 올리기':'변경 저장';if(ok)toast(draft?'초안을 임시저장했어요. 집필실에서 이어 쓸 수 있습니다.':'회차를 서재에 올렸어요.')}finally{buttons.forEach(b=>b.disabled=false)}};
 $('#toggle-tools').onclick=()=>{
  const tools=$('#format-tools'),toggle=$('#toggle-tools');
  tools.hidden=!tools.hidden;
  toggle.textContent=tools.hidden?'서식 열기':'서식 접기';
  toggle.setAttribute('aria-expanded',String(!tools.hidden));
 };
 $('#save-now').onclick=()=>saveStateUI(true);$('#publish-chapter').onclick=()=>saveStateUI(false);
 $('#markdown-help').onclick=()=>openDialog('<h2>마크다운</h2><p>**굵게** · *기울임* · ~~취소선~~</p><p># 제목 · ## 소제목<br>&gt; 인용문<br>- 목록 · 1. 번호 목록<br>--- 구분선<br>[링크 이름](https://주소)</p><p>빈 줄은 문단 구분, Enter 한 번은 줄바꿈입니다. 원문에서 수정하고 문서 편집이나 읽기 화면에서 확인하세요. HTML, 표 문법, 외부 이미지 문법은 지원하지 않습니다.</p><button class="btn" data-close>닫기</button>');
 $('#import-text').onclick=()=>openImport();
 function openImport(){openDialog(`<h2>원고 가져오기</h2><form id="import-form"><label class="field">TXT / Markdown<input id="import-file" type="file" accept=".txt,.md,text/plain,text/markdown" required></label><label class="field">가져올 위치<select id="import-target"><option value="new">새 회차에 추가</option><option value="replace">현재 회차 교체</option></select></label><label class="field">문자 인코딩<select id="import-encoding"><option value="auto">자동 감지</option><option value="utf-8">UTF-8</option><option value="euc-kr">한글 (EUC-KR)</option><option value="utf-16le">UTF-16 LE</option></select></label><p>최대 18만 자. 큰 원고는 가벼운 원문 편집 모드로 열립니다.</p><p id="import-progress" role="status"></p><div class="dialog-actions"><button type="button" class="btn" data-close>취소</button><button class="btn primary" id="import-submit">가져오기</button></div></form>`);
 document.querySelector('#import-form').onsubmit=async e=>{e.preventDefault();if(importing)return;const file=document.querySelector('#import-file').files[0];if(!file)return;if(file.size>1500000)return toast('파일은 1.5MB 이하로 선택해 주세요.');const target=document.querySelector('#import-target').value,encoding=document.querySelector('#import-encoding').value;if(target==='replace'&&c.text&&!confirm('현재 원고를 교체할까요? 실행 취소로 되돌릴 수 있습니다.'))return;importing=true;const progress=document.querySelector('#import-progress'),submit=document.querySelector('#import-submit');submit.disabled=true;progress.textContent='파일 읽는 중…';try{const buffer=await file.arrayBuffer();progress.textContent='문자 인코딩과 줄바꿈 처리 중…';const value=await manuscriptJob({type:'import',buffer,encoding});if(!document.querySelector('#modal').open||document.querySelector('#import-form')!==e.target)return;if(value.length>180000)throw Error('18만 자를 초과했습니다. 파일을 나누어 가져와 주세요.');if(!root.contains(rich))throw Error('편집 화면이 바뀌었습니다. 다시 가져와 주세요.');if(target==='new'){await flush();const chapter={id:crypto.randomUUID(),title:file.name.replace(/\.(txt|md)$/i,''),text:value,draft:true,marks:[],font:'kopub',layout:typography(),updated:Date.now()};b.chapters.push(chapter);await changed(chapter);document.querySelector('#modal').close();location.hash='edit/'+b.id+'/'+chapter.id}else{c.text=value;c.marks=[];checkpoint();await mode(nativeEntry());save();await flush();document.querySelector('#modal').close()}toast('원고를 가져왔습니다.')}catch(error){progress.textContent=error.message}finally{importing=false;submit.disabled=false}};
 }
 $('#insert-dialogue').onclick=()=>{b.characters=b.characters||[];openDialog(`<h2>인물 대사</h2><form id="dialogue-form"><label class="field">인물<select id="dialogue-person"><option value="new">새 인물</option>${b.characters.map(p=>`<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')}</select></label><div id="new-person"><label class="field">인물 이름<input id="person-name" autocomplete="off" autocorrect="off" autocapitalize="off" maxlength="30"></label><label class="field">인물 사진 (선택)<input type="file" id="person-photo" accept="image/png,image/jpeg,image/webp"></label></div><label class="field">대사<textarea id="dialogue-text" autocomplete="off" autocorrect="off" autocapitalize="off" required maxlength="5000"></textarea></label><p>사진은 원형으로 표시됩니다. 시리즈당 인물 6명까지 저장할 수 있습니다.</p><div class="dialog-actions"><button type="button" class="btn" data-close>취소</button><button class="btn primary">삽입</button></div></form>`);document.querySelector('#dialogue-person').onchange=e=>document.querySelector('#new-person').hidden=e.target.value!=='new';document.querySelector('#dialogue-form').onsubmit=async e=>{e.preventDefault();const button=e.submitter;button.disabled=true;try{let id=document.querySelector('#dialogue-person').value;const value=document.querySelector('#dialogue-text').value;if(/^:::/m.test(value))throw Error('대사 안에서 ::: 구분자는 사용할 수 없습니다.');if(c.text.length+value.length+100>180000)throw Error('회차당 최대 18만 자입니다.');if(id==='new'){const name=document.querySelector('#person-name').value.trim();if(!name)throw Error('인물 이름을 입력해 주세요.');if(b.characters.length>=6)throw Error('인물은 시리즈당 6명까지입니다.');const file=document.querySelector('#person-photo').files[0];const photo=file?await imageData(file,true):'';id=crypto.randomUUID();b.characters.push({id,name,photo})}const block='\n\n:::dialogue '+id+'\n'+value+'\n:::\n\n';document.querySelector('#modal').close();if(source){text.setRangeText(block,text.selectionStart,text.selectionEnd,'end');text.dispatchEvent(new Event('input'))}else{rich.focus();if(range&&rich.contains(range.commonAncestorContainer)){const s=getSelection();s.removeAllRanges();s.addRange(range)}else{const r=document.createRange();r.selectNodeContents(rich);r.collapse(false);const s=getSelection();s.removeAllRanges();s.addRange(r)}document.execCommand('insertHTML',false,renderManuscript(block,[],b.characters));sync()}document.querySelector('#modal').close();save()}catch(error){toast(error.message)}finally{button.disabled=false}}};
 let activeBlock=null,dragged=null;
 function blockOf(node){let el=node?.nodeType===3?node.parentElement:node;while(el&&el.parentElement!==rich)el=el.parentElement;return el?.parentElement===rich?el:null}
 function selectBlock(block){activeBlock=block;$('.block-actions').hidden=!block||source;for(const el of rich.children)el.classList.toggle('block-selected',el===block);$('#block-label').textContent=block?(block.classList.contains('dialogue-block')?'인물 대사':'문단')+' 선택됨 · 손잡이를 끌어 이동':'문단을 선택하세요.';for(const id of ['block-up','block-down','block-delete'])$('#'+id).disabled=!block}
 // One gutter control outside contenteditable keeps the first character
 // adjacent to editable text, including after paste and paragraph splits.
 const handle=$('.block-handle');
 let pointed=null;
 function pointAt(block){
  pointed=block;
  handle.hidden=!block||composing!==null;
  if(!handle.hidden)handle.style.top=(block.getBoundingClientRect().top-rich.parentElement.getBoundingClientRect().top)+'px';
 }
 function prepareBlocks(){selectBlock(null);pointAt(null)}
 rich.addEventListener('pointermove',e=>{
  if(!dragged&&!composing&&e.pointerType!=='touch')pointAt(blockOf(e.target));
 });
 rich.addEventListener('click',e=>{
  if(composing)return;
  const block=blockOf(e.target);
  selectBlock(e.target.closest('.dialogue-block')?block:null);
  pointAt(block);
 });
 handle.onclick=()=>{if(pointed&&rich.contains(pointed))selectBlock(pointed)};
 handle.addEventListener('dragstart',e=>{
  if(!pointed||!rich.contains(pointed)){e.preventDefault();return}
  dragged=pointed;selectBlock(dragged);e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain','galpi-block');
 });
 rich.addEventListener('dragover',e=>{if(!dragged)return;e.preventDefault();e.dataTransfer.dropEffect='move';const target=blockOf(e.target);for(const el of rich.children)el.classList.toggle('drop-target',el===target&&el!==dragged)});
 rich.addEventListener('drop',e=>{if(!dragged)return;e.preventDefault();const target=blockOf(e.target);if(target&&target!==dragged){const rect=target.getBoundingClientRect();rich.insertBefore(dragged,e.clientY>rect.top+rect.height/2?target.nextSibling:target);range=null;sync()}for(const el of rich.children)el.classList.remove('drop-target');dragged=null;});
 handle.addEventListener('dragend',()=>{dragged=null;pointAt(activeBlock);for(const el of rich.children)el.classList.remove('drop-target')});
 for(const direction of ['up','down'])$('#block-'+direction).onclick=()=>{if(!activeBlock)return;const sibling=direction==='up'?activeBlock.previousElementSibling:activeBlock.nextElementSibling;if(sibling){rich.insertBefore(activeBlock,direction==='up'?sibling:sibling.nextSibling);range=null;sync();pointAt(activeBlock)}};
 $('#block-delete').onclick=()=>{if(!activeBlock)return;activeBlock.remove();range=null;selectBlock(null);sync();if(!rich.children.length)rich.innerHTML='<p><br></p>';prepareBlocks()};
 styles();count();mode(source);
 document.fonts?.ready.then(()=>{if(root.contains(sheet))fit()});
 if(typeof ResizeObserver!=='undefined'){
  let width=sheet.clientWidth;
  const ro=new ResizeObserver(()=>{if(!root.contains(text))return ro.disconnect();if(width!==sheet.clientWidth){width=sheet.clientWidth;fit()}});
  ro.observe(sheet);
 }
}
