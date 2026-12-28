export const liveChapters=book=>book.chapters.filter(ch=>ch.deleted!==true);
export function groupedSeries(books){
 const groups=new Map();
 for(const book of books){const group=book.collection;if(!group?.id||!group.title)continue;if(!groups.has(group.id))groups.set(group.id,{id:group.id,title:group.title,books:[]});groups.get(group.id).books.push(book)}
 return [...groups.values()].map(group=>({...group,books:group.books.sort((a,b)=>(a.collection.order||0)-(b.collection.order||0))}));
}
export function cleanCollection(value){
 if(!value||typeof value.id!=='string'||typeof value.title!=='string')return null;
 return {id:value.id.slice(0,100),title:value.title.slice(0,80),order:Math.max(0,Math.min(999,Number(value.order)||0))};
}

export const publishedChapters=book=>liveChapters(book).filter(ch=>ch.draft!==true);
export const draftChapters=book=>liveChapters(book).filter(ch=>ch.draft===true);
export async function saveChapterState(chapter,draft,persist){const previous=chapter.draft;chapter.draft=draft;try{if(await persist()===false)throw Error('save failed');return true}catch{chapter.draft=previous;return false}}

export const voteDay=(date=new Date())=>new Date(date.getTime()+9*3600000).toISOString().slice(0,10);
export function shelfData(b){
 const score=Number(b.score);
 return {score:Number.isInteger(score)&&score>=1&&score<=5?score:0,
  votes:Number.isSafeInteger(b.votes)&&b.votes>0?b.votes:0,
  lastVote:typeof b.lastVote==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(b.lastVote)?b.lastVote:'',
  shelfOrder:Number.isFinite(b.shelfOrder)?b.shelfOrder:1e9};
}
export function voteOnce(b,day=voteDay()){
 if(b.lastVote===day)return false;
 b.lastVote=day;b.votes=shelfData(b).votes+1;return true;
}
export function rankBooks(list,mode){
 const sorted=[...list],key=mode==='votes'?'votes':'score';
 return sorted.sort((a,b)=>{
  const x=shelfData(a),y=shelfData(b);
  const tie=a.title.localeCompare(b.title,'ko');
  if(mode==='title')return tie;
  if(mode==='manual')return x.shelfOrder-y.shelfOrder||tie;
  return y[key]-x[key]||y.votes-x.votes||y.score-x.score||tie;
 });
}
