(function(root,factory){const api=factory();if(typeof module==='object')module.exports=api;else root.CineModel=api;})(globalThis,function(){
'use strict';
const known=new Set(['movie','tv']);
function initial(){return {lists:[{id:'pending',name:'Por ver',items:[]},{id:'seen',name:'Vistas',items:[]}],titles:{},archived:[],positions:{}};}
const clean=(x,n=220)=>typeof x==='string'?x.trim().slice(0,n):'';
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const rating=x=>x!==null&&x!==''&&Number.isFinite(Number(x))&&Number(x)>0&&Number(x)<=10?Number(x):null;
function ident(x){return typeof x==='number'||typeof x==='string'?String(x):'';}
function validId(id){return /^(?:tmdb:(?:movie|tv):[1-9]\d{0,14}|jw:[\w-]{1,120})$/.test(id);}
function year(x){return /^\d{4}/.test(String(x??''))?String(x).slice(0,4):'';}
function episodeProgress(value){
 const result={};if(!value||typeof value!=='object'||Array.isArray(value))return result;
 for(const [season,nums] of Object.entries(value)){
  if(!/^(?:0|[1-9]\d{0,3}|10000)$/.test(season)||!Array.isArray(nums))continue;
  const valid=[...new Set(nums.filter(n=>Number.isSafeInteger(n)&&n>0&&n<=10000))].sort((a,b)=>a-b);
  if(valid.length)result[season]=valid;
 }
 return result;
}
function mergeProgress(a,b){
 const out=episodeProgress(a);
 for(const [s,nums] of Object.entries(episodeProgress(b)))out[s]=[...new Set([...(out[s]||[]),...nums])].sort((a,b)=>a-b);
 return out;
}
const minutes=x=>Number.isSafeInteger(x)&&x>0&&x<=10000?x:null;
function durationText(n,dual=false){
 if(!minutes(n))return '';
 const h=Math.floor(n/60), m=n%60;
 return h?h+' h'+(m?' '+m+' min':'')+(dual?' ('+n+' min)':''):m+' min';
}
function catalogFacts(raw,type){
 const runtimes=Array.isArray(raw.episode_run_time)?raw.episode_run_time.map(minutes).filter(Boolean):[];
 const picked=type==='tv'&&runtimes.length>1?episodeRuntime(runtimes):null;
 const runtime=type==='movie'?minutes(raw.runtime):picked?.runtime??runtimes[0]??null;
 const tvCreators=Array.isArray(raw.created_by)?raw.created_by:[];
 const crew=Array.isArray(raw.credits?.crew)?raw.credits.crew:[];
 const people=type==='tv'&&tvCreators.length?tvCreators:crew.filter(p=>p?.job==='Director');
 const cast=Array.isArray(raw.credits?.cast)?raw.credits.cast:[];
 const lead=[...cast].sort((a,b)=>(a?.order??999)-(b?.order??999)).map(x=>clean(x?.name,90)).find(Boolean)||'';
 const producer=crew.find(x=>x?.job==='Executive Producer')||crew.find(x=>x?.job==='Producer');
 const countries=Array.isArray(raw.production_countries)?raw.production_countries:(Array.isArray(raw.origin_country)?raw.origin_country.map(iso_3166_1=>({iso_3166_1})):[]);
 const parts=countries.map(x=>{const code=clean(x?.iso_3166_1,2);if(/^[A-Z]{2}$/.test(code)){try{return new Intl.DisplayNames(['es'],{type:'region'}).of(code);}catch{}}return clean(x?.name,50);}).filter(Boolean).slice(0,3);
 return {runtime,runtimeEstimated:picked?.runtimeEstimated??false,by:people.map(p=>clean(p?.name,90)).filter(Boolean).slice(0,4).join(' / '),byIsCreator:type==='tv'&&tvCreators.length>0,lead,producer:clean(producer?.name,90),producerRole:producer?.job==='Executive Producer'?'executive':producer?'producer':'',country:parts.join(' / '),originalTitle:clean(type==='tv'?raw.original_name:raw.original_title),tmdbRating:Number(raw.vote_count)>0?rating(raw.vote_average):null,genres:Array.isArray(raw.genres)?raw.genres.map(g=>clean(g?.name,60)).filter(Boolean):[]};
}
function episodeRuntime(samples){
 const rows=samples.map(minutes).filter(Boolean).sort((a,b)=>a-b);
 if(!rows.length)return null;
 const i=Math.floor(rows.length/2);
 return {runtime:rows.length%2?rows[i]:Math.round((rows[i-1]+rows[i])/2),runtimeEstimated:rows.length===1||rows[0]!==rows[rows.length-1]};
}
function safeTitle(raw){
 if(!raw||typeof raw!=='object'||!validId(raw.id)||!known.has(raw.type)||!clean(raw.title))return null;
 const tmId=ident(raw.tmdbId), tmdbId=/^[1-9]\d{0,14}$/.test(tmId)?tmId:null;
 if(raw.id.startsWith('tmdb:')&&raw.id!=='tmdb:'+raw.type+':'+tmdbId)return null;
 return {id:raw.id,type:raw.type,title:clean(raw.title),year:year(raw.year),imdb:rating(raw.imdb),filmAffinity:rating(raw.filmAffinity),tmdbRating:rating(raw.tmdbRating),runtime:minutes(raw.runtime),runtimeEstimated:Boolean(raw.runtimeEstimated),by:clean(raw.by,365),byIsCreator:Boolean(raw.byIsCreator),lead:clean(raw.lead,90),producer:clean(raw.producer,90),producerRole:raw.producerRole==='executive'?'executive':raw.producerRole==='producer'?'producer':'',country:clean(raw.country,160),originalTitle:clean(raw.originalTitle),creditsChecked:Boolean(raw.creditsChecked),genres:[...new Set((Array.isArray(raw.genres)?raw.genres:[]).slice(0,30).map(g=>clean(g,60)).filter(Boolean))],episodeRuntimeChecked:Boolean(raw.episodeRuntimeChecked),metadataChecked:Boolean(raw.metadataChecked),episodes:episodeProgress(raw.episodes),tmdbId,poster:/^\/[\w.-]+\.(?:jpg|jpeg|png|webp)$/i.test(raw.poster??'')?raw.poster:null,overview:clean(raw.overview,4000),seasons:[...new Set((Array.isArray(raw.seasons)?raw.seasons:[]).filter(n=>Number.isSafeInteger(n)&&n>=0&&n<=10000))].sort((a,b)=>a-b),providers:[...new Set((Array.isArray(raw.providers)?raw.providers:[]).map(x=>clean(x,90)).filter(Boolean))].sort(),providersChecked:Boolean(raw.providersChecked),providerAt:Number.isSafeInteger(raw.providerAt)&&raw.providerAt>0?raw.providerAt:0,subscriptionProviders:[...new Set((Array.isArray(raw.subscriptionProviders)?raw.subscriptionProviders:[]).map(x=>clean(x,90)).filter(Boolean))].sort(),imdbId:/^tt\d{5,15}$/.test(raw.imdbId??'')?raw.imdbId:null};
}
function fromTmdb(raw){if(!raw||!known.has(raw.media_type))return null;const t=raw.media_type;return safeTitle({id:'tmdb:'+t+':'+raw.id,type:t,title:t==='tv'?raw.name:raw.title,year:t==='tv'?raw.first_air_date:raw.release_date,tmdbId:raw.id,poster:raw.poster_path,overview:raw.overview,...catalogFacts(raw,t)});}
function fromJW(raw){
 if(!raw||typeof raw!=='object')return null; const j=ident(raw.justwatchId??raw.objectId),type=({MOVIE:'movie',SHOW:'tv',TV_SHOW:'tv',SERIES:'tv',TV:'tv',FILM:'movie'})[String(raw.type).toUpperCase()];
 return safeTitle({id:'jw:'+j,type,title:raw.title,year:raw.year??raw.releaseYear??raw.originalReleaseYear,imdb:raw.scores?.imdbScore??raw.imdbScore,filmAffinity:raw.scores?.filmAffinityScore??raw.filmAffinityScore});
}
function list(state,id){return state.lists.find(l=>l.id===id);}
function getTitle(state,id){return own(state.titles,id)?state.titles[id]:null;}
function same(a,b){return a.id===b.id||Boolean(a.tmdbId&&b.tmdbId&&a.tmdbId===b.tmdbId&&a.type===b.type);}
function add(state,listId,raw){
 const l=list(state,listId), t=safeTitle(raw); if(!l||!t)return false;
 const match=Object.values(state.titles).find(x=>same(x,t));
 const key=match?.id??t.id;
 if(match){if(match.imdb===null&&t.imdb!==null)match.imdb=t.imdb; if(!match.year&&t.year)match.year=t.year;if(!match.poster&&t.poster)match.poster=t.poster;if(!match.imdbId&&t.imdbId)match.imdbId=t.imdbId;
 if(match.filmAffinity===null&&t.filmAffinity!==null)match.filmAffinity=t.filmAffinity;
 if(!match.runtime&&t.runtime){match.runtime=t.runtime;match.runtimeEstimated=t.runtimeEstimated;}
 if(!match.by&&t.by){match.by=t.by;match.byIsCreator=t.byIsCreator;}
 if(!match.lead&&t.lead)match.lead=t.lead;
 if(!match.producer&&t.producer){match.producer=t.producer;match.producerRole=t.producerRole;}
 if(!match.country&&t.country)match.country=t.country;
 if(!match.originalTitle&&t.originalTitle)match.originalTitle=t.originalTitle;
 match.creditsChecked||=t.creditsChecked;
 if(match.tmdbRating===null&&t.tmdbRating!==null)match.tmdbRating=t.tmdbRating;
 if(!match.genres.length&&t.genres.length)match.genres=t.genres;
 if(!match.overview&&t.overview)match.overview=t.overview;
 match.metadataChecked||=t.metadataChecked;match.episodeRuntimeChecked||=t.episodeRuntimeChecked;
 match.episodes=mergeProgress(match.episodes,t.episodes);
 if((!match.providersChecked&&t.providersChecked)||t.providerAt>match.providerAt){match.providers=t.providers;match.subscriptionProviders=t.subscriptionProviders;match.providerAt=t.providerAt;match.providersChecked=t.providersChecked;}
 match.seasons=[...new Set([...match.seasons,...t.seasons])].sort((a,b)=>a-b);}
 else state.titles[key]=t;
 if(l.items.includes(key))return false;l.items.push(key);return true;
}
const keyForPosition=(listId,id)=>listId+'|'+id;
function cleanPosition(v){
 if(!v||!Number.isSafeInteger(v.index)||v.index<0)return null;
 return {index:Math.min(v.index,100000),prev:validId(v.prev??'')?v.prev:null,next:validId(v.next??'')?v.next:null};
}
function atPosition(items,id){
 const index=items.indexOf(id);
 return index<0?null:{index,prev:items[index-1]??null,next:items[index+1]??null};
}
function place(items,id,hint){
 if(items.includes(id))return;
 let at=items.length;
 if(hint){
  const next=items.indexOf(hint.next),prev=items.indexOf(hint.prev);
  at=next>=0?next:prev>=0?prev+1:Math.min(hint.index,items.length);
 }
 items.splice(at,0,id);
}
function moveWithUndo(state,id,from,to){
 const target=list(state,to),source=list(state,from),t=getTitle(state,id);
 if(!t||!target||!source||source===target)return null;
 const old=atPosition(source.items,id);if(!old)return null;
 const fromKey=keyForPosition(from,id),toKey=keyForPosition(to,id);
 const token={id,from,to,old,hadTarget:target.items.includes(id),oldHistory:state.positions[fromKey]||null,destHistory:state.positions[toKey]||null};
 state.positions[fromKey]=old;
 place(target.items,id,token.destHistory);
 delete state.positions[toKey];
 source.items.splice(old.index,1);
 return token;
}
function undoMove(state,token){
 if(!token)return false;
 const {id,from,to,old,hadTarget,oldHistory,destHistory}=token, target=list(state,to),source=list(state,from);
 if(!source||!target||!getTitle(state,id)||source.items.includes(id)||!target.items.includes(id))return false;
 if(!hadTarget)target.items=target.items.filter(x=>x!==id);
 place(source.items,id,old);
 const a=keyForPosition(from,id),b=keyForPosition(to,id);
 if(oldHistory)state.positions[a]=oldHistory;else delete state.positions[a];
 if(destHistory)state.positions[b]=destHistory;else delete state.positions[b];
 return true;
}
function move(state,id,from,to){return Boolean(moveWithUndo(state,id,from,to));}
function unlink(state,id,from){const l=list(state,from);if(!l)return;l.items=l.items.filter(k=>k!==id);}
function bind(state,oldId,raw){
 const t=getTitle(state,oldId), fresh=safeTitle(raw); if(!t||!fresh?.tmdbId||t.type!==fresh.type)return null;
 if(t.tmdbId&&t.tmdbId!==fresh.tmdbId)return null;
 const found=Object.values(state.titles).find(x=>x.id!==oldId&&same(x,fresh));
 if(found){
   if(t.imdb!==null)found.imdb=t.imdb;
   if(t.filmAffinity!==null)found.filmAffinity=t.filmAffinity;
   found.episodes=mergeProgress(found.episodes,t.episodes);
   found.seasons=[...new Set([...found.seasons,...t.seasons])].sort((a,b)=>a-b);
   for(const l of state.lists)l.items=[...new Set(l.items.map(id=>id===oldId?found.id:id))]; delete state.titles[oldId];return found;
 }
 Object.assign(t,{tmdbId:fresh.tmdbId,year:fresh.year||t.year,poster:fresh.poster||t.poster,overview:fresh.overview||t.overview,tmdbRating:fresh.tmdbRating??t.tmdbRating,runtime:fresh.runtime??t.runtime,runtimeEstimated:fresh.runtime?fresh.runtimeEstimated:t.runtimeEstimated,by:fresh.by||t.by,byIsCreator:fresh.by?fresh.byIsCreator:t.byIsCreator,genres:fresh.genres.length?fresh.genres:t.genres,metadataChecked:fresh.metadataChecked||t.metadataChecked});return t;
}
// Keep legacy data without applying scores/progress to an unverified edition.
function archivedEntry(entry){
 const title=safeTitle(entry?.title), lists=Array.isArray(entry?.lists)?entry.lists.filter(id=>typeof id==='string'&&/^(pending|seen|l-[a-zA-Z0-9-]{1,80})$/.test(id)).slice(0,100):[];
 return title&&/^a-[a-z0-9-]{1,80}$/.test(entry.id)?{id:entry.id,title,lists:[...new Set(lists)]}:null;
}
function replaceVariants(state,oldId,raws){
 const old=getTitle(state,oldId);
 if(!old||!Array.isArray(raws))return [];
 const candidates=[...new Map(raws.slice(0,20).map(safeTitle).filter(t=>t?.tmdbId&&t.type===old.type).map(t=>[t.tmdbId,t])).values()];
 if(!candidates.length)return [];
 if(!old.tmdbId&&candidates.length===1){const next=bind(state,oldId,candidates[0]);return next?[next]:[];}
 if(candidates.length===1&&candidates[0].tmdbId===old.tmdbId)return [old];
 const affected=state.lists.filter(l=>l.items.includes(oldId));
 if(!affected.length)return [];
 const archive=archivedEntry({id:'a-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,9),title:old,lists:affected.map(l=>l.id)});
 state.archived.push(archive);
 const retained=candidates.some(t=>t.tmdbId===old.tmdbId);
 if(!retained)delete state.titles[oldId];
 const editions=new Map();
 for(const l of affected){
  const before=[...l.items], keys=[];
  for(const candidate of candidates){
   add(state,l.id,candidate);
   const item=Object.values(state.titles).find(x=>same(x,candidate));
   keys.push(item.id);editions.set(item.id,item);
  }
  l.items=[...new Set(before.flatMap(id=>id===oldId?keys:[id]))];
 }
 return [...editions.values()];
}
function newList(state,name,id){
 name=clean(name,80);if(!name)return null;
 const other=state.lists.find(x=>x.name.toLocaleLowerCase('es')===name.toLocaleLowerCase('es'));if(other)return other;
 const valid=/^l-[a-zA-Z0-9-]{1,80}$/.test(id??'')&&!list(state,id); if(!valid){do{id='l-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,9);}while(list(state,id));}
 const l={id,name,items:[]};state.lists.push(l);return l;
}
function removeCustomList(state,id){
 if(id==='pending'||id==='seen')return false;
 const target=list(state,id);if(!target)return false;
 state.lists=state.lists.filter(l=>l.id!==id);
 const remaining=new Set(state.lists.flatMap(l=>l.items));
 for(const item of target.items)if(!remaining.has(item))delete state.titles[item];
 for(const k of Object.keys(state.positions))if(k.startsWith(id+'|'))delete state.positions[k];
 state.archived=state.archived.map(row=>({...row,lists:row.lists.filter(x=>x!==id)})).filter(row=>row.lists.length);
 return true;
}
function importData(state,raw,dest){
 if(!raw||typeof raw!=='object')throw Error('El archivo no contiene un JSON de listas válido.');
 let added=0,skipped=0,invalid=0;
 if(raw.format==='series-y-peliculas'&&raw.version===1&&Array.isArray(raw.lists)&&Array.isArray(raw.titles)){
  if(Array.isArray(raw.archived))for(const item of raw.archived.slice(0,5000)){const row=archivedEntry(item);if(row&&!state.archived.some(x=>x.id===row.id))state.archived.push(row);}
  const src=new Map(raw.titles.map(safeTitle).filter(Boolean).map(t=>[t.id,t]));
  for(const l of raw.lists){if(!l||!clean(l.name)||!Array.isArray(l.items)){invalid++;continue;}
   const target=(l.id==='pending'||l.id==='seen')?list(state,l.id):newList(state,l.name,l.id);
   for(const id of l.items){const t=src.get(id);if(!t){invalid++;continue;}if(add(state,target.id,t))added++;else skipped++;}
  }
  if(Array.isArray(raw.positions))for(const row of raw.positions.slice(0,30000)){
   if(!Array.isArray(row)||row.length!==2||typeof row[0]!=='string')continue;
   const [listId,id,extra]=row[0].split('|'), pos=cleanPosition(row[1]);
   if(!extra&&validId(id??'')&&list(state,listId)&&getTitle(state,id)&&pos&&!own(state.positions,row[0]))state.positions[row[0]]=pos;
  }
 }else if(Array.isArray(raw.titles)&&(!raw.format||raw.format==='justwatch-personal-list-export')){
  if(!list(state,dest))throw Error('Elige la lista de destino para este archivo de JustWatch.');
  for(const item of raw.titles){const t=fromJW(item);if(!t)invalid++;else if(add(state,dest,t))added++;else skipped++;}
 }else throw Error('Formato desconocido. Usa un JSON de JustWatch o una copia de esta app.');
 return {added,skipped,invalid};
}
function backup(state){return {format:'series-y-peliculas',version:1,positions:Object.entries(state.positions).filter(([k])=>{const [l,id]=k.split('|');return list(state,l)&&getTitle(state,id)&&state.lists.some(x=>x.items.includes(id));}),archived:state.archived.map(archivedEntry).filter(Boolean),lists:state.lists.map(l=>({id:l.id,name:l.name,items:[...l.items]})),titles:Object.values(state.titles).filter(t=>state.lists.some(l=>l.items.includes(t.id))).map(safeTitle).filter(Boolean).sort((a,b)=>a.id.localeCompare(b.id))};}
function backupOne(state,id){
 const copy=backup(state), only=copy.lists.find(l=>l.id===id);
 if(!only)return null;
 const ids=new Set(only.items);
 copy.lists=[only];
 copy.titles=copy.titles.filter(t=>ids.has(t.id));
 copy.positions=copy.positions.filter(([k])=>k.startsWith(id+'|'));
 copy.archived=copy.archived.filter(x=>x.lists.includes(id)).map(x=>({...x,lists:[id]}));
 return copy;
}
function importPlans(raw){
 const fail=()=>{throw Error('El archivo no contiene una copia de listas válida. No se ha cambiado nada.');};
 if(!raw||typeof raw!=='object'||!Array.isArray(raw.titles))return fail();
 if(raw.format==='series-y-peliculas'){
  if(raw.version!==1||!Array.isArray(raw.lists)||!raw.lists.length)return fail();
  const titles=new Map();
  for(const item of raw.titles){const t=safeTitle(item);if(!t||titles.has(t.id))return fail();titles.set(t.id,t);}
  const ids=new Set(),names=new Set();
  return raw.lists.map(l=>{
   const name=clean(l?.name,80);
   if(!name||!/^(pending|seen|l-[a-zA-Z0-9-]{1,80})$/.test(l.id)||ids.has(l.id)||names.has(name.toLocaleLowerCase('es'))||!Array.isArray(l.items)||l.items.some(id=>!titles.has(id)))return fail();
   ids.add(l.id);names.add(name.toLocaleLowerCase('es'));
   const records=[...new Set(l.items)].map(id=>titles.get(id));
   if(records.some((t,i)=>records.slice(0,i).some(u=>same(t,u))))return fail();
   const archived=Array.isArray(raw.archived)?raw.archived.map(archivedEntry).filter(x=>x&&x.lists.includes(l.id)):[];
   return {id:l.id,name,records,archived,invalid:0};
  });
 }
 if(raw.format&&raw.format!=='justwatch-personal-list-export')return fail();
 const valid=raw.titles.map(fromJW).filter(Boolean);
 if(!valid.length)return fail();
 const records=[...new Map(valid.map(t=>[t.id,t])).values()];
 return [{id:null,name:clean(raw.listName??raw.list?.name,80),records,archived:[],invalid:raw.titles.length-valid.length}];
}
function importDestination(state,plan){
 if(['pending','seen'].includes(plan.id))return list(state,plan.id);
 return state.lists.find(l=>plan.name&&l.name.toLocaleLowerCase('es')===plan.name.toLocaleLowerCase('es'))||null;
}
function applyPlan(state,plan,choice){
 const dest=list(state,choice.id)??(choice.create?newList(state,plan.name,choice.id==='new'?plan.id:choice.id):null);
 if(!dest)throw Error('La lista de destino ya no existe.');
 if(choice.mode==='replace'&&plan.invalid)throw Error('La copia contiene títulos no válidos. No se puede reemplazar una lista con ella.');
 const former=dest.items.length;
 if(choice.mode==='replace'){
  const prior=new Set(dest.items);dest.items=[];
  for(const id of prior)if(!state.lists.some(l=>l.items.includes(id)))delete state.titles[id];
  for(const k of Object.keys(state.positions))if(k.startsWith(dest.id+'|'))delete state.positions[k];
 }
 let added=0;
 for(const t of plan.records){
  const existing=Object.values(state.titles).find(x=>same(x,t));
  if(existing){if(!dest.items.includes(existing.id)){dest.items.push(existing.id);added++;}}
  else if(add(state,dest.id,t))added++;
 }
 for(const a of plan.archived){
  const existing=state.archived.find(x=>x.id===a.id);
  if(existing){if(!existing.lists.includes(dest.id))existing.lists.push(dest.id);}
  else state.archived.push({...a,lists:[dest.id]});
 }
 return {id:dest.id,name:dest.name,former,added,total:dest.items.length,invalid:plan.invalid};
}
function setMembership(state,id,ids){
 if(!getTitle(state,id))return null;
 const requested=new Set(ids), changes=[];
 for(const l of state.lists){
  const before=atPosition(l.items,id),want=requested.has(l.id),k=keyForPosition(l.id,id);
  if(Boolean(before)===want)continue;
  const history=state.positions[k]||null;
  changes.push({id:l.id,before,want,history});
  if(want){place(l.items,id,history);delete state.positions[k];}
  else {state.positions[k]=before;l.items.splice(before.index,1);}
 }
 return changes.length?{id,changes}:null;
}
function undoMembership(state,token){
 if(!token?.changes||!getTitle(state,token.id))return false;
 if(token.changes.some(x=>{const l=list(state,x.id);return !l||l.items.includes(token.id)!==x.want;}))return false;
 for(const x of token.changes){
  const l=list(state,x.id),k=keyForPosition(l.id,token.id);
  if(x.before)place(l.items,token.id,x.before);else l.items=l.items.filter(i=>i!==token.id);
  if(x.history)state.positions[k]=x.history;else delete state.positions[k];
 }
 return true;
}
function normalize(s){return clean(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('es');}
function parseLines(s){return String(s??'').replace(/^\uFEFF/,'').split(/\r?\n|\r/).map(x=>clean(x.replace(/^\s*(?:[-*•]\s+|\d+[.)]\s+)/,''))).filter(Boolean);}
function filterTitles(titles,{query='',type='',min=0,provider='',sort='',mine=[],requireMine=false,source='imdb',duration=0}={}){
 const q=normalize(query), score=['imdb','filmAffinity','tmdbRating'].includes(source)?source:'imdb';
 const out=titles.filter(t=>(!q||normalize(t.title).includes(q))&&(!type||t.type===type)&&(!min||(typeof t[score]==='number'&&t[score]>=Number(min)))&&(!duration||(minutes(t.runtime)&&(duration==='plus'?t.runtime>180:Math.abs(t.runtime-Number(duration))<=10)))&&(!provider||t.providers.includes(provider))&&((!requireMine&&!mine.length)||t.subscriptionProviders.some(p=>mine.includes(p))));
 if(sort==='imdb')out.sort((a,b)=>(b.imdb??-1)-(a.imdb??-1)||a.title.localeCompare(b.title,'es'));
 if(sort==='az')out.sort((a,b)=>a.title.localeCompare(b.title,'es'));return out;
}
return {removeCustomList,backupOne,importPlans,importDestination,applyPlan,setMembership,undoMembership,initial,list,getTitle,safeTitle,fromTmdb,fromJW,add,move,unlink,bind,newList,importData,backup,normalize,parseLines,filterTitles,durationText,catalogFacts,episodeRuntime,replaceVariants,moveWithUndo,undoMove};
});
