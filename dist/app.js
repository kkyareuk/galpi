import {bannerPalette,rankBooks,shelfData,voteDay,voteOnce,publishedChapters,draftChapters,saveChapterState,liveChapters,groupedSeries,cleanCollection} from './library-model.js';
import {normalizeAppearance,applyPaper,applyMotion,paperPicker,bindPaperPicker} from './appearance.js';
import {FONT_PRESETS,EFFECTS,cleanMarks,remapMarks,formatText,clearMarks} from './text-tools.js';
import {mountEditor,manuscriptJob,stepper,bindSteppers,setTypography} from './editor.js';
import {safeImage,orderedAUs,typography} from './manuscript.js';
import {imageData} from './media.js';
import {setupInstall,checkForUpdate} from './install.js';
import {mountPractice,references} from './practice.js';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid = () => crypto.randomUUID();
const colors = ['sage','midnight','rose','butter','slate','moss'];
const symbols = ['❧','✦','❀','☾','◇','✧'];
let books=[], user=null, firebase=null, cloudReady=false, authBusy=false, filter='전체', query='', coupleFilter='전체', page='library', currentBook=null, currentChapter=null, saveTimer, cloudTimer, toastTimer, db, pendingEdit=false, sortMode='rating';
let offlineOwner=localStorage.getItem('galpi-last-owner');
let authEpoch=0,explicitLogout=false,writerViewBlocked=false;
let dirty=new Map(), localWrites=new Set(), cloudWrites=new Set(), syncing=false;
const prefs=JSON.parse(localStorage.getItem('galpi-prefs')||'{}');
if(!prefs.layoutVersion){Object.assign(prefs,{size:17,line:1.6,letter:0,paragraph:.65,layoutVersion:3})}
if(!prefs.appearanceVersion){prefs.theme='white';prefs.readerOverride=false;prefs.font='author';prefs.appearanceVersion=4;delete prefs.dark}
normalizeAppearance(prefs);
const marks=()=>JSON.parse(localStorage.getItem('galpi-marks-'+(user?.uid||offlineOwner||'guest'))||'{}');
const storeMarks=v=>localStorage.setItem('galpi-marks-'+(user?.uid||offlineOwner||'guest'),JSON.stringify(v));
function toast(message){$('#toast').textContent=message;$('#toast').style.display='block';clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').style.display='none',4500)}
function status(message){$('#sync-status').textContent=message}
function openDialog(html){$('#modal').innerHTML=html;$('#modal').showModal();$('#modal').querySelector('[data-close]')?.addEventListener('click',()=>$('#modal').close())}
// Original jacket illustrations. Uploaded covers always take precedence.
const moods=['애절한 연애','처절한 혐관','행복한 일상'];
// Keep original IDs stable even when a new scene is placed first in the gallery.
const jacketGroups=[
 ['크로네리','kuro','midnight',[
  ['잉크 대소동','우산 하나','두 기숙사','아빠를 닮은 아이','꽃밭에서 재회','세이렌','갑판의 빨래','고양이손톱','담담한 이별'],moods,['오러의 밤','바닷가 예식','선장의 밀회','부장과 대리','항구의 재회','하교길','한밤의 왈츠'],['가을의 종이새','황후의 밀서','집사와 하녀','수학과 음악','제네바의 오러','비 오는 거리','재벌가의 정략결혼'],['계단의 찻잔','비 내리는 회랑','레만호의 잠복','문틈의 비밀','서명하는 날'],['여관 부엌의 높은 선반', '잠옷과 항해도', '장부 위의 낮잠', '여관의 저녁', '등불 축제', '해안의 구조', '무대 뒤 두 사람', '첫 자수 수업', '저편의 수면', '열 살과 여섯 살', '1920년대의 당구장'],['중세 마을의 수확제', '촬영 사이의 두 사람', '마피아의 의뢰와 킬러', '저승의 나룻배', '선장과 말단 선원', '야간 당번', '세이렌과 고양이 요괴', '언덕 위 여관의 벽난로', '계획의 신과 바다의 여신'],['도둑과 안드로이드','설원의 비밀요원'],['악마와 마피아','대악마와 말단 천사'],['바닷가의 입맞춤'],['검지만 한 네리네', '벽난로 앞의 입맞춤', '새로 온 사모님'],['독립운동가와 백작 영애','양반과 노비'],['잿빛 새벽']]],
 ['바리스 × 레타리아','varis','rose',[['깃펜 장난'],moods,['무도회의 장난','반지의 맹세'],['부채 뒤의 키스']]],
 ['리바안테','levi','slate',[[],moods,['빗속의 키스']]],
 ['롤란멜린','rolan','rose',[[],[],['마탑의 계단'],['마탑의 입맞춤']]],
 ['엩짒','ether','rose',[[],['피눈물을 닦는 손','안개꽃 속 무릎베개','둘만의 왈츠','등을 맞댄 두 사람','서재의 종이학','눈길의 동행'],['빛의 현자 각성','북부대공과 대마법사','고성의 저녁','두 사람의 청춘'],['예배당의 입맞춤'],['누아르의 두 킬러', '교수와 회장', '대천사와 악마', '마지막 숨']]],
 ['젠짒','zen','slate',[[],['첫 키스','매그놀리아의 두 교수','신과 천사','술기운이 남은 밤']]],
 ['베단','bedan','moss',[[],['철창 너머','복구 작전 회의','마법과 검','발코니의 입맞춤'],['천막 속 체스', '가면무도회의 왈츠', '소나기를 피하는 법', '새벽의 외투']]]
];
const jackets=new Map();
// The first three IDs predate the scene sets. Later sets append IDs but display newest first.
function coverSets([scenes,original,...updates]){return [original,scenes,...updates]}
for(const [pair,key,tone,sets] of jacketGroups){
 coverSets(sets).flat().forEach((mood,i)=>{
  const id=key+'-'+i;
  jackets.set(id,{pair,mood,tone,url:'./covers/'+id+'.jpg'});
 });
}
const jacketTone=b=>jackets.get(b.color)?.tone||(colors.includes(b.color)?b.color:'sage');
function tags(value=''){
 return [...new Set(value.split(/[,，\n]+/).map(t=>t.trim()).filter(Boolean))];
}
function keywords(value){
 const unique=new Map();
 for(const word of String(value||'').normalize('NFC').split(/[\s,，#＃]+/).filter(Boolean)){
  if(!unique.has(word.toLowerCase()))unique.set(word.toLowerCase(),word);
 }
 return [...unique.values()];
}
const keywordsOf=b=>keywords(b.keywords);
const hasKeyword=(b,key)=>keywordsOf(b).some(t=>t.toLowerCase()===key.toLowerCase());
let keywordRank='',rankOrder='rating';
function pairsOf(book){return tags(book.couple)}
function jacketPicker(couple,selected){
 const current=jackets.get(selected)?.pair;
 const matches=tags(couple).map(t=>t==='바리아'?'바리스 × 레타리아':t);
 const opened=matches.some(t=>jacketGroups.some(([p])=>p===t))?matches:[current||'크로네리'];
 const row=(label,ids,names)=>`<details ${opened.includes(label)?'open':''}><summary>${label} <small>${ids.length}장</small></summary><div class="jacket-grid">${ids.map((id,i)=>`<button type="button" data-jacket="${id}" aria-label="${label} · ${names[i]}">${cover({color:id,title:''})}<span>${names[i]}</span></button>`).join('')}</div></details>`;
 return jacketGroups.map(([pair,key,,sets])=>{
  let offset=0;
  const ids=coverSets(sets).map(group=>group.map(()=>key+'-'+offset++)).reverse().flat();
  return row(pair,ids,ids.map(id=>jackets.get(id).mood));
 }).join('')+row('기본 일러스트',colors,['노을의 역','달빛 정원','장미','항해','밤거리','숲속의 집']);
}
function cover(b){
 if(safeImage(b.cover))return `<div class="cover uploaded-cover"><img src="${b.cover}" alt="" loading="lazy"></div>`;
 const jacket=jackets.get(b.color);
 if(jacket)return `<div class="cover character-cover" aria-hidden="true"><img src="${jacket.url}" loading="lazy" alt=""><div class="cover-title">${esc(b.title)}</div></div>`;
 const color=jacketTone(b);
 return `<div class="cover ${color}" aria-hidden="true"><div class="cover-title">${esc(b.title)}</div></div>`;
}
function actual(){return displayed().filter(b=>!b.sample)}
function displayed(){return books.filter(b=>!b.deleted&&!b.purged)}
async function initDB(){db=await new Promise((resolve,reject)=>{const r=indexedDB.open('galpi-library',2);r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains('books'))r.result.createObjectStore('books',{keyPath:'key'});if(!r.result.objectStoreNames.contains('fonts'))r.result.createObjectStore('fonts')};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});await loadLocal()}
async function localRecords(){return new Promise((res,rej)=>{const r=db.transaction('books').objectStore('books').getAll();r.onsuccess=()=>res(r.result.filter(row=>row.book));r.onerror=()=>rej(r.error)})}
async function loadLocal(){const key=user?.uid||offlineOwner||'guest';const all=await localRecords();books=all.filter(b=>b.owner===key).map(b=>b.book)}
function putLocal(b,owner=user?.uid||offlineOwner||'guest'){const promise=new Promise((res,rej)=>{const t=db.transaction('books','readwrite');t.objectStore('books').put({key:owner+':'+b.id,owner,book:structuredClone(b)});t.oncomplete=res;t.onerror=()=>rej(t.error)});localWrites.add(promise);promise.finally(()=>localWrites.delete(promise)).catch(()=>{});return promise}
function recordDirty(b,ch){dirty.set(b.id+':'+(ch?.id||''),{b:{...b,chapters:b.chapters.map(c=>({id:c.id}))},ch:ch?structuredClone(ch):null,owner:user?.uid});}
async function saveBook(b,ch){if(!user||!books.includes(b)){toast('계정이 바뀌었어요. 현재 계정의 원고를 다시 열어 주세요.');return false}b.updated=Date.now();if(ch)ch.updated=b.updated;try{const owner=user.uid;await putLocal(b);if(owner!==user?.uid||!books.includes(b))return false;status(user?'기기에 저장 · 동기화 대기':'이 브라우저에 저장됨');if(user){recordDirty(b,ch);clearTimeout(cloudTimer);cloudTimer=setTimeout(syncDirty,1800)}return true}catch{status('저장 실패 · 백업 필요');toast('기기 저장 공간에 문제가 있어요. 설정에서 원고를 백업해 주세요.');return false}}
async function syncDirty(){if(!firebase||!user||!cloudReady||syncing||!dirty.size)return;syncing=true;status('동기화 중…');let failed=false;for(const [key,entry] of [...dirty]){if(entry.owner!==user?.uid)continue;const {b,ch}=entry;const p=(async()=>{const {chapters,sample,...meta}=b;await firebase.setDoc(firebase.doc(firebase.db,'users',entry.owner,'galpiSeries',b.id),meta);if(ch)await firebase.setDoc(firebase.doc(firebase.db,'users',entry.owner,'galpiSeries',b.id,'chapters',ch.id),{...ch,order:b.chapters.findIndex(c=>c.id===ch.id)})})();cloudWrites.add(p);try{await p;if(dirty.get(key)===entry)dirty.delete(key)}catch(e){failed=true;status('기기 저장됨 · 클라우드 연결 확인 필요');toast(firebaseError(e));break}finally{cloudWrites.delete(p)}}syncing=false;if(!failed)status(dirty.size?'동기화 대기':'Google 계정에 저장됨');if(!failed&&dirty.size)cloudTimer=setTimeout(syncDirty,1800)}
function firebaseError(e){return ({'auth/unauthorized-domain':'Firebase 인증 설정에 현재 사이트 도메인을 추가해 주세요.','auth/operation-not-allowed':'Firebase Authentication에서 Google 로그인을 활성화해 주세요.','auth/popup-blocked':'팝업이 차단됐어요. 브라우저에서 팝업을 허용해 주세요.','auth/popup-closed-by-user':'로그인 창이 닫혔어요.','permission-denied':'Firestore 보안 규칙을 확인해 주세요. 원고는 이 기기에 저장되어 있어요.','auth/network-request-failed':'네트워크 연결을 확인해 주세요.','auth/timeout':'로그인 연결 시간이 초과됐어요. Chrome이나 Safari에서 사이트를 열어 다시 시도해 주세요.','auth/operation-not-supported-in-this-environment':'외부 브라우저에서 Google 로그인을 진행해 주세요.'})[e.code]||'연결을 완료하지 못했어요. Firebase 설정과 네트워크를 확인해 주세요.'}
async function initFirebase(){try{const base='https://www.gstatic.com/firebasejs/12.4.0/';const [app,auth,fs]=await Promise.all([import(base+'firebase-app.js'),import(base+'firebase-auth.js'),import(base+'firebase-firestore.js')]);const instance=app.initializeApp({apiKey:'AIzaSyB9SWQzJrzxbT1aKquMyqz-Hvd1Ce87xZA',authDomain:'kkyareuk.firebaseapp.com',projectId:'kkyareuk',storageBucket:'kkyareuk.firebasestorage.app',messagingSenderId:'694440030853',appId:'1:694440030853:web:2b3f385d5e88977b20afec'});firebase={...auth,...fs,auth:auth.getAuth(instance),db:fs.getFirestore(instance)};const acceptAuth=async next=>{
 const epoch=++authEpoch,previousUser=user,previousOwner=user?.uid||offlineOwner||'guest';
 authBusy=true;await flush();if(epoch!==authEpoch)return;
 const owner=next?.uid||(explicitLogout?'guest':offlineOwner||previousOwner);
 const switched=owner!==previousOwner;
 if(switched){keywordRank='';shelfTab='all';query='';filter=coupleFilter='전체'}
 user=next;offlineOwner=owner==='guest'?null:owner;explicitLogout=false;cloudReady=false;
 if(next)localStorage.setItem('galpi-last-owner',next.uid);
 if(!next&&previousUser)$('#modal').close();
 if(switched){dirty.clear();$('#modal').close();await loadLocal();if(epoch!==authEpoch)return}
 authBusy=false;
 $('#account-name').innerHTML=next?esc(next.displayName||'나의 계정')+'<small>로그인 유지 중</small>':'Google로 로그인<small>저장된 글은 바로 읽기</small>';
 status(next?'기기 서재 · 새 원고 확인 중':offlineOwner?'기기 서재 · 읽기 가능':'로그인 전 기기 서재');
 if(switched||writerViewBlocked||!next&&['edit','practice'].includes(page))await route();
 if(!next)return;
 const ownerId=next.uid;
 try{
 const snap=await fs.getDocs(fs.collection(firebase.db,'users',ownerId,'galpiSeries'));
 const remote=await Promise.all(snap.docs.map(async d=>{const chapters=await fs.getDocs(fs.collection(firebase.db,'users',ownerId,'galpiSeries',d.id,'chapters'));return {...d.data(),id:d.id,chapters:chapters.docs.map(c=>({...c.data(),id:c.id})).sort((a,b)=>(a.order||0)-(b.order||0))}}));
 if(epoch!==authEpoch||user?.uid!==ownerId)return;
 for(const r of remote){
  if((page==='edit'&&currentBook?.id===r.id)||$('#modal').open&&books.some(b=>b.id===r.id))continue;
  const local=books.find(b=>b.id===r.id);
  if(!local){books.push(r);await putLocal(r,ownerId)}else{
   const merged={...(r.purged?r:local.purged||local.updated>r.updated?local:r),chapters:[...r.chapters]};
   for(const c of local.chapters){const n=merged.chapters.findIndex(x=>x.id===c.id);if(n<0)merged.chapters.push(c);else if(c.purged||!merged.chapters[n].purged&&c.updated>merged.chapters[n].updated)merged.chapters[n]=c}
   if(merged.purged)merged.chapters=merged.chapters.map(c=>({id:c.id,deleted:true,purged:true,title:'',text:'',updated:merged.updated}));
   books[books.indexOf(local)]=merged;await putLocal(merged,ownerId);
  }
  if(epoch!==authEpoch)return;
 }
 cloudReady=true;
 for(const b of books){const r=remote.find(x=>x.id===b.id);if(!r||(!r.purged&&(b.purged||b.updated>r.updated)))recordDirty(b);for(const ch of b.chapters){const c=r?.chapters.find(x=>x.id===ch.id);if(!c||!c.purged&&(ch.purged||ch.updated>c.updated))recordDirty(b,ch)}}
 status('Google 계정에 연결됨');void syncDirty();
 // Keep the visible manuscript and selection stable during background synchronization.
 if(!['read','edit','practice'].includes(page)&&!$('#modal').open){const pos=scrollY,previous=page;await route();if(previous===page&&!['read','edit'].includes(page))scrollTo(0,pos)}
 }catch(e){if(epoch===authEpoch){status('기기 서재 · 서버 연결 대기');toast(firebaseError(e))}}
};
firebase.refresh=()=>acceptAuth(firebase.auth.currentUser);
auth.onAuthStateChanged(firebase.auth,next=>{void acceptAuth(next).catch(()=>{authBusy=false;status('기기 서재 · 로그인 확인 필요')})});
}catch{status('기기 서재 · 읽기 가능');toast('저장된 글은 계속 읽을 수 있어요. 글을 쓰려면 Google 연결이 필요합니다.')}}
async function login(){if(!firebase){toast('Google 연결을 준비 중이에요. 잠시 후 다시 눌러 주세요.');return}try{status('Google 로그인 창을 확인해 주세요');const provider=new firebase.GoogleAuthProvider();provider.setCustomParameters({prompt:'select_account'});const result=firebase.signInWithPopup(firebase.auth,provider);void flush();await result}catch(e){status('로그인 미완료 · 설정에서 다시 시도');toast(firebaseError(e))}}
async function flush(){clearTimeout(saveTimer);saveTimer=null;if(pendingEdit&&currentBook&&currentChapter&&page==='edit'){pendingEdit=false;await saveBook(currentBook,currentChapter);}await Promise.allSettled([...localWrites]);void syncDirty()}
const adultBadge=c=>c.adult===true?'<span class="adult-badge" aria-label="성인 회차">19</span>':'';
function card(b,i,row=false){
 const order=row?rankOrder:sortMode;
 const {score,votes}=shelfData(b);
 return `<article class="novel" data-id="${esc(b.id)}"><button class="book-card" data-book="${esc(b.id)}">${cover(b)}
 ${['rating','votes'].includes(order)?`<b class="rank">${i+1}</b>`:''}
 <strong>${esc(b.title)}</strong><span class="byline">${esc(row?(b.au||b.status||"연재 중"):pairsOf(b).join(" · "))} · ${publishedChapters(b).length}화</span>
 <span class="numbers"><b>★ ${score||'—'}</b> ♥ ${votes} ${aiBadge(b)}</span>
 ${row&&keywordsOf(b).length?`<span class="word-line">${esc(keywordsOf(b).map(k=>'#'+k).join(' '))}</span>`:''}</button>
 ${order==='manual'?`<div class="ordering"><button aria-label="앞으로" data-step="-1">←</button><button class="grip" aria-label="드래그로 순서 변경">⠿</button><button aria-label="뒤로" data-step="1">→</button></div>`:''}</article>`;
}
function bindOrder(list,draw){
 const grid=$('.books'),items=[...grid.children];
 async function move(from,to){
  if(from===to||to<0||to>=list.length||!requireWriter())return;
  const all=rankBooks(displayed(),'manual'),subset=new Set(list),next=list.slice();
  next.splice(to,0,...next.splice(from,1));
  const reordered=all.map(b=>subset.has(b)?next.shift():b);
  const writes=[];
  reordered.forEach((b,i)=>{if(b.shelfOrder!==i){b.shelfOrder=i;writes.push(saveBook(b))}});
  draw();await Promise.all(writes);
 }
 items.forEach((item,i)=>{
  const grip=item.querySelector('.grip');if(!grip)return;
  item.querySelectorAll('[data-step]').forEach(btn=>{
   const j=i+Number(btn.dataset.step);btn.disabled=j<0||j>=list.length;btn.onclick=()=>move(i,j)
  });
  grip.onpointerdown=e=>{
   if(e.button!==0)return;
   e.preventDefault();
   const x=e.clientX,y=e.clientY,id=e.pointerId;
   const bounds=items.map(el=>el.getBoundingClientRect());
   const listeners=new AbortController(),opts={signal:listeners.signal};
   let to=i;
   item.classList.add('dragging');
   const targetAt=ev=>bounds.findIndex(r=>ev.clientX>=r.left&&ev.clientX<=r.right&&ev.clientY>=r.top&&ev.clientY<=r.bottom);
   window.addEventListener('pointermove',ev=>{
    if(ev.pointerId!==id)return;
    item.style.transform='translate('+(ev.clientX-x)+'px,'+(ev.clientY-y)+'px)';
    items[to]?.classList.remove('target');to=targetAt(ev);
    if(to!==i)items[to]?.classList.add('target');
   },opts);
   const stop=()=>{listeners.abort();item.style.transform='';item.classList.remove('dragging');items[to]?.classList.remove('target')};
   window.addEventListener('pointerup',ev=>{
    if(ev.pointerId!==id)return;
    stop();move(i,targetAt(ev));
   },opts);
   window.addEventListener('pointercancel',stop,opts);
   window.addEventListener('blur',stop,opts);
  };
 });
}
function bindFeedback(b){
 const box=$('#feedback');if(!box)return;
 function update(){
  const {score}=shelfData(b);
  box.innerHTML=`<div role="group" aria-label="내 평점"><span>내 평점</span>${[1,2,3,4,5].map(n=>`<button data-score="${n}" aria-pressed="${score===n}" aria-label="${n}점" class="${score>=n?'lit':''}">★</button>`).join('')}</div>
`;
  box.querySelectorAll('[data-score]').forEach(el=>el.onclick=()=>{
   if(!requireWriter())return;
   b.score=score===+el.dataset.score?0:+el.dataset.score;update();void saveBook(b)
  });
 }
 update();
}
const glyph=path=>`<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
let shelfTab='all';
function bindBooks(){$$('[data-book]').forEach(el=>el.onclick=()=>location.hash='series/'+el.dataset.book)}
function $$(s){return [...document.querySelectorAll(s)]}
let resumeTarget=null;
const shelfOwner=()=>user?.uid||offlineOwner||'guest';
const positionKey=key=>'galpi-position-'+shelfOwner()+'-'+key;
// Sample only the displayed local cover. Never upload private artwork.
function matchBanner(feature,b){
 const img=feature.querySelector('.cover img');
 feature.style.removeProperty('--tone');
 feature.style.removeProperty('--hero-ink');
 feature.style.removeProperty('--jacket');
 if(!img)return;
 const art=jackets.get(b.color);
 const url=safeImage(b.cover)||art?.url;
 if(!url)return;
 feature.style.setProperty('--jacket','url("'+url+'") center 32%/cover');
 const paint=()=>{
  if(!feature.contains(img)||!img.naturalWidth)return;
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=16;
  const ctx=canvas.getContext('2d');
  if(!ctx)return;
  ctx.drawImage(img,0,0,16,16);
  const data=ctx.getImageData(0,0,16,16).data;
  const palette=bannerPalette(data);
  feature.style.setProperty('--tone',palette.background);
  feature.style.setProperty('--hero-ink',palette.ink);
 };
 img.loading='eager';
 if(img.complete)paint();else img.addEventListener('load',paint,{once:true});
}
function library(){
 const prefKey='galpi-sort-'+shelfOwner();
 sortMode=localStorage.getItem(prefKey)||'rating';
 const all=displayed(),last=localStorage.getItem('galpi-last-'+shelfOwner());
 const [,bid,cid]=(last||'').split('/');
 const book=all.find(b=>b.id===bid),chapter=book&&publishedChapters(book).find(c=>c.id===cid);
 const aus=['전체',...orderedAUs(all.map(b=>b.au))],pairs=['전체',...new Set(all.flatMap(pairsOf))];
 if(!aus.includes(filter))filter='전체';
 if(!pairs.includes(coupleFilter))coupleFilter='전체';
 const options=(values,current)=>values.map(v=>`<option ${current===v?'selected':''}>${esc(v)}</option>`).join('');
 const groups=groupedSeries(actual());
 if(!all.length)shelfTab='all';
 const active=query||filter!=='전체';
 const recent=book&&chapter?book:null;
 $('#app').innerHTML=`<div class="shelf-bar">
 <div class="tabs"><button data-shelf="all">모든 책</button>${all.length?`<button data-shelf="groups">책장</button><button data-shelf="finished">완결</button>`:''}</div>
 <div class="tools">${all.length?`<button id="find" aria-label="검색 및 분류" aria-expanded="${!!active}" aria-controls="criteria">${glyph('M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0M16 16l5 5')}</button>`:''}
 <button id="new-series" aria-label="새 시리즈" title="새 시리즈">${glyph('M12 4v16M4 12h16')}<span>새 시리즈</span></button></div></div>
 ${all.length?`<div id="criteria" ${active?'':'hidden'}>
 <input type="search" autocomplete="off" id="search" aria-label="서재 검색" placeholder="제목, 커플링, AU, #키워드" value="${esc(query)}">
 <label>AU<select id="au-filter">${options(aus,filter)}</select></label>
 <label>커플링<select id="pair-filter">${options(pairs,coupleFilter)}</select></label>
 <button class="text-btn" id="reset-search">초기화</button></div>
 <div id="titles">
 <div class="pair-strip">${pairs.map(p=>`<button data-pair="${esc(p)}">${esc(p)}</button>`).join('')}</div>
 <section id="spotlight" aria-label="작품 둘러보기"></section>
 ${recent?`<button id="continue-read" class="resume">${cover(book)}<div><small>이어서 읽기</small><strong>${esc(book.title)}</strong><span>${adultBadge(chapter)} ${esc(chapter.title)}</span></div>${glyph('M9 5l7 7-7 7')}</button>`:''}
 <div class="section-heading"><h2 id="shelf-label"></h2><select id="sort" aria-label="정렬"><option value="rating">평점순</option><option value="votes">투표순</option><option value="manual">직접 배치</option><option value="title">제목순</option></select></div>
 <div class="books"></div></div><div id="collections" hidden><div class="section-heading"><h2>책장 <span class="count">${groups.length}</span></h2><button id="new-collection" class="btn small">＋ 묶음 만들기</button></div>${collectionShelf()||'<p class="empty">시리즈 두 편 이상을 묶어 책장을 만들어 보세요.</p>'}</div>`:
 `<section class="first-book"><svg viewBox="0 0 300 170" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true">
 <path fill="var(--paper)" d="M27 109 158 86l102 17v26l-127 26-106-19z"/><path d="m27 109 106 19 127-25m-127 25v27m-99-39 90 16m-90-10 90 16m-90-10 90 16"/>
 <path fill="#a55038" d="m60 120 23 4v36l-11-10-12 6z"/>
 <path fill="var(--soft)" d="m40 90 116-21 116 14v19l-116 23L40 104z"/><path d="m40 90 116 19 116-26m-116 26v16m6-11 103-21m-103 26 103-21"/>
 <path fill="var(--paper)" d="M32 74q22-10 48-23l77-23q28 4 50-9l48 42-102 42Q95 79 32 81z"/><path fill="var(--paper)" d="M32 74q38-8 118 22l102-38q-27-13-52-44-45 23-96 26Q60 29 32 74z"/>
 <path d="M104 40q27 23 46 56m-113-23q47-34 109 21M49 63q38-35 85 19m17 14v7m9-16 82-30m-83 24 78-28m-81 23 77-27m-80 22 75-26m-79 21 74-25m-78 20 74-24m-80 19 75-23"/>
 </svg><h2>첫 시리즈를 만들어 보세요</h2><p>회차를 열어 글을 쓰거나 TXT·마크다운 파일을 가져올 수 있어요.</p><a href="#practice">연습 노트에서 시작하기 →</a></section>`}
 `;
 $('#new-series').onclick=newSeries;
 if(!all.length)return;
 const reset=()=>{query=$('#search').value='';filter=$('#au-filter').value=coupleFilter=$('#pair-filter').value='전체'};
 $('#reset-search').onclick=()=>{reset();draw()};
 $('#find').onclick=()=>{
  const panel=$('#criteria');
  if(shelfTab==='groups'){shelfTab='all';panel.hidden=true}
  panel.hidden=!panel.hidden;
  if(panel.hidden)reset();else $('#search').focus();
  draw();
 };
 $$('[data-shelf]').forEach(el=>el.onclick=()=>{shelfTab=el.dataset.shelf;reset();$('#criteria').hidden=true;draw()});
 if(chapter)$('#continue-read').onclick=()=>{resumeTarget='read/'+book.id+'/'+chapter.id;location.hash=resumeTarget};
 $('#new-collection')?.addEventListener('click',()=>collectionForm());
 $$('[data-collection]').forEach(el=>el.onclick=()=>collectionForm(el.dataset.collection));
 function draw(){
  const term=query.trim().toLowerCase();
  let list=all.filter(b=>(shelfTab!=='finished'||b.status==='완결')&&(filter==='전체'||b.au===filter)&&(coupleFilter==='전체'||pairsOf(b).includes(coupleFilter))&&(term.startsWith('#')?keywords(term).every(k=>hasKeyword(b,k)):[b.title,b.couple,b.au,b.description,...keywordsOf(b)].join(' ').toLowerCase().includes(term)));
  list=rankBooks(list,sortMode);
  const grouped=shelfTab==='groups',limited=term||filter!=='전체'||coupleFilter!=='전체';
  $$('[data-shelf]').forEach(el=>el.setAttribute('aria-pressed',String(el.dataset.shelf===shelfTab)));
  $('#find').setAttribute('aria-expanded',String(!$('#criteria').hidden));
  $('#titles').hidden=grouped;
  $('#collections').hidden=!grouped;
  if(grouped)return;
  if(recent)$('#continue-read').hidden=!!limited||shelfTab!=='all';
  $('#shelf-label').innerHTML=(term?'검색 결과':shelfTab==='finished'?'완결작':coupleFilter!=='전체'?esc(coupleFilter):sortMode==='manual'?'내 순서':'전체 작품')+' <span class="count">'+list.length+'</span>';
  $$('[data-pair]').forEach(el=>{
   el.setAttribute('aria-pressed',String(el.dataset.pair===coupleFilter));
   el.onclick=()=>{coupleFilter=$('#pair-filter').value=el.dataset.pair;draw()};
  });
  const feature=$('#spotlight');
  feature.hidden=!list.length||sortMode==='manual'||!!term;
  let pos=0;
  function show(){
   const b=list[pos];
   feature.className='hero '+jacketTone(b);

   feature.innerHTML=`<button class="feature-book"><div class="feature-copy"><small>${esc(pairsOf(b).join(" · "))}　/　${esc(b.au)}</small>
   <strong>${esc(b.title)}</strong><span>${esc(b.description||b.status+' · '+publishedChapters(b).length+'화')}</span>
   <b>작품 보기　→</b></div>${cover(b)}</button>
   ${list.length>1?`<div class="slider"><button aria-label="이전 작품">‹</button>${pos+1} / ${list.length}<button aria-label="다음 작품">›</button></div>`:''}`;
   matchBanner(feature,b);
   feature.querySelector('.feature-book').onclick=()=>location.hash='series/'+b.id;
   feature.querySelectorAll('.slider button').forEach((btn,i)=>btn.onclick=()=>{pos=(pos+list.length+(i?1:-1))%list.length;show()});
  }
  if(!feature.hidden)show();
  else feature.replaceChildren();
  $('.books').innerHTML=list.map((b,i)=>card(b,i)).join('')||'<div class="empty">조건에 맞는 시리즈가 없어요. <button class="btn small" id="clear-search">전체 보기</button></div>';
  bindBooks();
  if(sortMode==='manual'&&list.length)bindOrder(list,draw);
  $('#clear-search')?.addEventListener('click',()=>{reset();shelfTab='all';draw();$('#find').focus()});
 }
 $('#sort').value=sortMode;
 $('#sort').onchange=e=>{sortMode=e.target.value;localStorage.setItem(prefKey,sortMode);draw()};
 $('#search').oninput=e=>{query=e.target.value;draw()};
 $('#au-filter').onchange=e=>{filter=e.target.value;draw()};
 $('#pair-filter').onchange=e=>{coupleFilter=e.target.value;draw()};
 draw();
}
function requireWriter(){
 if(user&&!authBusy)return true;
 openDialog('<h2>글을 쓰려면 로그인해 주세요</h2><p>이 기기에 보관된 글은 로그인 없이 읽을 수 있습니다. 작성·수정은 Google 계정을 확인한 뒤 시작합니다.</p><div class="dialog-actions"><button class="btn" data-close>닫기</button><button class="btn primary" id="writer-login">Google로 로그인</button></div>');
 $('#writer-login').onclick=()=>{$('#modal').close();void login()};return false;
}
function newSeries(){seriesForm(null)}
function seriesForm(existing){
 if(!requireWriter())return;
 let coverData=existing?.cover||'',imagePending=null;
 const b=existing||{title:'',couple:'크로네리',au:'원작',description:'',color:colors[(books.length+1)%colors.length],status:'연재 중'};
 openDialog(`<h2>${existing?'시리즈 수정':'시리즈 만들기'}</h2><form id="series-form" class="series-form"><label class="field">제목<input name="title" required maxlength="80" value="${esc(b.title)}" placeholder="시리즈 제목"></label><div class="au-fields"><div><label class="field">AU · 세계관<select id="au-choice">${orderedAUs(['현대 AU','해리포터 AU','캠퍼스 AU',b.au,...actual().map(b=>b.au)]).map(a=>`<option value="${esc(a)}" ${a===b.au?'selected':''}>${esc(a)}</option>`).join('')}<option value="__custom">새 AU 직접 입력…</option></select></label><label class="field" id="custom-au-field" hidden>새 AU 이름<input id="custom-au" name="au" maxlength="50" value="${esc(b.au)}" required></label></div></div><div class="pair-editor"><label class="field">커플링 <input name="couple" placeholder="여러 개는 쉼표로 구분" required value="${esc(b.couple)}"></label><div class="tag-list"></div></div><div><label class="field">키워드 태그<input name="keywords" value="${esc(keywordsOf(b).map(t=>'#'+t).join(' '))}" placeholder="#현대물 #재회 #첫사랑" aria-describedby="keyword-help"></label>
 <small id="keyword-help">띄어쓰기나 쉼표로 구분해 주세요. 선택한 태그를 누르면 빠져요.</small>
 <div id="keyword-picks" class="keywords"></div></div><label class="field">소개<textarea name="description" maxlength="500" placeholder="작품 소개 (선택)">${esc(b.description)}</textarea></label><div class="cover-upload"><div id="jacket-preview"></div><div>
 <input type="hidden" name="color" value="${esc(b.color||'sage')}">
 <strong id="jacket-name"></strong>
 <div class="jacket-tools"><button type="button" class="btn small" id="browse-jackets" aria-controls="jacket-panel" aria-expanded="false">표지 고르기</button>
 <button class="btn small" type="button" id="pick-photo">사진 업로드</button><input id="cover-file" hidden type="file" accept="image/jpeg,image/png,image/webp">
 <button class="text-btn" type="button" id="remove-cover">이미지 제거</button></div>
 <small>JPG · PNG · WebP, 최대 15MB</small></div></div>
 <div id="jacket-panel" hidden></div><div><label class="field">연재 상태<select name="status">${['연재 중','완결','잠시 쉬는 중'].map(s=>'<option '+(s===b.status?'selected':'')+'>'+s+'</option>').join('')}</select></label></div>${aiSwitch(b.ai)}<div class="dialog-actions">${existing?'<button type="button" class="text-btn" id="trash-series">시리즈 삭제</button>':''}<button type="button" class="btn" data-close>취소</button><button class="btn primary" id="save-series">${existing?'저장':'만들기'}</button></div></form>`);
 $('#trash-series')?.addEventListener('click',()=>{
  openDialog(`<h2>시리즈 삭제</h2><p>「${esc(b.title)}」와 모든 회차를 휴지통으로 옮길까요? 설정에서 복원할 수 있어요.</p><div class="dialog-actions"><button class="btn" data-close>취소</button><button id="confirm-series-delete" class="btn primary">삭제</button></div>`);
  $('#confirm-series-delete').onclick=async e=>{
   e.target.disabled=true;b.deleted=true;
   if(await saveBook(b)){$('#modal').close();location.hash='library'}
   else {b.deleted=false;e.target.disabled=false}
  };
 });
 const input=$('#series-form').elements.keywords;
 const suggestions=keywords(actual().flatMap(keywordsOf).join(' '));
 function showKeywords(){
  const chosen=keywords(input.value);
  const choices=keywords([...chosen,...suggestions].join(' ')).slice(0,chosen.length+8);
  $('#keyword-picks').innerHTML=choices.map((k,i)=>`<button type="button" aria-pressed="${i<chosen.length}" data-word="${esc(k)}">#${esc(k)}</button>`).join('');
 }
 input.oninput=showKeywords;
 $('#keyword-picks').onclick=e=>{
  const k=e.target.dataset.word;if(!k)return;
  const list=keywords(input.value);
  input.value=(list.includes(k)?list.filter(t=>t!==k):list.concat(k)).map(t=>'#'+t).join(' ');
  showKeywords();
 };
 showKeywords();
 const field=$('#series-form').elements.couple;
 const options=[...new Set(['크로네리','리바안테','바리아','롤란멜린','엩짒','젠짒','베단',...actual().flatMap(pairsOf)])];
 const refreshTags=()=>{
  const chosen=tags(field.value);
  $('.tag-list').innerHTML=options.map((t,i)=>`<button type="button" data-tag="${i}" aria-pressed="${chosen.includes(t)}">${esc(t)}</button>`).join('');
  const panel=$('#jacket-panel');
  if(panel.hidden)panel.replaceChildren();
  else {panel.innerHTML=jacketPicker(field.value,choice.value);refreshJacket()}
 };
 field.oninput=refreshTags;
 $('.tag-list').onclick=e=>{
  const key=e.target.dataset.tag;if(key==null)return;
  const selected=new Set(tags(field.value)),value=options[key];
  if(selected.has(value))selected.delete(value);else selected.add(value);
  field.value=[...selected].join(', ');refreshTags();
  $('.tag-list').querySelectorAll('button')[key].focus({preventScroll:true});
 };
 refreshTags();
 $('#au-choice').onchange=e=>{const custom=e.target.value==='__custom';$('#custom-au-field').hidden=!custom;$('#custom-au').value=custom?'':e.target.value;if(custom)$('#custom-au').focus()};
 const panel=$('#jacket-panel'),toggle=$('#browse-jackets'),choice=$('#series-form').elements.color;
 const uploaded=()=>safeImage(coverData);
 function refreshJacket(){
  const selected=jackets.get(choice.value);
  $('#jacket-preview').innerHTML=cover({title:'',color:choice.value,cover:coverData});
  $('#jacket-name').textContent=uploaded()?'직접 올린 표지':selected?selected.pair+' · '+selected.mood:'기본 일러스트';
  $('#remove-cover').hidden=!uploaded();
  panel.querySelectorAll('[data-jacket]').forEach(el=>el.setAttribute('aria-pressed',String(!uploaded()&&choice.value===el.dataset.jacket)));
 }
 toggle.onclick=()=>{
  if(!panel.children.length)panel.innerHTML=jacketPicker($('#series-form').elements.couple.value.trim(),choice.value);
  panel.hidden=!panel.hidden;
  toggle.setAttribute('aria-expanded',String(!panel.hidden));
  toggle.textContent=panel.hidden?'표지 고르기':'목록 접기';
  refreshJacket();
 };
 panel.onclick=e=>{
  const el=e.target.closest('[data-jacket]');if(!el||imagePending)return;
  choice.value=el.dataset.jacket;coverData='';$('#cover-file').value='';refreshJacket();
  toggle.click();toggle.focus();
 };
 $('#pick-photo').onclick=()=>$('#cover-file').click();
 $('#cover-file').onchange=e=>{
  const file=e.target.files[0];if(!file)return;
  const saveButton=$('#save-series'),input=e.target;
  saveButton.disabled=input.disabled=true;
  imagePending=imageData(file).then(data=>{if(input.isConnected){coverData=data;refreshJacket()}}).catch(e=>toast(e.message)).finally(()=>{saveButton.disabled=input.disabled=false;imagePending=null})
 };
 $('#remove-cover').onclick=()=>{if(!imagePending){coverData='';$('#cover-file').value='';refreshJacket()}};
 refreshJacket();
 $('#series-form').onsubmit=async e=>{e.preventDefault();if(imagePending)await imagePending;const data=Object.fromEntries(new FormData(e.target));data.keywords=keywords(data.keywords);data.couple=tags(data.couple).join(', ');for(const k of ['title','couple','au'])if(!data[k].trim())return toast('제목, AU, 커플링을 입력해 주세요.');const saved=existing||{id:uid(),chapters:[],symbol:'❧'};Object.assign(saved,data,{couple:data.couple.trim(),cover:coverData,ai:data.ai==='on'});if(!existing)books.push(saved);await saveBook(saved);$('#modal').close();if(existing)series(saved);else location.hash='series/'+saved.id};
}
function series(b){
 const episodes=publishedChapters(b),drafts=draftChapters(b);
 const rows=(items,draft)=>items.map((c,i)=>`<div class="chapter">
 <button class="chapter-info" ${draft?'data-edit':'data-read'}="${c.id}">
 <span class="chapter-number">${draft?'초안':String(i+1).padStart(2,'0')}</span>
 <span><strong>${adultBadge(c)} ${esc(c.title||'제목 없음')}</strong><small>${Array.from(c.text).length.toLocaleString()}자 · 약 ${Math.max(1,Math.ceil(c.text.length/500))}분</small></span></button>
 ${!b.sample?`<button class="text-btn" data-edit="${c.id}">편집</button><button class="text-btn remove" data-delete-chapter="${c.id}" aria-label="${esc(c.title)} 삭제">${glyph('M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7')}</button>`:''}</div>`).join('');
 $('#app').innerHTML=`<div class="series-head"><a href="#library">‹ 내 서재</a>${!b.sample?'<button class="text-btn" id="edit-series">작품 정보 수정</button>':''}</div>
 <section class="detail">${cover(b)}<div class="synopsis">
 <div class="meta">${esc(b.au)} · ${esc(pairsOf(b).join(" · "))} ${aiBadge(b)}</div>
 <h1>${esc(b.title)}</h1>
 ${b.collection?`<p>${esc(b.collection.title)} · ${b.collection.order+1}부</p>`:''}
 <p>${esc(b.status)} · 총 ${episodes.length}화</p>
 ${keywordsOf(b).length?`<div class="keywords">${keywordsOf(b).map(k=>`<button data-related="${esc(k)}">#${esc(k)}</button>`).join('')}</div>`:''}
 ${b.description?`<p class="intro">${esc(b.description)}</p>`:''}</div>
 <div class="series-actions"><button class="btn primary" id="start-read" ${episodes.length?'':'hidden'}>첫 화부터 읽기</button>${!b.sample?'<button class="btn" id="add-chapter">＋ 회차 쓰기</button>':''}</div></section>
 ${b.sample?'':'<div id="feedback"></div>'}
 <div class="tabs"><button data-list="published">회차 <span>${episodes.length}</span></button>${!b.sample?`<button data-list="draft">임시저장 <span>${drafts.length}</span></button><button id="manage-episodes" aria-pressed="false">관리</button>`:''}</div>
 <div id="episodes">${rows(episodes,false)||'<p class="empty">서재에 올린 회차가 아직 없어요.</p>'}</div>
 <div id="drafts" hidden>${rows(drafts,true)||'<p class="empty">임시저장한 회차가 없어요.</p>'}</div>`;
 bindFeedback(b);
 const manage=$('#manage-episodes');
 if(manage)manage.onclick=()=>{
  const active=manage.getAttribute('aria-pressed')!=='true';
  manage.setAttribute('aria-pressed',String(active));
  manage.textContent=active?'완료':'관리';
 };
 function selectList(draft){
  $('#episodes').hidden=draft;$('#drafts').hidden=!draft;
  $$('[data-list]').forEach(el=>el.setAttribute('aria-pressed',String((el.dataset.list==='draft')===draft)));
 }
 $$('[data-list]').forEach(el=>el.onclick=()=>selectList(el.dataset.list==='draft'));
 selectList(!episodes.length&&drafts.length>0);
 $$('[data-related]').forEach(el=>el.onclick=()=>{keywordRank=el.dataset.related;location.hash='worlds'});
 $('#start-read').onclick=()=>location.hash=`read/${b.id}/${publishedChapters(b)[0].id}`;$('#add-chapter')?.addEventListener('click',async()=>{if(!requireWriter())return;const c={id:uid(),title:`${liveChapters(b).length+1}화`,text:'',draft:true,updated:Date.now()};b.chapters.push(c);await saveBook(b,c);location.hash=`edit/${b.id}/${c.id}`});$$('[data-read]').forEach(el=>el.onclick=()=>location.hash=`read/${b.id}/${el.dataset.read}`);$$('[data-edit]').forEach(el=>el.onclick=()=>location.hash=`edit/${b.id}/${el.dataset.edit}`);$('#edit-series')?.addEventListener('click',()=>editSeries(b));$$('[data-delete-chapter]').forEach(el=>el.onclick=()=>deleteChapter(b,el.dataset.deleteChapter));}
function editSeries(b){seriesForm(b)}
function edit(b,c){writerViewBlocked=!user||authBusy;if(writerViewBlocked){document.body.classList.remove('editing');series(b);requireWriter();return}if(b.sample){toast('예시 작품입니다. 새 시리즈를 만들어 주세요.');location.hash='series/'+b.id;return}
 mountEditor($('#app'),b,c,{getNotes:()=>references(shelfOwner()),toast,openDialog,uploadFont,openSettings:settings,flush,saveState:async draft=>{if(!requireWriter())return false;await flush();return saveChapterState(c,draft,()=>saveBook(b,c))},changed:async chapter=>{if(chapter){await saveBook(b,chapter);return}pendingEdit=true;clearTimeout(saveTimer);saveTimer=setTimeout(async()=>{pendingEdit=false;const saved=await saveBook(b,c);if(!pendingEdit&&page==='edit'&&currentChapter===c&&$('#draft-status'))$('#draft-status').textContent=saved?'기기에 저장됨':'저장 실패 · 백업 필요'},600)}});
}
function read(b,c,position=0){
 if(!prefs.readerAppearanceV7){prefs.paper="plain";prefs.readerAppearanceV7=true;applyPrefs()}
 const layout=typography(prefs.readerOverride?prefs:c.layout);
 if(!c.draft)localStorage.setItem('galpi-last-'+shelfOwner(),`read/${b.id}/${c.id}`);const m=marks(),key=b.id+'/'+c.id,index=publishedChapters(b).indexOf(c);
 $('#app').innerHTML=`<div class="reader-toolbar"><a href="#series/${b.id}" class="btn small">‹ 회차</a><strong class="reading-name">${esc(b.title)}</strong><span class="meta">${c.draft?'초안 미리보기':(index+1)+' / '+publishedChapters(b).length+'화'}</span><div>${!b.sample?`<a class="btn small" href="#edit/${b.id}/${c.id}">수정</a> `:''}<button class="btn small" id="bookmark">${m[key]?'책갈피 해제':'책갈피'}</button> <button class="btn small" id="reader-paper">종이 질감</button> <button class="btn small" id="reader-options">보기 설정</button></div></div><div class="reader-settings" id="reader-settings" style="display:none">${stepper("font-size","크기",layout.size,12,36,1,"px")}${stepper("line-height","행간",layout.line,1,2.5,.1,"배")}${stepper("letter-space","자간",layout.letter,-2,5,.1,"px")}${stepper("paragraph-space","문단 간격",layout.paragraph,0,3,.1,"em")}<label>폰트 <select id="reader-font"><option value="author">작가 설정</option>${fontOptions(prefs.font||'author')}</select></label><button class="btn small" id="reader-upload">내 폰트 추가</button>${paperPicker(prefs.paper)}<button class="btn small" id="author-layout">원고 설정으로</button><label><input type="checkbox" id="reader-motion" ${prefs.motion!==false?'checked':''}> 움직임</label></div><div class="reader-layout"><article class="reader"><p class="eyebrow">${esc(b.title)} · ${c.draft?'초안 미리보기':(index+1)+'화'} ${aiBadge(b)}</p><h1>${adultBadge(c)} ${esc(c.title)}</h1><div class="reader-text">원고 불러오는 중…</div><div class="reader-bottom">${index>0?`<a class="btn" href="#read/${b.id}/${publishedChapters(b)[index-1].id}">← 이전 화</a>`:'<span></span>'}${index>=0&&index<publishedChapters(b).length-1?`<a class="btn primary" href="#read/${b.id}/${publishedChapters(b)[index+1].id}">다음 화 →</a>`:`<a class="btn" href="#series/${b.id}">목차로</a>`}</div></article><details class="reader-toc"><summary>전체 목차</summary>${publishedChapters(b).map((ch,i)=>`<a class="${ch.id===c.id?'current':''}" href="#read/${b.id}/${ch.id}">${i+1}. ${adultBadge(ch)} ${esc(ch.title)}</a>`).join('')}</details></div>`;
 $('#reader-paper').onclick=paperSettings;$('#reader-font').value=prefs.font||'author';$('#reader-options').onclick=()=>{$('#reader-settings').style.display=$('#reader-settings').style.display==='none'?'flex':'none'};
 $('#bookmark').onclick=()=>{const current=marks();if(current[key])delete current[key];else current[key]={title:c.title,series:b.title};storeMarks(current);$('#bookmark').textContent=current[key]?'책갈피 해제':'책갈피'};
 for(const [id,key] of [['font-size','size'],['line-height','line'],['letter-space','letter'],['paragraph-space','paragraph']])$('#'+id).onchange=e=>{if(!prefs.readerOverride)Object.assign(prefs,typography(c.layout));prefs.readerOverride=true;prefs[key]=typography({[key]:e.target.value})[key];e.target.value=prefs[key];applyPrefs()};bindSteppers($('#reader-settings'));bindPaperPicker($('#reader-settings'),prefs,applyPrefs);$('#author-layout').onclick=()=>{prefs.readerOverride=false;prefs.font='author';read(b,c)};
 $('#reader-font').onchange=e=>{prefs.font=e.target.value;applyPrefs()};$('#reader-upload').onclick=()=>uploadFont(()=>{prefs.font='custom';$('#reader-font').value='custom';applyPrefs()});$('#reader-motion').onchange=e=>{prefs.motion=e.target.checked;applyMotion(prefs);localStorage.setItem('galpi-prefs',JSON.stringify(prefs))};
 const textPanel=$('.reader-text');
 $('.reader-toc .current')?.addEventListener('click',e=>{e.preventDefault();scrollTo(0,0)});
 applyPrefs();
 manuscriptJob({type:'render',text:c.text,marks:c.marks,characters:b.characters||[],markdown:true}).then(html=>{
  if(!textPanel.isConnected)return;
  textPanel.innerHTML=html||'아직 원고가 없습니다.';
  requestAnimationFrame(()=>{if(textPanel.isConnected)scrollTo(0,position)});
 }).catch(e=>toast(e.message));
}
function applyPrefs(){
 applyPaper(prefs);applyMotion(prefs);
 if(page==='read'&&currentChapter&&$('.reader')){const chapter=currentChapter,reader=$('.reader');setTypography(reader,prefs.readerOverride?prefs:chapter.layout);reader.style.setProperty('--page-padding',(chapter.padding??60)+'px');reader.style.maxWidth=(chapter.width||800)+'px';reader.style.textAlign=chapter.align||'left';const font=prefs.font&&prefs.font!=='author'?prefs.font:chapter.font||'kopub';reader.style.setProperty('--reading-font',FONT_PRESETS[font]?.family||FONT_PRESETS.kopub.family);$('.reader-text')?.classList.toggle('font-override',!!prefs.font&&prefs.font!=='author')}
 localStorage.setItem('galpi-prefs',JSON.stringify(prefs));
}
let midnightTimer;
function ballot(){
 const all=rankBooks(actual(),'votes');
 const ownerId=shelfOwner(),day=voteDay(),receiptKey=['daily-top3',ownerId];
 let completed=books.some(b=>b.topDay===day);
 let candidates=[],winner=null,top=true,chosen=[],saving=false;
 const tomorrow=Date.parse(day+'T00:00:00+09:00')+86400000;
 midnightTimer=setTimeout(()=>{if(page==='vote')route()},Math.max(1,tomorrow-Date.now()+50));
 const key='moonlit-draw-'+shelfOwner();
 let history;
 try{history=JSON.parse(sessionStorage.getItem(key))}catch{}
 if(history?.day!==voteDay())history={day:voteDay(),order:[]};
 function deal(pool){
  const order=history.order;
  const sorted=pool.map(b=>({b,seen:order.indexOf(b.id),tie:Math.random()}))
   .sort((a,b)=>a.seen-b.seen||a.tie-b.tie);
  const pair=sorted.slice(0,2).map(x=>x.b);
  history.order=order.filter(id=>pool.some(b=>b.id===id)&&!pair.some(b=>b.id===id)).concat(pair.map(b=>b.id));
  try{sessionStorage.setItem(key,JSON.stringify(history))}catch{}
  return pair;
 }
 async function submitThree(){
  if(saving||completed||!requireWriter()||chosen.length!==3)return;
  if(user.uid!==ownerId||day!==voteDay()||chosen.some(b=>!actual().includes(b)))return route();
  const owner=user.uid;
  saving=true;
  const updated=chosen.map(b=>({...b,updated:Date.now(),topDay:day,votes:shelfData(b).votes+1}));
  $$('.ballot button').forEach(x=>x.disabled=true);
  try{
   // Serialize the daily receipt and all three increments across tabs.
   const write=new Promise((resolve,reject)=>{
    const tx=db.transaction('books','readwrite'),store=tx.objectStore('books');
    tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
    const check=store.get(receiptKey);
    check.onsuccess=()=>{
     if(check.result?.day===day){completed=true;tx.abort();return}
     try{
      store.put({key:receiptKey,day});
      for(const book of updated)store.put({key:owner+':'+book.id,owner,book});
     }catch{tx.abort()}
    };
   });
   localWrites.add(write);
   try{await write}finally{localWrites.delete(write)}
   if(owner!==user?.uid)return;
   updated.forEach((row,i)=>{Object.assign(chosen[i],row);recordDirty(chosen[i])});
   clearTimeout(cloudTimer);cloudTimer=setTimeout(syncDirty,1800);
   toast('세 작품에 한 표씩 반영했어요.');
   completed=true;chosen=[];scrollTo(0,0);
  }catch{if(completed){await loadLocal();return route()}toast('투표를 저장하지 못했어요. 다시 시도해 주세요.')}finally{saving=false}
  if(page==='vote'&&owner===user?.uid)draw();
 }

 function draw(){
  const available=all.filter(b=>b.lastVote!==voteDay());
  if(!top&&!winner&&!candidates.length&&available.length>=2){
   candidates=deal(available);
  }
  const duel=candidates.length===2;
  const heading=winner?'오늘의 선택':available.length<2?(all.length<2?'두 작품부터 투표할 수 있어요':'오늘의 투표를 마쳤어요'):'지금 더 읽고 싶은 작품은?';
  const choice=(b,i)=>`<button type="button" data-pick="${i}" aria-label="${esc(b.title)}에 투표">${cover(b)}<strong>${esc(b.title)}</strong><small>${esc(pairsOf(b).join(' · '))}</small></button>`;
  $('#app').innerHTML=`<section class="ballot">
   <div class="tabs vote-tabs"><button id="top-tab" aria-pressed="${top}">오늘의 TOP 3</button><button id="duel-tab" aria-pressed="${!top}">두 작품 대결</button></div>
   <h1>${top?(completed?'오늘의 TOP 3 투표 완료':'오늘의 세 작품을 골라 주세요'):heading}</h1>
   <p>${top?(completed?'한국 시간 자정부터 다시 투표할 수 있어요.':'하루 한 번, 세 작품에 한 표씩 · 한국 시간 자정 기준'):'대결은 TOP 3와 별개로 작품마다 하루 한 표씩 줄 수 있어요.'}</p>
   ${top?`<div class="trio">
    ${completed?`<div class="top-results">${all.filter(b=>b.topDay===day).map(b=>`<a href="#series/${esc(b.id)}">${cover(b)}<strong>${esc(b.title)}</strong></a>`).join('')}</div>`:
    all.length<3?'<p>서재에 작품이 세 편 이상 있어야 투표할 수 있어요. <a href="#library">서재 열기</a></p>':
    `<div class="top-grid">${all.map((b,i)=>`<button data-top="${i}" aria-pressed="${chosen.includes(b)}">${cover(b)}<span class="pick-mark" aria-hidden="true">${glyph('M5 12l5 5L19 7')}</span><strong>${esc(b.title)}</strong><small>${esc(pairsOf(b).join(' · '))}</small></button>`).join('')}</div>
    <div class="top-actions"><button class="btn primary" id="send-three" aria-live="polite" disabled>세 작품에 투표하기 · 0/3</button></div>`}</div>`:
    winner?`<a class="winner" href="#series/${winner.id}">${cover(winner)}<strong>${esc(winner.title)}</strong>작품 보기 ›</a>`:
    available.length>=2?`<div class="match ${duel?'duel':''}">${candidates.map(choice).join(duel?'<b aria-hidden="true">VS</b>':'')}</div>`:
    '<a class="btn" href="#library">내 서재로</a>'}
   ${!top&&available.length>=2?`<div class="ballot-tools"><button class="btn" id="choose-pool">후보 고르기</button>
   ${winner||available.length>2||!duel?`<button class="btn primary" id="shuffle">${winner?'다음 대결':'다른 두 작품'}</button>`:''}</div>`:''}
   ${all.length?`<section class="standings"><h2>누적 득표</h2>${rankBooks(all,'votes').map((b,i)=>`<a href="#series/${b.id}"><b>${i+1}</b>${cover(b)}<strong>${esc(b.title)}</strong><span>${(top?b.topDay:b.lastVote)===day?'오늘 선택 · ':''}${shelfData(b).votes}표</span></a>`).join('')}</section>`:''}
  </section>`;
  $('#top-tab').onclick=()=>{if(!top){top=true;draw()}};
  $('#duel-tab').onclick=()=>{if(top){top=false;draw()}};
  function refresh(){
   const submit=$('#send-three');if(!submit)return;
   submit.disabled=chosen.length!==3;
   submit.textContent='세 작품에 투표하기 · '+chosen.length+'/3';
  }
  refresh();
  $$('[data-top]').forEach(el=>el.onclick=()=>{
   const b=all[+el.dataset.top];
   if(chosen.includes(b))chosen=chosen.filter(x=>x!==b);
   else if(chosen.length<3)chosen.push(b);
   else return toast('먼저 선택한 작품을 해제해 주세요.');
   el.setAttribute('aria-pressed',String(chosen.includes(b)));
   refresh();
  });
  $('#send-three')?.addEventListener('click',submitThree);
  $('#shuffle')?.addEventListener('click',()=>{candidates=deal(available);winner=null;draw()});
  $('#choose-pool')?.addEventListener('click',()=>{
   openDialog(`<h2>후보 고르기</h2><p>두 작품 이상 골라 주세요.</p>
   ${available.map((b,i)=>`<label class="pool-item"><input type="checkbox" value="${i}" ${candidates.includes(b)?'checked':''}>${cover(b)}<strong>${esc(b.title)}</strong></label>`).join('')}
   <div class="dialog-actions"><button class="btn" data-close>취소</button><button class="btn primary" id="start-match"></button></div>`);
   const submit=$('#start-match'),selected=()=>Array.from($$('.pool-item input:checked'),el=>available[+el.value]);
   const update=()=>{const count=selected().length;submit.disabled=count<2;submit.textContent=count+'개로 투표하기'};
   $$('.pool-item input').forEach(el=>el.onchange=update);update();
   submit.onclick=()=>{candidates=selected();winner=null;$('#modal').close();draw()};
  });
  $$('[data-pick]').forEach(el=>el.onclick=async()=>{
   if(!requireWriter())return;
   const b=candidates[+el.dataset.pick],prior=shelfData(b);
   if(!books.includes(b)||!voteOnce(b))return route();
   $$('.ballot button').forEach(x=>x.disabled=true);
   if(await saveBook(b)){winner=b;candidates=[]}
   else {b.votes=prior.votes;b.lastVote=prior.lastVote}
   if(page==='vote'&&books.includes(b)){draw();scrollTo(0,0)}
  });
 }
 const check=db.transaction('books').objectStore('books').get(receiptKey);
 check.onsuccess=()=>{
  if(!saving&&!completed&&check.result?.day===day&&page==='vote'&&ownerId===shelfOwner()&&day===voteDay()){
   completed=true;draw();
  }
 };
 draw();
}
let shelfObserver;
function worlds(){
 const all=displayed(),groups=new Map();
 for(const book of all)for(const pair of pairsOf(book)){
  if(!groups.has(pair))groups.set(pair,[]);
  groups.get(pair).push(book);
 }
 const words=keywords(all.flatMap(keywordsOf).join(' '));
 keywordRank=words.find(k=>k.toLowerCase()===keywordRank.toLowerCase())||'';
 $('#app').innerHTML=`<div class="ranking">
 <div class="page-heading"><h1>커플링</h1><select id="sort" aria-label="정렬"><option value="rating">평점순</option><option value="votes">투표순</option></select>
 <button class="text-btn" id="new-series">＋ 새 시리즈</button></div>
 <div id="rank-tags" class="keywords" role="group" aria-label="키워드 선택" ${words.length?'':'hidden'}>
 ${words.map(k=>`<button data-keyword="${esc(k)}">#${esc(k)}</button>`).join('')}</div>
 <div id="pair-shelves"></div></div>`;
 $('#new-series').onclick=newSeries;
 $('#sort').value=rankOrder;
 $('#sort').onchange=e=>{rankOrder=e.target.value;draw()};
 const bar=$('#rank-tags');
 bar.onclick=e=>{
  const k=e.target.dataset.keyword;if(!k)return;
  keywordRank=keywordRank===k?'':k;draw();
 };
 function draw(){
  shelfObserver?.disconnect();
  bar.querySelectorAll('button').forEach(btn=>btn.setAttribute('aria-pressed',String(btn.dataset.keyword===keywordRank)));
  const sections=[...groups].sort((a,b)=>b[1].length-a[1].length);
  $('#pair-shelves').innerHTML=sections.map(([pair,books],i)=>{
   const list=rankBooks(books.filter(b=>!keywordRank||hasKeyword(b,keywordRank)),rankOrder);
   if(!list.length)return '';
   return `<section class="pair-shelf" aria-labelledby="pair-${i}">
    <div class="section-heading"><h2 id="pair-${i}"><button data-couple="${esc(pair)}" aria-label="${esc(pair)} 서재에서 전체 보기">${esc(pair)} <span class="count">${list.length}편</span>${glyph('M9 5l7 7-7 7')}</button></h2>
    <div class="row-controls" hidden><button aria-label="${esc(pair)} 이전 작품">${glyph('M15 5l-7 7 7 7')}</button><button aria-label="${esc(pair)} 다음 작품">${glyph('M9 5l7 7-7 7')}</button></div></div>
    <div class="book-rail">${list.map((b,j)=>card(b,j,true)).join('')}</div></section>`;
  }).join('')||'<p class="empty">시리즈에 커플링을 지정하면 여기에 작품이 모여요.</p>';
  bindBooks();
  $$('[data-couple]').forEach(btn=>btn.onclick=()=>{
   filter='전체';coupleFilter=btn.dataset.couple;query=keywordRank?'#'+keywordRank:'';shelfTab='all';location.hash='library';
  });
  if(window.ResizeObserver)shelfObserver=new ResizeObserver(entries=>entries.forEach(({target})=>target.onscroll?.()));
  $$('.book-rail').forEach(rail=>{
   const controls=rail.previousElementSibling.lastElementChild,[prev,next]=controls.children;
   rail.onscroll=()=>{
    const max=rail.scrollWidth-rail.clientWidth;
    controls.hidden=max<=1;prev.disabled=rail.scrollLeft<1;next.disabled=rail.scrollLeft>=max-1;
   };
   prev.onclick=()=>rail.scrollBy(-rail.clientWidth,0);
   next.onclick=()=>rail.scrollBy(rail.clientWidth,0);
   rail.onscroll();shelfObserver?.observe(rail);
  });
 }
 draw();
 const active=bar.querySelector('[aria-pressed=true]');
 if(active)bar.scrollLeft=active.offsetLeft-bar.offsetLeft;
}
function writing(){
 const list=actual(),drafts=list.flatMap(b=>draftChapters(b).map(c=>({b,c}))).sort((a,b)=>b.c.updated-a.c.updated);
 $('#app').innerHTML=`<div class="title-row"><h1>집필실</h1><button class="btn primary" id="new-series">＋ 새 시리즈</button></div>
 <div class="studio"><section><h2>임시저장 <span class="count">${drafts.length}</span></h2>
 ${drafts.map(({b,c})=>`<a class="saved-row" href="#edit/${b.id}/${c.id}">${cover(b)}<div><small>${esc(b.title)}</small><strong>${adultBadge(c)} ${esc(c.title||'제목 없음')}</strong><small>${Array.from(c.text).length.toLocaleString()}자 · ${new Date(c.updated||b.updated).toLocaleDateString('ko-KR')}</small></div><span>이어 쓰기 ›</span></a>`).join('')||'<p class="empty">새 회차를 쓰면 여기에 자동 저장돼요.</p>'}</section>
 <section><h2>작품 관리 <span class="count">${list.length}</span></h2>${list.map(b=>`<a class="saved-row" href="#series/${b.id}">${cover(b)}<div><strong>${esc(b.title)}</strong><small>${esc(b.au)} · ${publishedChapters(b).length}화</small></div><span>›</span></a>`).join('')||'<p class="empty">새 시리즈로 시작해 보세요.</p>'}</section></div>`;
 $('#new-series').onclick=newSeries;
}
function bookmarks(){
 const list=Object.keys(marks()).map(key=>{
  const [bid,cid]=key.split('/'),b=displayed().find(x=>x.id===bid),c=b&&liveChapters(b).find(x=>x.id===cid);
  return c?`<a class="saved-row" href="#read/${key}">${cover(b)}<div><small>${esc(b.title)}</small><strong>${adultBadge(c)} ${esc(c.title)}</strong><small>${esc(pairsOf(b).join(" · "))} · ${esc(b.au)}</small></div><span>읽기 ›</span></a>`:'';
 }).filter(Boolean);
 $('#app').innerHTML=`<div class="page-heading"><h1>책갈피 <span class="count">${list.length}</span></h1></div><div class="mark-list">${list.join('')||'<p class="empty">읽기 화면에서 책갈피를 누르면 이곳에 회차가 모여요. <a href="#library">서재로 →</a></p>'}</div>`;
}
function exportBooks(list=actual()){const blob=new Blob([JSON.stringify({format:'galpi',version:1,books:list.map(b=>({...b,chapters:b.chapters.filter(c=>!c.purged)}))},null,2)],{type:'application/json'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='galpi-backup-'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}
async function inspectStoredBooks(){
 await flush();
 try{
 const records=(await localRecords()).filter(r=>!r.book.purged),owner=user?.uid||offlineOwner||'guest';
 const current=records.filter(r=>r.owner===owner).map(r=>r.book),guest=records.filter(r=>r.owner==='guest').map(r=>r.book),other=records.filter(r=>r.owner!==owner&&r.owner!=='guest').length;
 const count=list=>list.reduce((n,b)=>n+liveChapters(b).length,0);
 openDialog('<h2>기기 보관 원고 확인</h2><p>이 주소의 Chrome 저장소를 읽기만 했습니다. 원고를 삭제하거나 옮기지 않습니다.</p><p><strong>'+esc(user?.email||(offlineOwner?'마지막 계정의 기기 서재':'로그인 전 기기 서재'))+'</strong><br>시리즈 '+current.length+'개 · 회차 '+count(current)+'개</p>'+(owner!=='guest'?'<p>로그인 전에 쓴 원고: 시리즈 '+guest.length+'개 · 회차 '+count(guest)+'개</p>':'')+(other?'<p>다른 계정의 기기 보관 시리즈 '+other+'개가 있습니다. 원래 글을 쓴 Google 계정으로 로그인하면 확인할 수 있습니다.</p>':'')+'<p>다른 주소·기기·Chrome 프로필의 원고는 여기서 확인할 수 없습니다. Google 원고는 원래 계정으로 로그인해야 불러옵니다.</p><div class="actions">'+(current.length?'<button class="btn" id="recover-current">현재 서재 백업</button>':'')+(owner!=='guest'&&guest.length?'<button class="btn" id="recover-guest">로그인 전 원고 백업</button>':'')+'</div><div class="dialog-actions"><button class="btn primary" data-close>닫기</button></div>');
 $('#recover-current')?.addEventListener('click',()=>exportBooks(current));$('#recover-guest')?.addEventListener('click',()=>exportBooks(guest));
 }catch{toast('기기 저장소를 읽지 못했어요. 사이트 데이터를 지우지 말고 접속 상태를 확인해 주세요.')}
}
function paperSettings(){
 openDialog('<h2>종이 질감</h2>'+paperPicker(prefs.paper)+'<p>선택한 종이를 읽기와 편집에 함께 적용합니다.</p><div class="dialog-actions"><button class="btn primary" data-close>닫기</button></div>');
 $('#modal .paper-picker').open=true;bindPaperPicker($('#modal'),prefs,applyPrefs);
}
function settings(){openDialog(`<h2>설정</h2>${paperPicker(prefs.paper)}<p>갈피 v0.24.0 · 개인 서재</p><button class="btn small" id="check-update">업데이트 확인</button><p>${user?'Google 계정: '+esc(user.email):'기기에 보관된 원고를 읽고 있습니다. 작성·수정할 때는 Google 로그인이 필요합니다.'}</p><div class="notice">${user?'내 계정의 원고만 불러옵니다. 화면 위에서 클라우드 저장 상태를 확인할 수 있어요.':'마지막으로 열었던 서재를 이 기기에서 바로 읽습니다. 로그인 전에 쓴 원고는 기기 보관 원고 확인에서 백업할 수 있습니다.'}</div><div class="actions"><button class="btn" id="google-action">${user?'로그아웃':'Google로 로그인'}</button><button class="btn" id="storage-check">기기 보관 원고 확인</button><button class="btn" id="backup">원고 백업</button><button class="btn" id="trash">휴지통</button><button class="btn" id="restore">백업 가져오기</button></div><p style="margin-top:20px">회차당 최대 18만 자 · 자동 저장 0.6초<br>책갈피와 읽기 위치, 글꼴 설정은 이 기기에 보관합니다.</p><p><a href="fonts/LICENSE-KoPub.md" target="_blank">KoPubWorld 서체 이용 약관</a> · 문화체육관광부 / 한국출판인회의</p><div class="dialog-actions"><button class="btn primary" data-close>닫기</button></div>`);bindPaperPicker($('#modal'),prefs,applyPrefs);$('#check-update').onclick=async()=>{await flush();await checkForUpdate(toast)};$('#google-action').onclick=async()=>{if(!user){await login();$('#modal').close();return}await flush();if(user){if(dirty.size&&!confirm('아직 클라우드에 저장되지 않은 원고가 있어요. 기기에는 보관됩니다. 로그아웃할까요?'))return;explicitLogout=true;localStorage.removeItem('galpi-last-owner');await firebase.signOut(firebase.auth)}else await login();$('#modal').close()};$('#storage-check').onclick=inspectStoredBooks;$('#trash').onclick=trash;$('#backup').onclick=()=>exportBooks();$('#restore').onclick=()=>{if(!requireWriter())return;const input=document.createElement('input');input.type='file';input.accept='.json';input.onchange=async()=>{const file=input.files[0];if(!file)return;try{if(file.size>30000000)throw Error();const data=JSON.parse(await file.text());if(data.format!=='galpi'||!Array.isArray(data.books))throw Error();const groupIds=new Map();const clean=data.books.map(b=>{if(typeof b.title!=='string'||typeof b.couple!=='string'||typeof b.au!=='string'||!Array.isArray(b.chapters))throw Error();const collection=cleanCollection(b.collection);if(collection){if(!groupIds.has(collection.id))groupIds.set(collection.id,uid());collection.id=groupIds.get(collection.id)}return {...shelfData(b),collection,id:uid(),title:b.title.slice(0,80),couple:tags(b.couple).join(', '),au:b.au.slice(0,50),description:String(b.description||'').slice(0,500),ai:b.ai===true,cover:safeImage(b.cover),characters:Array.isArray(b.characters)?b.characters.slice(0,6).filter(p=>/^[a-zA-Z0-9-]+$/.test(p.id)).map(p=>({id:p.id,name:String(p.name||'인물').slice(0,30),photo:safeImage(p.photo)})):[],color:(colors.includes(b.color)||jackets.has(b.color))?b.color:'sage',symbol:symbols.includes(b.symbol)?b.symbol:'❧',status:['연재 중','완결','잠시 쉬는 중'].includes(b.status)?b.status:'연재 중',updated:Date.now(),chapters:b.chapters.filter(c=>!c.purged).map(c=>{if(typeof c.text!=='string'||c.text.length>180000||typeof c.title!=='string')throw Error();return {draft:c.draft===true,adult:c.adult===true,deleted:c.deleted===true,id:uid(),title:c.title.slice(0,100),text:c.text,font:FONT_PRESETS[c.font]?c.font:'serif',marks:cleanMarks(c.marks,c.text.length),layout:typography(c.layout),width:[640,800,1000].includes(c.width)?c.width:800,padding:Math.max(16,Math.min(120,Number(c.padding)||60)),align:['left','center','right'].includes(c.align)?c.align:'left',updated:Date.now()}})}});for(const b of clean){books.push(b);await saveBook(b);for(const c of b.chapters)if(user)recordDirty(b,c)}await syncDirty();$('#modal').close();route();toast(clean.length+'개 시리즈를 새 사본으로 가져왔어요.')}catch{toast('갈피 백업 파일인지 확인해 주세요. 회차는 최대 18만 자입니다.')}};input.click()}}
let routeSequence=0;
if('scrollRestoration' in history)history.scrollRestoration='manual';
async function route(){commitPosition();writerViewBlocked=false;const seq=++routeSequence;await flush();if(seq!==routeSequence)return;const [next,bid,cid]=location.hash.slice(1).split('/');const resume=resumeTarget===location.hash.slice(1);resumeTarget=null;clearTimeout(midnightTimer);shelfObserver?.disconnect();page=next||'library';document.body.dataset.page=page;currentBook=displayed().find(b=>b.id===bid);currentChapter=liveChapters(currentBook||{chapters:[]}).find(c=>c.id===cid);document.body.classList.toggle('reading',page==='read');applyPrefs();document.body.classList.toggle('editing',page==='edit');$$('[data-nav]').forEach(a=>a.classList.toggle('active',a.dataset.nav===page||a.dataset.nav==='library'&&['series','read'].includes(page)||a.dataset.nav==='writing'&&page==='edit'));scrollTo(0,0);if(['series','read','edit'].includes(page)&&(!currentBook||(page!=='series'&&!currentChapter))){$('#app').innerHTML='<div class="empty">이 이야기를 찾을 수 없어요.<br><a href="#library">서재로 돌아가기 →</a></div>';return}if(page==='series')series(currentBook);else if(page==='edit')edit(currentBook,currentChapter);else if(page==='read')read(currentBook,currentChapter,resume?Number(localStorage.getItem(positionKey(bid+'/'+cid)))||0:0);else if(page==='vote')ballot();else if(page==='worlds')worlds();else if(page==='writing')writing();else if(page==='bookmarks')bookmarks();else if(page==='practice')practice();else library()}
$('#account').onclick=()=>user?settings():login();$('#settings').onclick=settings;window.addEventListener('hashchange',route);let scrollTimer,pendingPosition;
function commitPosition(){
 clearTimeout(scrollTimer);
 if(pendingPosition)localStorage.setItem(pendingPosition.key,String(pendingPosition.pos));
 pendingPosition=null;
}
window.addEventListener('pagehide',commitPosition);
window.addEventListener('scroll',()=>{if(page!=='read'||!currentBook||!currentChapter)return;const key=positionKey(currentBook.id+'/'+currentChapter.id);pendingPosition={key,pos:scrollY};clearTimeout(scrollTimer);scrollTimer=setTimeout(commitPosition,200)},{passive:true});window.addEventListener('beforeunload',e=>{if(pendingEdit&&page==='edit'){clearTimeout(saveTimer);saveTimer=null;putLocal(currentBook).catch(()=>{});}if(localWrites.size||dirty.size){e.preventDefault();e.returnValue=''}});document.addEventListener('visibilitychange',()=>{if(document.hidden)flush()});window.addEventListener('online',()=>{if(cloudReady)syncDirty();else if(firebase?.refresh)firebase.refresh();else initFirebase()});
setupInstall(openDialog,toast);
try{await initDB();await restoreFont();status(offlineOwner?'기기 서재 · 로그인 확인 중':'로그인 전 기기 서재');await route();initFirebase()}catch(error){console.error('Galpi initialization failed',error);status('앱 시작 오류');$('#app').innerHTML='<div class="empty">앱을 시작하지 못했어요. 창을 다시 열어 주세요. 문제가 계속되면 일반 브라우저에서 접속해 주세요.</div>'}

function aiBadge(b){return b.ai===true?'<span class="ai-badge">AI 소설</span>':''}
function aiSwitch(value){return `<label class="check-row"><input type="checkbox" name="ai" ${value?'checked':''}><span>AI 소설 <small>작품에 작게 표시합니다</small></span></label>`}
function fontOptions(selected){return Object.entries(FONT_PRESETS).map(([key,f])=>`<option value="${key}" ${key===selected?'selected':''}>${f.name}</option>`).join('')}
async function restoreFont(){try{const buffer=await new Promise((res,rej)=>{const r=db.transaction('fonts').objectStore('fonts').get('custom');r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)});if(buffer){const font=new FontFace('GalpiCustom',buffer);await font.load();document.fonts.add(font)}}catch{toast('내 폰트를 불러오지 못해 기본 폰트를 사용합니다.')}}
function uploadFont(done){const input=document.createElement('input');input.type='file';input.accept='.woff2,.woff,.ttf,.otf';input.onchange=async()=>{const file=input.files[0];if(!file)return;if(file.size>5*1024*1024)return toast('폰트 파일은 5MB 이하로 선택해 주세요.');try{const buffer=await file.arrayBuffer();const font=new FontFace('GalpiCustom',buffer);await font.load();await new Promise((res,rej)=>{const t=db.transaction('fonts','readwrite');t.objectStore('fonts').put(buffer,'custom');t.oncomplete=res;t.onerror=()=>rej(t.error)});for(const f of document.fonts)if(f.family==='GalpiCustom')document.fonts.delete(f);document.fonts.add(font);done();toast('내 폰트를 이 브라우저에 저장했어요. 다른 기기에서는 다시 추가해 주세요.')}catch{toast('읽을 수 없는 폰트 파일입니다. WOFF2, WOFF, TTF, OTF를 확인해 주세요.')}};input.click()}
function practice(){writerViewBlocked=!user||authBusy;if(writerViewBlocked){$('#app').innerHTML='<div class="empty">연습 노트는 로그인 후 작성할 수 있습니다.</div>';requireWriter();return}mountPractice($('#app'),{owner:user?.uid||offlineOwner||'guest',toast,onUse:async h=>{const c={id:uid(),title:h.title,text:h.text,draft:true,marks:[],font:'serif',updated:Date.now()};const b={id:uid(),title:h.title,couple:'미분류',au:'연습에서 시작',description:'연습 노트에서 가져온 원고',color:'butter',symbol:'❧',status:'연재 중',ai:false,chapters:[c],updated:Date.now()};books.push(b);await saveBook(b,c);location.hash='edit/'+b.id+'/'+c.id}})}

function collectionShelf(){return groupedSeries(actual()).map(group=>`<section class="collection-shelf"><div class="section-heading"><h2>${esc(group.title)} <span class="count">${group.books.length}부작</span></h2><button class="text-btn" data-collection="${esc(group.id)}">묶음 편집</button></div><ol>${group.books.map((b,i)=>`<li><a href="#series/${b.id}">${cover(b)}<span>${i+1}부</span><strong>${esc(b.title)}</strong><small>${esc(b.au)}</small></a></li>`).join('')}</ol></section>`).join('')}
function collectionForm(id){
 if(!requireWriter())return;
 const group=groupedSeries(actual()).find(g=>g.id===id),groupId=group?.id||uid();
 openDialog(`<h2>${group?'묶음 편집':'시리즈 묶음 만들기'}</h2><form id="collection-form"><label class="field">묶음 이름<input id="collection-name" required maxlength="80" value="${esc(group?.title||'')}" placeholder="예: 우리의 계절 3부작"></label><p>기존 시리즈를 선택하고 순서를 정해 주세요. 시리즈는 한 묶음에 속하며, 원고는 그대로 보관됩니다.</p><div class="collection-choices">${actual().map((b,i)=>`<div><label><input type="checkbox" name="member" value="${b.id}" ${b.collection?.id===groupId?'checked':''}>${esc(b.title)}</label><input type="number" min="1" max="999" data-order="${b.id}" value="${b.collection?.id===groupId?b.collection.order+1:i+1}" aria-label="${esc(b.title)} 묶음 순서"></div>`).join('')}</div><div class="dialog-actions">${group?'<button class="btn" type="button" id="ungroup">묶음 해제</button>':''}<button class="btn" type="button" data-close>취소</button><button class="btn primary">저장</button></div></form>`);
 $('#collection-form').onsubmit=async e=>{e.preventDefault();const selected=[...e.target.querySelectorAll('[name=member]:checked')].map(el=>books.find(b=>b.id===el.value)).sort((a,b)=>Number(e.target.querySelector(`[data-order="${a.id}"]`).value)-Number(e.target.querySelector(`[data-order="${b.id}"]`).value));if(!selected.length)return toast('묶을 시리즈를 하나 이상 선택해 주세요.');const title=$('#collection-name').value.trim();if(!title)return;const affected=actual().filter(b=>b.collection?.id===groupId||selected.includes(b));for(const b of affected){b.collection=selected.includes(b)?{id:groupId,title,order:selected.indexOf(b)}:null;await saveBook(b)}$('#modal').close();library();toast('시리즈 묶음을 저장했습니다.')};
 $('#ungroup')?.addEventListener('click',async()=>{for(const b of actual().filter(b=>b.collection?.id===groupId)){b.collection=null;await saveBook(b)}$('#modal').close();library();toast('묶음을 해제했습니다. 시리즈는 그대로 있어요.')});
}
function deleteChapter(book,id){
 if(!requireWriter())return;
 const chapter=book.chapters.find(c=>c.id===id);if(!chapter)return;
 openDialog(`<h2>회차 삭제</h2><p>「${esc(chapter.title)}」를 회차 목록에서 삭제할까요?</p><p>설정의 휴지통에서 다시 복원할 수 있습니다.</p><div class="dialog-actions"><button class="btn" data-close>취소</button><button class="btn primary" id="confirm-chapter-delete">삭제</button></div>`);
 $('#confirm-chapter-delete').onclick=async()=>{await flush();chapter.deleted=true;await saveBook(book,chapter);$('#modal').close();series(book);toast('휴지통으로 옮겼습니다.')};
}
function trash(){
 const entries=books.filter(b=>!b.sample&&!b.purged).flatMap(book=>book.deleted?[{book}]:
  book.chapters.filter(c=>c.deleted===true&&!c.purged).map(c=>({book,c})));
 openDialog(`<h2>휴지통</h2>${entries.length?entries.map(({book,c},i)=>`<div class="saved-row"><div><small>${c?esc(book.title):'시리즈 전체'}</small><strong>${esc(c?c.title:book.title)}</strong></div><button class="btn small" data-recover="${i}">복원</button></div>`).join(''):'<p>휴지통이 비어 있어요.</p>'}
 <div class="dialog-actions"><button class="btn" data-close>닫기</button>${entries.length?'<button class="btn" id="purge">휴지통 비우기</button>':''}</div>`);
 $$('[data-recover]').forEach(el=>el.onclick=async()=>{
  if(!requireWriter())return;
  const {book,c}=entries[+el.dataset.recover];el.disabled=true;
  const target=c||book;target.deleted=false;
  if(!await saveBook(book,c))target.deleted=true;
  trash();await route();
 });
 $('#purge')?.addEventListener('click',()=>{
  if(!requireWriter())return;
  openDialog(`<h2>휴지통을 비울까요?</h2><p>휴지통의 ${entries.length}개 항목을 영구 삭제합니다. 시리즈 안의 모든 회차와 초안도 지워집니다. 비운 뒤에는 복원할 수 없어요.</p><div class="dialog-actions"><button class="btn" data-close>취소</button><button class="btn primary" id="confirm-purge">영구 삭제</button></div>`);
  $('#confirm-purge').onclick=async e=>{
   e.target.disabled=true;
   // Retain only a deletion marker so an older device cannot resurrect the draft.
   for(const {book,c} of entries){
    if(!books.includes(book)||!(c||book).deleted)continue;
    const chapters=c?[c]:book.chapters;
    const markers=chapters.map(ch=>({id:ch.id,deleted:true,purged:true,title:'',text:''}));
    const previous={...book};
    for(const ch of markers)ch.updated=Date.now();
    if(c)book.chapters=book.chapters.map(ch=>ch===c?markers[0]:ch);
    else {
     for(const k of Object.keys(book))delete book[k];
     Object.assign(book,{id:previous.id,deleted:true,purged:true,chapters:markers});
    }
    if(!await saveBook(book,markers[0])){
     delete book.purged;Object.assign(book,previous);break;
    }
    for(const ch of markers.slice(1)){ch.updated=book.updated;recordDirty(book,ch)}
   }
   if(e.target.isConnected)trash();
  };
 });
}
