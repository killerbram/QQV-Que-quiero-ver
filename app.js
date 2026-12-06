'use strict';
const M=window.CineModel, $=id=>document.getElementById(id);
const DB='series-peliculas:v1', KEY='series-peliculas:tmdb', SUBS='series-peliculas:subscriptions', PLATFORM_IDS='series-peliculas:platform-ids', IMPORT_REVIEW='series-peliculas:import-review', PINNED='series-peliculas:pinned-lists';
const screens=['inicio','buscar','lote','ajustes','empezar'];
let renderTimer;
function requestListRender(){clearTimeout(renderTimer);renderTimer=setTimeout(renderLists,140);}
let visibleTitles=[], artRun=null, artTried=new Set(), membershipId=null;
let localType='';
const ratingNames={imdb:'IMDb',filmAffinity:'FilmAffinity',tmdbRating:'TMDB'};
const runtimeText=t=>t.runtime?(t.runtimeEstimated?'aprox. ':'')+M.durationText(t.runtime,true)+(t.type==='tv'?' por episodio':''):'';
function identityLine(t){
 if(t.by)return (t.byIsCreator?'Creación: ':'Dirección: ')+t.by;
 return [t.lead?'Reparto: '+t.lead:'',t.country?'País: '+t.country:'',t.producer?(t.producerRole==='executive'?'Producción ejecutiva: ':'Producción: ')+t.producer:''].filter(Boolean).slice(0,2).join(' · ');
}
const decimal=n=>n.toLocaleString('es-ES');
const kind=t=>t==='tv'?'Serie':'Película';
const keySet=(id,v)=>{try{if(v===null)localStorage.removeItem(id);else localStorage.setItem(id,v);return true;}catch{return false;}};
const keyGet=id=>{try{return localStorage.getItem(id);}catch{return null;}};
let myPlatforms=[];try{const p=JSON.parse(keyGet(SUBS)||'[]');if(Array.isArray(p))myPlatforms=p.filter(v=>typeof v==='string');}catch{}
const featuredPlatforms=['Netflix','HBO Max','Amazon Prime Video','Disney Plus','Movistar Plus+','SkyShowtime','Apple TV'];
const defaultPlatforms=[...featuredPlatforms,'Max','Filmin','Atresplayer','Crunchyroll','Rakuten TV','RTVE Play'];
let catalogPlatforms=[], catalogFeatured=featuredPlatforms, catalogKey=null, catalogFetchedAt=0, draftPlatforms=null, catalogRequest=0, providerRun=false;const providerPending=new Map(),providerRequests=new Map();const FRESH=24*60*60*1000;
const platformIds=new Map();
try{for(const [name,id] of JSON.parse(keyGet(PLATFORM_IDS)||'[]'))if(typeof name==='string'&&Number.isSafeInteger(id)&&id>0)platformIds.set(name,id);}catch{}
let pinned=[], moveToken=null, moveTimer, pendingCardMove=null;
try{const p=JSON.parse(keyGet(PINNED)||'[]');if(Array.isArray(p))pinned=[...new Set(p.filter(x=>typeof x==='string'&&/^l-[a-zA-Z0-9-]{1,80}$/.test(x)))].slice(0,2);}catch{}
let key=keyGet(KEY)||'', state=M.initial(), active='pending', batch=null, searchVersion=0, detailVersion=0, toastTimer;
let persistedDB=keyGet(DB), unreadableDB=false;
try{if(persistedDB)M.importData(state,JSON.parse(persistedDB));}catch{unreadableDB=true;notify('No se pudo leer la copia guardada. No se sobrescribirá.');}
function notify(text){const n=$('toast');n.textContent=text;n.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>{n.hidden=true;},3800);}
function save(){if(unreadableDB){notify('La copia guardada no se puede leer y no se sobrescribirá.');return false;}if(keyGet(DB)!==persistedDB){notify('Otra pestaña cambió tus listas. Recarga antes de seguir.');return false;}const next=JSON.stringify(M.backup(state)),ok=keySet(DB,next);if(ok)persistedDB=next;else notify('El navegador no pudo guardar las listas. Expórtalas antes de cerrar.');return ok;}
function change(text){const ok=save();refresh();if(ok&&text)notify(text);}
function node(tag,text='',cls=''){const e=document.createElement(tag);if(text)e.textContent=text;if(cls)e.className=cls;return e;}
function btn(text,fn,cls='secondary'){const b=node('button',text,cls);b.type='button';b.addEventListener('click',fn);return b;}
function options(el,items,fallback){const was=el.value;el.replaceChildren(...items.map(([v,t])=>new Option(t,v)));if(items.some(x=>x[0]===was))el.value=was;else if(fallback!==undefined&&items.some(x=>x[0]===fallback))el.value=fallback;}
function refresh(){
 const all=state.lists.map(l=>[l.id,l.name]);
 options($('batch-list'),all,'pending');
 options($('export-list'),all,'pending');
 renderListNavigation();renderLists();
}
function selectList(l){
 const search=$('local-query');if(active!==l.id){search.value='';pendingCardMove=null;}
 active=l.id;renderListNavigation();renderLists();refreshSaved();
}
function renderListNavigation(){
 const personal=state.lists.filter(l=>l.id!=='pending'&&l.id!=='seen'), desired=pinned.map(id=>M.list(state,id)).filter(Boolean);
 const visible=[...state.lists.filter(l=>l.id==='pending'||l.id==='seen'),...desired], tabs=$('list-tabs');
 const hiddenActive=!visible.some(l=>l.id===active);
 tabs.replaceChildren(...visible.map(l=>{
  const b=btn(l.name+' ('+l.items.length+')',()=>{selectList(l);tabs.querySelector('[aria-pressed=true]')?.focus();},'secondary tab');
  b.setAttribute('aria-pressed',String(l.id===active));b.dataset.list=l.id;return b;
 }));
 $('more-lists').classList.toggle('showing-more',hiddenActive);
 $('more-lists-rows').replaceChildren(...personal.map(l=>{
  const line=node('div','','more-list-row'), isPinned=desired.some(item=>item.id===l.id), choose=btn(l.name+' ('+l.items.length+')',()=>{
   selectList(l);$('more-lists-panel').hidden=true;$('more-lists').setAttribute('aria-expanded','false');$('more-lists').focus();
  });
  choose.setAttribute('aria-current',l.id===active?'true':'false');choose.dataset.activeHidden=String(hiddenActive&&l.id===active);choose.classList.add('more-list-name');
  const pin=btn('Fijar',()=>{
   const status=$('pin-status');status.hidden=false;
   if(!isPinned&&desired.length>=2){status.textContent='Ya hay dos listas fijadas. Quita una para fijar otra.';return;}
   const next=desired.map(x=>x.id).filter(id=>id!==l.id);if(!isPinned)next.push(l.id);
   if(!keySet(PINNED,JSON.stringify(next))){status.textContent='No pude guardar el cambio en este navegador.';return;}
   pinned=next;renderListNavigation();
   $('more-lists-rows').querySelector('[data-pin="'+l.id+'"]')?.focus();
   status.textContent=isPinned?'La lista ya no está fijada. No se ha borrado.':'Lista fijada arriba.';
  },'pin-list');
  pin.dataset.pin=l.id;pin.setAttribute('aria-pressed',String(isPinned));pin.setAttribute('aria-label','Fijar '+l.name);
  const remove=btn('Eliminar lista',()=>confirmDeleteList(l.id),'more-list-delete');
  remove.setAttribute('aria-label','Eliminar lista '+l.name);
  line.append(choose,pin,remove);return line;
 }));
}
$('more-lists').addEventListener('click',()=>{
 const panel=$('more-lists-panel');panel.hidden=!panel.hidden;$('pin-status').hidden=true;
 $('more-lists').setAttribute('aria-expanded',String(!panel.hidden));
});
$('more-lists-close').addEventListener('click',()=>{
 $('more-lists-panel').hidden=true;$('more-lists').setAttribute('aria-expanded','false');$('more-lists').focus();
});
$('more-lists-panel').addEventListener('keydown',e=>{if(e.key==='Escape'){$('more-lists-close').click();e.preventDefault();}});
function confirmDeleteList(id){
 const list=M.list(state,id);
 if(!list||id==='pending'||id==='seen')return;
 const modal=$('delete-list-dialog'), area=$('delete-list-step'), name=list.name, stamp=JSON.stringify(list.items);
 const dismiss=()=>modal.close();
 function question(title,text,yes,fn,exportCopy=false){
  $('delete-list-title').textContent=title;
  const no=btn('No',dismiss,'move-no'), footer=node('footer','','choice-footer');
  footer.append(no,btn(yes,fn,'primary'));
  area.replaceChildren(node('p',text));
  if(exportCopy)area.append(btn('Exportar esta lista antes de eliminar',()=>downloadLists(M.backupOne(state,id),'qqv-'+fileSafe(name)+'-'+dateTag())));
  area.append(footer);no.focus();
 }
 function remove(){
  const current=M.list(state,id);
  if(!current||current.name!==name||JSON.stringify(current.items)!==stamp||keyGet(DB)!==persistedDB||unreadableDB){
   dismiss();notify('La lista cambió o no pudo leerse. No se eliminó nada.');return;
  }
  const next=structuredClone(state);
  if(!M.removeCustomList(next,id)){dismiss();return;}
  const serialized=JSON.stringify(M.backup(next));
  if(!keySet(DB,serialized)){dismiss();notify('El navegador no pudo guardar el cambio. No se eliminó la lista.');return;}
  state=next;persistedDB=serialized;
  pinned=pinned.filter(x=>x!==id);keySet(PINNED,JSON.stringify(pinned));
  if(active===id){active='pending';$('local-query').value='';}
  pendingCardMove=null;moveToken=null;clearTimeout(moveTimer);$('move-notice').hidden=true;
  dismiss();refresh();refreshSaved();updateImportReview();$('more-lists').focus();
  notify('Lista «'+name+'» eliminada. Las demás listas no cambiaron.');
 }
 modal.showModal();
 question('Eliminar «'+name+'»','Si eliminas esta lista, perderás todos los títulos que hay en ella. Los que también estén en otras listas seguirán allí. ¿Seguro que quieres eliminarla?','Sí',()=>{
  question('Confirmar eliminación','Si borras «'+name+'», no hay vuelta atrás. ¿Confirmas que quieres eliminarla definitivamente?','Sí, eliminar',remove);
 },true);
}
function moveNotice(token,message){
 moveToken=token;clearTimeout(moveTimer);
 $('move-message').textContent=message;
 $('move-notice').hidden=false;
 moveTimer=setTimeout(()=>{moveToken=null;$('move-notice').hidden=true;},10000);
}
$('undo-move').addEventListener('click',()=>{
 const token=moveToken;clearTimeout(moveTimer);moveToken=null;$('move-notice').hidden=true;
 if(M.undoMembership(state,token))change('Cambio deshecho.');else notify('Ya no se puede deshacer ese cambio.');
});
function moveControl(t,source,pick,label,cls='secondary',onMove=null){
 const inline=!onMove, holder=node('div','','move-control'), original=btn(label,()=>ask(),cls);
 holder.dataset.moveId=t.id;holder.dataset.moveFrom=source;
 holder.append(original);
 const isPending=target=>inline&&pendingCardMove?.id===t.id&&pendingCardMove.from===source&&pendingCardMove.target===target;
 const moveFocus=(id,from,choice)=>{
  const el=[...$('local-cards').querySelectorAll('.move-control')].find(x=>x.dataset.moveId===id&&x.dataset.moveFrom===from);
  el?.querySelector('[data-move-choice="'+choice+'"]')?.focus({preventScroll:true});
 };
 function ask(restoring=false){
  const target=pick(), l=M.list(state,target);if(!l||source===target){if(!restoring)notify('Elige otra lista.');return;}
  if(inline&&!restoring){
   const another=pendingCardMove&&!isPending(target);
   pendingCardMove={id:t.id,from:source,target};
   if(another){renderLists();moveFocus(t.id,source,'no');return;}
  }
  holder.dataset.moveTarget=target;
  const question=node('span','¿Marcar «'+t.title+'» como vista?','move-question');
  const no=btn('No',()=>{
   if(isPending(target))pendingCardMove=null;
   delete holder.dataset.moveTarget;holder.replaceChildren(original);original.focus();
  },'move-no');
  const yes=btn('Sí',()=>{
   if(isPending(target))pendingCardMove=null;
   const selected=state.lists.filter(l=>l.items.includes(t.id)).map(l=>l.id);const token=M.setMembership(state,t.id,[...selected,target]);
   if(!token){holder.replaceChildren(original);return;}
   onMove?.();change();moveNotice(token,t.title+' se añadió a «Vistas» sin quitarla de sus otras listas.');
  },'primary');
  no.dataset.moveChoice='no';yes.dataset.moveChoice='yes';
  no.setAttribute('aria-label','No, cancelar');yes.setAttribute('aria-label','Sí, marcar como vista');
  holder.replaceChildren(question,no,yes);if(!restoring)no.focus();
 }
 if(isPending(pick()))ask(true);
 return holder;
}
function card(t,actions=[],score=true){
 const card=node('article','','card'), head=node('div','','card-main'), words=node('div');
 if(t.poster){const img=node('img','','poster');img.alt='';img.loading='lazy';img.src='https://image.tmdb.org/t/p/w185'+t.poster;img.referrerPolicy='no-referrer';img.addEventListener('error',()=>img.remove(),{once:true});head.append(img);}
 words.append(node('h3',t.title),node('p',kind(t.type)+(t.year?' · '+t.year:''),'meta'));
 if(score){words.append(node('div',t.imdb===null?'Sin nota IMDb':'IMDb '+t.imdb.toLocaleString('es-ES'),'score'));if(t.filmAffinity!==null)words.append(node('div','FilmAffinity '+t.filmAffinity.toLocaleString('es-ES'),'score'));}
 const timing=node('p',t.runtime?'Duración: '+runtimeText(t):'','meta card-duration');timing.hidden=!t.runtime;words.append(timing);
 const same=M.normalize(t.originalTitle)===M.normalize(t.title);
 if(!score&&t.originalTitle&&!same)words.append(node('p','Título original: '+t.originalTitle,'meta'));
 const identity=node('p',identityLine(t),'meta card-identity');
 identity.hidden=!identity.textContent;words.append(identity);
 const other=t.providers.filter(n=>!t.subscriptionProviders?.includes(n));
 for(const [caption,rows] of [['Suscripción',t.subscriptionProviders||[]],['Otras opciones',other]])if(rows.length){
  const line=node('p','','card-providers');line.append(node('strong',caption+': '));
  const shown=rows.slice(0,3);
  for(const name of shown)line.append(node('span',providerLabel(name),'card-platform'));
  if(rows.length>shown.length)line.append(node('span','+'+(rows.length-shown.length),'card-platform'));
  words.append(line);
 }
 if(!t.providers.length&&t.providersChecked)words.append(node('p','Sin ofertas indicadas en España.','meta provider-label'));
 head.append(words);card.append(head);
 if(actions.length){const row=node('div','','row');row.append(...actions);card.append(row);}
 return card;
}
function renderLists(){
 const l=M.list(state,active)||state.lists[0];active=l.id;
 const titles=l.items.map(id=>M.getTitle(state,id)).filter(Boolean);
 const mine=$('local-mine').checked, source=$('local-source').value;
 const query=$('local-search').hidden?'':$('local-query').value.trim(), local=Boolean(query);
 $('active-list-name').textContent=l.name;
 $('local-query').placeholder='Buscar en '+l.name;
 const n=Number($('local-duration').value), duration=n===19?'plus':n*10, min=Number($('local-imdb').value);
 const rangeText=duration==='plus'?'Más de 3 h':duration?M.durationText(duration):'Cualquiera';
 const note=$('mine-note');note.hidden=!mine;note.textContent=myPlatforms.length?'Solo títulos incluidos en alguna de tus suscripciones.':'Primero marca tus plataformas en Ajustes.';
 $('local-platform-count').textContent='('+myPlatforms.length+')';
 $('local-duration-label').textContent=rangeText+(n>0&&n<19?' · ±10 min':'');
 $('local-duration').setAttribute('aria-valuetext',$('local-duration-label').textContent);
 $('local-imdb-label').textContent=min?'Desde '+decimal(min):'Sin mínimo';
 $('local-imdb').setAttribute('aria-valuetext',$('local-imdb-label').textContent);
 $('availability-credit').hidden=!titles.some(t=>t.providersChecked);
 for(const b of $('local-type').children)b.setAttribute('aria-pressed',String(b.dataset.kind===localType));
 const filters=local?{query,sort:$('local-sort').value}:{mine:filterPlatformNames(mine?myPlatforms:[]),requireMine:mine,type:localType,min,source,duration,sort:$('local-sort').value};
 const tags=[];
 if(mine)tags.push(['Mis plataformas',()=>{$('local-mine').checked=false;}]);
 if(min)tags.push([ratingNames[source]+' ≥ '+decimal(min),()=>{$('local-imdb').value='0';}]);
 if(n)tags.push([rangeText,()=>{$('local-duration').value='0';}]);
 $('active-filters').classList.toggle('filters-paused',local);
 $('active-filters').replaceChildren(...tags.map(([label,clear])=>{
  const chip=node('span','','active-filter'), x=btn('×',()=>{clear();renderLists();$('toggle-filters').focus();},'filter-x');
  x.setAttribute('aria-label','Quitar filtro: '+label);chip.append(node('span',label),x);return chip;
 }));
 $('clear-filters').hidden=!tags.length;
 updateMaintenanceReview();
 const visible=M.filterTitles(titles,filters);
 $('list-summary').textContent=visible.length+' de '+titles.length+' títulos';
 visibleTitles=visible;updateArt();
 $('update-platforms').disabled=providerRun;
 const box=$('local-cards'), focus=document.activeElement, focusHolder=box.contains(focus)?focus?.closest('.move-control'):null;
 if(pendingCardMove?.from===active&&!visible.some(t=>t.id===pendingCardMove.id))pendingCardMove=null;
 box.replaceChildren();
 if(!visible.length){box.append(node('p',titles.length?(local?'No encuentro ese título en esta lista.':'Ningún título coincide con estos filtros.'):'Lista vacía. Añade un título o importa tus listas desde Ajustes.','muted'));return;}
 const frag=document.createDocumentFragment();
 for(const t of visible){
   const actions=[btn('Ficha',()=>showDetail(t,l.id))];
   if(!M.list(state,'seen').items.includes(t.id))actions.push(moveControl(t,l.id,()=>'seen','Marcar como vista','watch-action'));
   actions.push(btn('Elegir listas',()=>openMembership(t),'membership-action'));
   frag.append(card(t,actions));
 }
 box.append(frag);
 if(focusHolder?.dataset.moveTarget&&focus.dataset.moveChoice){
  const {moveId,moveFrom,moveTarget}=focusHolder.dataset;
  const same=[...box.querySelectorAll('.move-control')].find(x=>x.dataset.moveId===moveId&&x.dataset.moveFrom===moveFrom&&x.dataset.moveTarget===moveTarget);
  same?.querySelector('[data-move-choice="'+focus.dataset.moveChoice+'"]')?.focus({preventScroll:true});
 }
}
const memberDialog=$('memberships');
function openMembership(t){
 membershipId=t.id;$('membership-title-name').textContent='¿En qué listas quieres tener «'+t.title+'»?';$('membership-new-name').value='';$('membership-warning').textContent='';
 $('membership-options').replaceChildren(...state.lists.map(l=>{
   const included=l.items.includes(t.id), input=node('input'), label=node('label','','inline');
   input.type='checkbox';input.name='destination';input.value=l.id;input.checked=included;
   label.append(input,document.createTextNode(l.name));return label;
 }));
 memberDialog.showModal();
}
$('membership-close').addEventListener('click',()=>memberDialog.close());
$('membership-form').addEventListener('submit',e=>{
 e.preventDefault();const title=M.getTitle(state,membershipId);if(!title)return;
 const ids=new Set(new FormData(e.currentTarget).getAll('destination'));
 const name=$('membership-new-name').value.trim();
 if(name){const l=M.newList(state,name);if(l)ids.add(l.id);}
 const empty=!ids.size, warning=$('membership-warning');
 if(empty&&!warning.textContent){warning.textContent='No has dejado ninguna lista marcada. Pulsa LISTO, OK otra vez si quieres quitar el título de todas.';return;}
 const token=M.setMembership(state,title.id,ids);
 if(!token){memberDialog.close();return;}
 // Retener el título fuera de listas hasta que expire «Deshacer».
 memberDialog.close();change();moveNotice(token,'Listas de «'+title.title+'» actualizadas.');
});
$('membership-form').addEventListener('input',()=>{$('membership-warning').textContent='';});
$('toggle-maintenance').addEventListener('click',()=>{
 const panel=$('maintenance-panel');panel.hidden=!panel.hidden;
 $('toggle-maintenance').setAttribute('aria-expanded',String(!panel.hidden));
});
$('maintenance-panel').addEventListener('keydown',e=>{if(e.key==='Escape'){$('toggle-maintenance').click();$('toggle-maintenance').focus();e.preventDefault();}});
function artCandidates(){return visibleTitles.filter(t=>!t.poster&&!artTried.has(t.id));}
function updateArt(){
 const b=$('load-art');const pending=artCandidates();b.hidden=!pending.length&&!artRun;$('maintenance-art-help').hidden=b.hidden;b.disabled=Boolean(artRun);
 b.textContent=artRun?'Buscando miniaturas…':pending.length>20?'Buscar 20 miniaturas':'Buscar miniaturas';
}
$('load-art').addEventListener('click',async()=>{
 if(!key){notify('Guarda tu clave de TMDB en Ajustes para buscar miniaturas.');return;}
 if(artRun)return;
 const queue=artCandidates().slice(0,20);if(!queue.length)return;
 const line=$('art-status'), run={total:queue.length,done:0,added:0};artRun=run;updateArt();line.hidden=false;
 let paused=false,failed=0;
 line.textContent='Buscando las carátulas en TMDB…';
 for(const item of queue){
   try{
     const ts=await findTitles(item.title,item.type);
     const exact=ts.filter(t=>M.normalize(t.title)===M.normalize(item.title)&&(!item.year||t.year===item.year));
     if(exact.length===1&&exact[0].poster){const saved=M.getTitle(state,item.id);if(saved&&!saved.poster){saved.poster=exact[0].poster;run.added++;}}
     artTried.add(item.id);run.done++;line.textContent=run.done+' de '+run.total+' consultadas…';
   }catch(e){failed++;if(failed>=2){paused=true;break;}}
 }
 artRun=null;
 if(run.added)save();
 renderLists();
 line.textContent=run.added+' miniaturas añadidas.'+(paused?' TMDB no respondió a algunas consultas. Reintenta más tarde.':' Si falta alguna, puedes buscarla desde su ficha.');
});
function route(){
 const raw=location.hash.slice(1), screen=screens.includes(raw)?raw:'inicio';
 for(const id of screens)$(id).hidden=id!==screen;
 for(const a of document.querySelectorAll('nav a'))if(a.hash==='#'+screen)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');
 if(screen==='inicio'){renderLists();refreshSaved();}else pendingCardMove=null;if(screen==='ajustes'){renderSubscriptions();updateImportReview();}
}
window.addEventListener('hashchange',route);
$('toggle-local-search').addEventListener('click',()=>{
 const panel=$('local-search');panel.hidden=!panel.hidden;$('toggle-local-search').setAttribute('aria-expanded',String(!panel.hidden));
 if(panel.hidden)$('local-query').value='';else $('local-query').focus();
 renderLists();
});
$('local-query').addEventListener('input',renderLists);
$('local-query').addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();$('toggle-local-search').click();$('toggle-local-search').focus();}});
$('local-query-clear').addEventListener('click',()=>{$('local-query').value='';renderLists();$('local-query').focus();});

$('local-type').addEventListener('click',e=>{const b=e.target.closest('button[data-kind]');if(!b)return;localType=b.dataset.kind;renderLists();});
$('toggle-filters').addEventListener('click',()=>{const panel=$('list-filters');panel.hidden=!panel.hidden;$('toggle-filters').setAttribute('aria-expanded',String(!panel.hidden));});
$('clear-filters').addEventListener('click',()=>{
 localType='';$('local-source').value='imdb';$('local-imdb').value='0';$('local-duration').value='0';$('local-mine').checked=false;renderLists();$('toggle-filters').focus();
});
for(const id of ['local-imdb','local-source','local-duration','local-sort','local-mine'])$(id).addEventListener('input',renderLists);
for(const id of ['local-imdb','local-source','local-duration','local-mine'])$(id).addEventListener('change',()=>{
 const l=M.list(state,active), titles=l?.items.map(id=>M.getTitle(state,id)).filter(Boolean)||[];
 if($('local-mine').checked&&myPlatforms.length)queueProviders(titles);
 if(Number($('local-duration').value)||(Number($('local-imdb').value)&&$('local-source').value==='tmdbRating'))queueMetadata(titles);
});
$('new-list').addEventListener('submit',e=>{e.preventDefault();const l=M.newList(state,$('list-name').value);if(!l)return;active=l.id;pendingCardMove=null;$('local-query').value='';$('list-name').value='';change();});
function keyMessage(){ $('key-status').textContent=key?(keyGet(KEY)?'Hay una clave guardada en este dispositivo.':'Hay una clave para esta sesión.'): 'Todavía no hay una clave configurada.';}
function enterKey(){
 const newKey=$('api-key').value.trim();if(newKey){if(/\s/.test(newKey)){ $('key-status').textContent='La clave contiene espacios. Pégala de nuevo sin espacios.';return false;}key=newKey;const ok=keySet(KEY,$('remember-key').checked?key:null);$('api-key').value='';if(!ok){$('key-status').textContent='Clave válida para esta sesión, pero el navegador no pudo recordarla.';return true;}}
 else if(key&&!$('remember-key').checked)keySet(KEY,null);
 else if(key&&$('remember-key').checked)keySet(KEY,key);
 keyMessage();return Boolean(key);
}
$('key-form').addEventListener('submit',e=>{e.preventDefault();if(enterKey()){queueRatings(Object.values(state.titles));renderLists();}});
$('forget-key').addEventListener('click',()=>{key='';const ok=keySet(KEY,null);$('api-key').value='';keyMessage();if(!ok)$('key-status').textContent='No pude borrar el almacenamiento de este navegador.';});
$('test-key').addEventListener('click',async()=>{if(!enterKey())return;$('key-status').textContent='Comprobando…';try{await api('configuration');$('key-status').textContent='TMDB acepta la clave.';}catch(e){$('key-status').textContent=e.message;}});
async function api(path,params={}){
 if(!key)throw Error('Añade tu clave de TMDB en Ajustes para buscar.');
 const u=new URL('https://api.themoviedb.org/3/'+path);
 for(const [k,v] of Object.entries(params))if(v!==''&&v!=null)u.searchParams.set(k,String(v));
 const headers={accept:'application/json'};
 if(key.startsWith('eyJ'))headers.Authorization='Bearer '+key;else u.searchParams.set('api_key',key);
 const ctrl=new AbortController(), timer=setTimeout(()=>ctrl.abort(),12000);
 try{
  let rsp;try{rsp=await fetch(u,{headers,signal:ctrl.signal,credentials:'omit',referrerPolicy:'no-referrer'});}catch(e){throw Error(e.name==='AbortError'?'TMDB tardó demasiado. Vuelve a intentarlo.':'No se pudo conectar con TMDB. Comprueba internet.');}
  if(rsp.status===401||rsp.status===403)throw Error('TMDB rechazó la clave. Revísala en Ajustes.');
  if(rsp.status===429)throw Error('TMDB ha limitado las consultas. Espera un poco y reintenta.');
  if(!rsp.ok)throw Error('TMDB no pudo responder a esta consulta ('+rsp.status+').');
  try{return await rsp.json();}catch{throw Error('TMDB devolvió una respuesta que no se pudo leer.');}
 }finally{clearTimeout(timer);}
}
async function findTitles(q,type=''){
 const data=await api('search/'+(type||'multi'),{query:q,language:'es-ES',include_adult:false,page:1});
 const raw=Array.isArray(data.results)?data.results:[];
 return raw.map(r=>M.fromTmdb(type?{...r,media_type:type}:r)).filter(Boolean).slice(0,20);
}
function listPicker(idLabel='Lista de destino',selected='pending'){
 const label=node('label',idLabel), picker=node('select');options(picker,state.lists.map(l=>[l.id,l.name]),selected);label.append(picker);return {label,picker};
}
const availableNames=rows=>[...new Set((Array.isArray(rows)?rows:[]).map(x=>x?.provider_name).filter(x=>typeof x==='string'&&x.trim()&&x.length<=90))].sort();
function filterPlatformNames(names){
 const ids=new Set(names.map(name=>platformIds.get(name)).filter(Boolean));
 return [...new Set([...names,...[...platformIds].filter(([,id])=>ids.has(id)).map(([name])=>name)])];
}
function acceptPlatformCatalog(rows){
 const byId=new Map(), withoutId=[];
 for(const raw of rows){
  const name=availableNames([raw])[0];if(!name)continue;
  const id=raw.provider_id, rank=raw.display_priorities?.ES??raw.display_priority;
  const entry={name,rank:Number.isFinite(rank)&&rank>=0?rank:Infinity};
  if(!Number.isSafeInteger(id)||id<1){withoutId.push(entry);continue;}
  if(!byId.has(id)||entry.rank<byId.get(id).rank)byId.set(id,entry);
 }
 const entries=[...byId.values(),...withoutId];if(!entries.length)return;
 const current=name=>byId.get(platformIds.get(name))?.name||name;
 const featured=featuredPlatforms.map(current);
 for(const [id,entry] of byId)platformIds.set(entry.name,id);
 keySet(PLATFORM_IDS,JSON.stringify([...platformIds].slice(-1500)));
 catalogPlatforms=sortPlatforms(entries.map(x=>x.name));
 const highlights=[...new Set(featured.filter(n=>catalogPlatforms.includes(n)))];
 const ranked=entries.filter(x=>Number.isFinite(x.rank)).sort((a,b)=>a.rank-b.rank||a.name.localeCompare(b.name,'es'));
 if(highlights.length<7)for(const {name} of ranked){
   if(!highlights.includes(name))highlights.push(name);
   if(highlights.length>=7)break;
 }
 catalogFeatured=highlights;
 const next=sortPlatforms(myPlatforms.map(current));
 if(JSON.stringify(next)!==JSON.stringify(sortPlatforms(myPlatforms)))savePlatforms(next);
 if(draftPlatforms)draftPlatforms=new Set([...draftPlatforms].map(current));
}
function sortPlatforms(names){return [...new Set(names)].sort((a,b)=>a.localeCompare(b,'es',{sensitivity:'base',numeric:true}));}
function savePlatforms(names){
 const next=sortPlatforms(names);
 if(!keySet(SUBS,JSON.stringify(next)))return false;
 myPlatforms=next;
 renderSubscriptions();
 renderLists();
 $('subs-status').textContent=next.length===1?'1 plataforma guardada.':next.length?next.length+' plataformas guardadas.':'No hay plataformas marcadas.';
 return true;
}
function renderSubscriptions(){
 const box=$('subscriptions');box.replaceChildren();
 if(!myPlatforms.length){box.append(node('p','Todavía no has marcado ninguna plataforma.','muted'));return;}
 for(const name of sortPlatforms(myPlatforms)){
  const chip=node('span','','platform-chip');
  const remove=btn('×',()=>{
   if(!savePlatforms(myPlatforms.filter(n=>n!==name))){$('subs-status').textContent='No pude guardar el cambio en este navegador.';return;}
   $('edit-platforms').focus();
  });
  remove.setAttribute('aria-label','Quitar '+name);chip.append(node('span',name),remove);box.append(chip);
 }
}
function renderPlatformOptions(){
 if(!draftPlatforms)return;
 const box=$('platform-options'), q=M.normalize($('platform-query').value);
 const catalog=[...(catalogPlatforms.length?catalogPlatforms:[...defaultPlatforms,...Object.values(state.titles).flatMap(t=>t.providers)]),...myPlatforms,...draftPlatforms];
 const entries=sortPlatforms(catalog).filter(name=>M.normalize(name).includes(q));
 const featured=catalogFeatured.filter(name=>entries.includes(name));
 const others=entries.filter(name=>!catalogFeatured.includes(name));
 const renderGroup=(heading,names)=>{
  if(!names.length)return;
  box.append(node('h3',heading,'platform-group'));
  for(const name of names){
   const label=node('label','','inline');const input=node('input');input.type='checkbox';input.value=name;input.checked=draftPlatforms.has(name);
   input.addEventListener('change',()=>{if(input.checked)draftPlatforms.add(name);else draftPlatforms.delete(name);updatePlatformCount();});
   label.append(input,document.createTextNode(name));box.append(label);
  }
 };
 box.replaceChildren();renderGroup('Destacadas',featured);renderGroup('Resto de plataformas (A–Z)',others);
 if(!box.children.length)box.append(node('p','No hay plataformas con ese nombre.','muted'));
}
function updatePlatformCount(){
 const count=draftPlatforms?.size||0;
 $('platform-count').textContent=count===1?'1 seleccionada':count+' seleccionadas';
}
async function loadPlatformOptions(){
 const status=$('platform-status'), order=++catalogRequest, current=key;
 if(catalogKey!==current){catalogPlatforms=[];catalogFeatured=featuredPlatforms;catalogKey=null;}
 if(!current){status.textContent='Marca las opciones conocidas. Guarda tu clave de TMDB para ver el catálogo de España.';return;}
 if(catalogKey===current&&Date.now()-catalogFetchedAt<FRESH){status.textContent='Catálogo de España de TMDB.';return;}
 status.textContent='Consultando el catálogo de España…';
 try{
  const results=await Promise.all(['movie','tv'].map(k=>api('watch/providers/'+k,{watch_region:'ES',language:'es-ES'})));
  if(order!==catalogRequest||current!==key)return;
  acceptPlatformCatalog(results.flatMap(r=>Array.isArray(r.results)?r.results:[]));
  catalogKey=current;catalogFetchedAt=Date.now();
  status.textContent='Catálogo de España de TMDB.';
  renderPlatformOptions();
 }catch(e){if(order===catalogRequest)status.textContent=e.message+' Puedes elegir entre las opciones conocidas.';}
}
$('edit-platforms').addEventListener('click',()=>{
 draftPlatforms=new Set(myPlatforms);$('platform-query').value='';$('platform-error').textContent='';
 void loadPlatformOptions();renderPlatformOptions();updatePlatformCount();$('platform-dialog').showModal();$('platform-query').focus();
});
$('platform-query').addEventListener('input',renderPlatformOptions);
$('platform-query').addEventListener('keydown',e=>{if(e.key==='Enter')e.preventDefault();});
$('platform-cancel').addEventListener('click',()=>$('platform-dialog').close());
$('platform-dialog').addEventListener('close',()=>{draftPlatforms=null;});
$('subscriptions-form').addEventListener('submit',e=>{
 e.preventDefault();
 if(!draftPlatforms)return;
 if(savePlatforms([...draftPlatforms]))$('platform-dialog').close();
 else $('platform-error').textContent='No pude guardar la selección en este navegador.';
});
function stored(t){return Object.values(state.titles).find(x=>x.id===t.id||(x.tmdbId&&x.tmdbId===t.tmdbId&&x.type===t.type));}
function rememberProvider(t,p){
 const old=stored(t);if(!old)return;
 old.providers=availableNames(['flatrate','free','ads','rent','buy'].flatMap(k=>Array.isArray(p?.[k])?p[k]:[]));
 old.subscriptionProviders=availableNames(p?.flatrate);
 old.providerAt=Date.now();old.providersChecked=true;
}
function requestProviders(t){
 const id=t.type+'/'+t.tmdbId;if(providerRequests.has(id))return providerRequests.get(id);
 const req=api(id+'/watch/providers').then(data=>data.results?.ES??null).finally(()=>providerRequests.delete(id));providerRequests.set(id,req);return req;
}
function queueProviders(titles,{force=false,report=false}={}){
 if(!key){if(report)notify('Guarda tu clave de TMDB para consultar plataformas.');return;}
 let n=0;for(const t of titles){if(!t?.tmdbId)continue;if(!force&&t.providerAt>Date.now()-FRESH)continue;providerPending.set(t.type+'/'+t.tmdbId,t);n++;}
 if(report)notify(n?'Actualizando '+n+' títulos en segundo plano.':'No hay títulos vinculados a TMDB en esta lista.');
 if(n&&!providerRun)void processProviders(report);
}
async function processProviders(report){
 providerRun=true;$('update-platforms').disabled=true;let done=0,failed=0;
 try{
  while(providerPending.size&&key){
   const work=[...providerPending.entries()].slice(0,3);
   for(const [id] of work)providerPending.delete(id);
   await Promise.all(work.map(async([,t])=>{try{rememberProvider(t,await requestProviders(t));done++;}catch{failed++;}}));
   if(done)save();
   if(failed>=3){providerPending.clear();break;}
  }
 }finally{providerRun=false;requestListRender();if(report)notify(failed?done+' actualizados; algunas consultas fallaron.':done+' títulos actualizados.');}
}
function refreshSaved(){
 if(document.hidden||$('inicio').hidden||!key)return;
 const list=M.list(state,active);if(list){const titles=list.items.map(id=>M.getTitle(state,id)).filter(Boolean);const all=$('local-mine').checked;queueProviders(all?titles:titles.filter(t=>t?.tmdbId&&t.providerAt<=Date.now()-FRESH).slice(0,20));queueMetadata(titles);}
}
$('update-platforms').addEventListener('click',()=>{const l=M.list(state,active);if(l)queueProviders(l.items.map(id=>M.getTitle(state,id)).filter(t=>t?.tmdbId).sort((a,b)=>a.providerAt-b.providerAt).slice(0,20),{force:true,report:true});});
let ratingWorker, ratingCounter=0, ratingTimer, ratingReady=false, ratingBusy=false;
const ratingCallbacks=new Map(), ratingPending=new Map(), ratingMiss=new Set();
function ratingJob(type,extra={}){
 if(!ratingWorker){
  ratingWorker=new Worker('./ratings-worker.js?v=12-borrado');
  ratingWorker.onmessage=({data})=>{const c=ratingCallbacks.get(data.rid);if(!c)return;ratingCallbacks.delete(data.rid);data.error?c.reject(Error(data.error)):c.resolve(data);};
  ratingWorker.onerror=()=>{for(const c of ratingCallbacks.values())c.reject(Error('No se pudo iniciar el lector de IMDb.'));ratingCallbacks.clear();ratingWorker?.terminate();ratingWorker=null;};
 }
 return new Promise((resolve,reject)=>{const rid=++ratingCounter;ratingCallbacks.set(rid,{resolve,reject});ratingWorker.postMessage({rid,type,...extra});});
}
function queueRatings(ts){
 if(!ratingReady||!key)return;
 for(const t of ts)if(t?.tmdbId&&t.imdb===null&&!ratingMiss.has(t.id))ratingPending.set(t.id,t);
 if(!ratingPending.size||ratingBusy)return;
 clearTimeout(ratingTimer);ratingTimer=setTimeout(()=>void lookupRatings(),700);
}
async function lookupRatings(){
 if(ratingBusy||!ratingReady)return;ratingBusy=true;const wanted=[...ratingPending.values()];ratingPending.clear();
 const ids=new Map();
 try{
  for(let i=0;i<wanted.length;i+=3)await Promise.all(wanted.slice(i,i+3).map(async(t)=>{
   try{if(!t.imdbId){
    const d=await api(t.type+'/'+t.tmdbId+'/external_ids');
    if(/^tt\d{5,15}$/.test(d.imdb_id??''))t.imdbId=d.imdb_id;
   }
   if(t.imdbId){if(!ids.has(t.imdbId))ids.set(t.imdbId,[]);ids.get(t.imdbId).push(t);}else ratingMiss.add(t.id);
   }catch{}
  }));
  if(ids.size){
   const r=await ratingJob('lookup',{ids:[...ids.keys()]});
   for(const [id,ts] of ids){
    for(const t of ts){
     const x=stored(t);if(!x||x.imdb!==null)continue;
     if(r.value?.[id])x.imdb=r.value[id];else ratingMiss.add(x.id);
    }
   }
   save();renderLists();
  }
 }catch(e){$('ratings-status').textContent=e.message;}
 finally{ratingBusy=false;if(displayedRating?.seq===detailVersion)setDetailRatings(displayedRating.t,displayedRating.box);if(ratingPending.size)queueRatings([]);}
}
async function loadPersonalRatings(){
 if(!('Worker' in window)||!('indexedDB' in window))return;
 try{
  const r=await ratingJob('load');ratingReady=Boolean(r.value);
  if(ratingReady){$('ratings-status').textContent='Archivo guardado: '+r.value;queueRatings(Object.values(state.titles));}
 }catch{}
}
$('ratings-form').addEventListener('submit',async e=>{
 e.preventDefault();const file=$('ratings-file').files[0];if(!file)return;
 const st=$('ratings-status');st.textContent='Comprobando el archivo local…';e.submitter.disabled=true;
 try{const r=await ratingJob('install',{file});ratingReady=true;ratingMiss.clear();
  st.textContent=r.persistent?'Archivo guardado. Las notas nuevas se buscan en segundo plano.':'Archivo cargado para esta sesión. El navegador no pudo guardarlo.';
  queueRatings(Object.values(state.titles));
 }catch(e){st.textContent=e.message;}finally{e.submitter.disabled=false;}
});
$('ratings-forget').addEventListener('click',async()=>{try{await ratingJob('forget');ratingReady=false;ratingPending.clear();$('ratings-file').value='';$('ratings-status').textContent='Archivo retirado. Las notas ya guardadas se conservan.';}catch(e){$('ratings-status').textContent=e.message;}});
function afterAdding(ts){const saved=ts.map(stored).filter(Boolean);queueProviders(saved);queueRatings(saved);queueMetadata(saved);}
async function enrichCards(titles,cards,current){
 const limit=Math.min(titles.length,10);
 for(let i=0;i<limit&&current();i+=3){
  await Promise.all(titles.slice(i,Math.min(i+3,limit)).map(async(t,offset)=>{
   try{await requestMetadata(t);}catch{return;}
   const card=cards[i+offset];
   if(!current()||!card?.isConnected)return;
   const facts=card.querySelector('.card-identity'), duration=card.querySelector('.card-duration'), item=stored(t)||t;
   facts.textContent=identityLine(item);facts.hidden=!facts.textContent;
   duration.textContent=item.runtime?'Duración: '+runtimeText(item):'';duration.hidden=!duration.textContent;
  }));
 }
}
function searchCard(t){const c=card(t,[btn('Ficha',()=>showDetail(t))],false);const {label,picker}=listPicker('Guardar en');const row=node('div','','row');row.append(label,btn('Añadir',()=>{if(M.add(state,picker.value,t)){change('Añadida a '+M.list(state,picker.value).name+'.');afterAdding([t]);}else notify('Ya está en esa lista.');},'primary'));c.append(row);return c;}
$('search-form').addEventListener('submit',async e=>{
 e.preventDefault();const q=$('search-query').value.trim();if(!q)return;
 const seq=++searchVersion;$('search-cards').replaceChildren();$('search-status').textContent='Buscando…';
 try{const ts=await findTitles(q);if(seq!==searchVersion)return;$('search-status').textContent=ts.length?ts.length+' resultados':'No se encontraron películas ni series.';const cards=ts.map(searchCard);$('search-cards').replaceChildren(...cards);void enrichCards(ts,cards,()=>seq===searchVersion);}
 catch(e){if(seq===searchVersion)$('search-status').textContent=e.message;}
});
$('batch-file').addEventListener('change',async()=>{const f=$('batch-file').files[0];if(!f)return;if(f.size>1000000){notify('El TXT es demasiado grande.');return;}try{$('batch-input').value=await f.text();}catch{notify('No pude leer el TXT.');}});
$('batch-start').addEventListener('submit',e=>{
 e.preventDefault();if(!key){$('batch-review').textContent='Añade tu clave de TMDB en Ajustes para buscar.';return;}
 const lines=M.parseLines($('batch-input').value);if(!lines.length){$('batch-review').textContent='Escribe al menos un título.';return;}
 batch={lines,i:0,added:0,existing:0,skipped:0,target:$('batch-list').value,revision:0,done:false};$('batch-reset').hidden=false;reviewNext();
});
$('batch-reset').addEventListener('click',()=>{batch=null;$('batch-reset').hidden=true;$('batch-review').textContent='Lote terminado. Los títulos confirmados permanecen guardados.';});
function reviewNext(){
 const b=batch, box=$('batch-review');if(!b)return;
 if(b.i>=b.lines.length){b.done=true;$('batch-reset').hidden=true;box.replaceChildren(node('h2','Lote completado'),node('p',b.added+' añadidos · '+b.existing+' ya en la lista · '+b.skipped+' omitidos'));return;}
 const q=b.lines[b.i], n=b.i;const frame=node('section','','review');
 const progress=node('p','Título '+(n+1)+' de '+b.lines.length+' · '+M.list(state,b.target).name,'batch-count');
 const row=node('div','','row batch-actions'), status=node('p'), match=node('div','','cards');
 const selected=new Map(), count=node('span','','batch-count');
 const next=(skip)=>{
   if(batch!==b||b.i!==n||b.done||(!skip&&!selected.size))return;
   if(skip)b.skipped++;
   else{
     for(const t of selected.values()){if(M.add(state,b.target,t))b.added++;else b.existing++;}
     change();afterAdding([...selected.values()]);
   }
   b.i++;reviewNext();box.querySelector('h2')?.focus({preventScroll:true});
 };
 const done=btn('Listo',()=>next(false),'primary');
 function updateSelection(){done.disabled=!selected.size;count.textContent=selected.size+' seleccionados';}
 const title=node('h2',q);title.tabIndex=-1;
 row.append(done,btn('Omitir título',()=>next(true)),count);updateSelection();
 frame.append(progress,title,status,match,row);box.replaceChildren(frame);
 async function lookup(){
  const rev=++b.revision;status.textContent='Buscando…';match.replaceChildren();
  try{const ts=await findTitles(q);if(batch!==b||b.i!==n||rev!==b.revision)return;
   status.textContent=ts.length?'Marca todas las coincidencias que quieras guardar.':'No hay coincidencias. Puedes omitir este título.';
   const cards=ts.map(t=>{
     const action=btn('Seleccionar',()=>{
       if(selected.has(t.id))selected.delete(t.id);else selected.set(t.id,t);
       display();updateSelection();
     },'secondary pick-result');
     action.setAttribute('aria-label','Seleccionar '+t.title+' · '+kind(t.type)+(t.year?' · '+t.year:''));
     function display(){action.setAttribute('aria-pressed',String(selected.has(t.id)));action.textContent=selected.has(t.id)?'✓ Seleccionado':'Seleccionar';}
     display();return card(t,[action],false);
   });match.replaceChildren(...cards);void enrichCards(ts,cards,()=>batch===b&&b.i===n&&rev===b.revision);
  }catch(e){if(batch===b&&b.i===n&&rev===b.revision){status.textContent=e.message;match.replaceChildren(btn('Reintentar',lookup));}}
 }
 lookup();
}
const resetDialog=$('reset-lists-dialog'), resetInput=$('reset-lists-input'), resetAccept=$('reset-lists-accept');
let resetSnapshot='';
$('reset-lists').addEventListener('click',()=>{
 resetSnapshot=JSON.stringify(state.lists);resetInput.value='';resetAccept.disabled=true;
 resetDialog.showModal();$('reset-lists-cancel').focus();
});
$('reset-lists-cancel').addEventListener('click',()=>resetDialog.close());
resetInput.addEventListener('input',()=>{resetAccept.disabled=resetInput.value!=='BORRADO TOTAL';});
resetInput.addEventListener('keydown',e=>{if(e.key==='Enter')e.preventDefault();});
resetDialog.addEventListener('close',()=>{resetInput.value='';resetAccept.disabled=true;});
resetAccept.addEventListener('click',()=>{
 if(!resetDialog.open||resetInput.value!=='BORRADO TOTAL')return;
 if(unreadableDB||keyGet(DB)!==persistedDB||resetSnapshot!==JSON.stringify(state.lists)){
  resetDialog.close();$('import-status').textContent='Las listas cambiaron o no se pudieron leer. No se ha borrado nada.';return;
 }
 const next=M.initial(), serialized=JSON.stringify(M.backup(next));
 if(!keySet(DB,serialized)){resetDialog.close();$('import-status').textContent='El navegador no pudo guardar el cambio. No se ha borrado nada.';return;}
 if(importRun)importRun.paused=true;guidedReview=null;maintenanceResult=null;reviewIssues.clear();reviewCandidates.clear();keySet(IMPORT_REVIEW,null);
 persistedDB=serialized;state=next;active='pending';pinned=[];keySet(PINNED,null);
 pendingCardMove=null;moveToken=null;clearTimeout(moveTimer);$('move-notice').hidden=true;
 $('more-lists-panel').hidden=true;$('more-lists').setAttribute('aria-expanded','false');
 $('local-query').value='';$('local-search').hidden=true;$('toggle-local-search').setAttribute('aria-expanded','false');
 $('list-name').value='';$('batch-reset').click();$('batch-input').value='';$('batch-file').value='';
 artTried.clear();resetDialog.close();refresh();refreshSaved();updateImportReview();
 $('import-status').textContent='Borrado total completado. «Por ver» y «Vistas» están vacías. Tus ajustes se conservaron.';
});
const RECOVERY='series-peliculas:list-recovery';
const importDialog=$('import-dialog'), importStep=$('import-step'), importFile=$('import-files');
let importMode='add', transfer=null;
function downloadLists(copy,name){
 if(!copy)return;
 const url=URL.createObjectURL(new Blob([JSON.stringify(copy,null,2)],{type:'application/json'}));
 const a=node('a');a.href=url;a.download=name+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
const fileSafe=s=>M.normalize(s).replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'lista';
const dateTag=()=>new Date().toISOString().slice(0,10);
function chooseImport(mode){importMode=mode;importFile.value='';importFile.click();}
$('import-add').addEventListener('click',()=>chooseImport('add'));
$('import-replace').addEventListener('click',()=>chooseImport('replace'));
$('export').addEventListener('click',()=>downloadLists(M.backup(state),'qqv-mis-listas-'+dateTag()));
$('export-one').addEventListener('click',()=>{
 const list=M.list(state,$('export-list').value);
 if(list)downloadLists(M.backupOne(state,list.id),'qqv-'+fileSafe(list.name)+'-'+dateTag());
});
function recoveryCopies(){
 const value=JSON.parse(keyGet(RECOVERY)||'[]');
 if(!Array.isArray(value)||value.some(r=>!r?.copy||typeof r.id!=='string'))throw Error('No se pudo leer la copia de seguridad anterior.');
 return value;
}
function renderRecovery(){
 const options=$('recovery-options');options.replaceChildren();
 let rows=[];try{rows=recoveryCopies();}catch(e){options.append(node('p',e.message));}
 for(const entry of rows){
  const line=node('p','', 'recovery-line');
  line.append(btn('Descargar copia de «'+entry.name+'»',()=>downloadLists(entry.copy,'qqv-respaldo-'+fileSafe(entry.name)+'-'+entry.date)));
  options.append(line);
 }
 $('recovery').hidden=!options.childElementCount;
}
renderRecovery();
const cancelTransfer=()=>importDialog.close();
importDialog.addEventListener('close',()=>{transfer=null;});
window.addEventListener('storage',e=>{if(transfer&&(e.key===DB||e.key===null||e.key===RECOVERY))transfer.stale=true;});
function reportImport(text){$('import-status').textContent=text;}
function step(title,description){
 $('import-title').textContent=title;
 importStep.replaceChildren(node('p',description));
}
function actions(...buttons){
 const row=node('footer','','choice-footer');
 row.append(...buttons);importStep.append(row);
 buttons[0]?.focus({preventScroll:true});
}
function finishTransfer(){
 const session=transfer;
 if(!session.choices.length){cancelTransfer();reportImport('No se cambió ninguna lista.');return;}
 step('Aplicar los cambios','Revisa qué hará QQV. Las listas que no aparecen quedarán como están.');
 const summary=node('ul','','transfer-summary');
 for(const c of session.choices){
  const label=c.mode==='replace'?'Reemplazar «':'Añadir a «';
  summary.append(node('li',label+c.name+'» · '+c.result.total+' títulos al terminar'));
 }
 importStep.append(summary);
 actions(btn('Cancelar',cancelTransfer),btn('Aplicar cambios',()=>commitTransfer(session),'primary'));
}
const listFingerprint=s=>JSON.stringify(s.lists);
function commitTransfer(session){
 if(unreadableDB){cancelTransfer();reportImport('La copia guardada no se puede leer y no se sobrescribirá.');return;}
 if(transfer!==session||session.stale||keyGet(DB)!==persistedDB||listFingerprint(state)!==session.fingerprint||(keyGet(DB)!==session.rawDB&&keyGet(DB)!==JSON.stringify(M.backup(state)))){cancelTransfer();reportImport('Tus listas cambiaron mientras revisabas la copia. No se aplicaron cambios. Vuelve a abrir el archivo.');return;}
 let priorRecovery=null,recoveryWasWritten=false;
 try{
  const next=structuredClone(state);
  for(const choice of session.choices)M.applyPlan(next,choice.plan,choice.args);
  const serialized=JSON.stringify(M.backup(next));
  if(session.backups.size){
   priorRecovery=keyGet(RECOVERY);
   const rows=recoveryCopies().filter(r=>!session.backups.has(r.id));
   rows.push(...[...session.backups].map(([id,entry])=>({...entry,copy:M.backupOne(state,id)})));
   const copy=JSON.stringify(rows);
   recoveryWasWritten=keySet(RECOVERY,copy);
   if(!recoveryWasWritten||keyGet(RECOVERY)!==copy)throw Error('No se pudo guardar la copia de seguridad. No se cambió ninguna lista.');
  }
  if(!keySet(DB,serialized))throw Error('El navegador no pudo guardar los cambios. No se aplicó la importación.');
  recoveryWasWritten=false;
  persistedDB=serialized;state=next;pendingCardMove=null;moveToken=null;clearTimeout(moveTimer);$('move-notice').hidden=true;
  const rows=session.choices.map(c=>c.name+': '+(c.mode==='replace'?c.result.total+' títulos tras reemplazar':c.result.added+' añadidos')+(c.result.invalid?' · '+c.result.invalid+' títulos no válidos omitidos':''));
  cancelTransfer();refresh();refreshSaved();updateImportReview();renderRecovery();reportImport(rows.join(' · '));
 }catch(e){if(recoveryWasWritten)keySet(RECOVERY,priorRecovery);cancelTransfer();renderRecovery();reportImport(e.message);}
}
function approvedList(plan,mode,id){
 const session=transfer,dest=M.list(session.draft,id),name=dest?.name||plan.name;
 if(mode==='replace'&&!dest)return;
 try{
  if(mode==='replace'&&!session.backups.has(id)){
   const original=M.backupOne(state,id);
   if(!original)throw Error('No se encontró la lista original. No se ha cambiado nada.');
   session.backups.set(id,{id,name,date:dateTag(),copy:original});
  }
  const args={id,mode,create:!dest};
  const result=M.applyPlan(session.draft,plan,args);args.id=result.id;
  session.choices.push({mode,name,result,plan,args});
  session.index++;
  renderImport();
 }catch(e){cancelTransfer();reportImport(e.message);}
}
function confirmImport(plan,mode,id){
 const dest=M.list(transfer.draft,id),name=dest?.name||plan.name;
 const replacement=mode==='replace';
 const back=btn('No',renderImport,'move-no');
 step(replacement?'Reemplazar «'+name+'»':'Añadir a «'+name+'»',replacement?'¿Quieres reemplazar la lista «'+name+'»?':'¿Añadir estos títulos a «'+name+'» sin borrar los que ya tienes?');
 actions(back,btn('Sí',()=>{
  if(!replacement){approvedList(plan,mode,id);return;}
  const number=plan.records.length;
  step('Confirma el reemplazo','«'+name+'» tiene '+dest.items.length+' títulos. Después quedará solo con los '+number+' títulos distintos del archivo. Se guardará una copia antes. Las demás listas no se borran.');
  actions(btn('No',renderImport,'move-no'),btn('Sí, reemplazar',()=>approvedList(plan,mode,id),'primary'));
 },replacement?'primary':'secondary'));
}
function renderImport(){
 const session=transfer;if(!session)return;
 if(session.index>=session.plans.length){finishTransfer();return;}
 const plan=session.plans[session.index], multi=session.plans.length>1;
 const pick=M.importDestination(session.draft,plan);
 const title=multi?'Lista '+(session.index+1)+' de '+session.plans.length+(plan.name?' · '+plan.name:''):'Importar '+(plan.name?'«'+plan.name+'»':'una lista');
 const description=(plan.records.length+' títulos válidos')+(plan.invalid?' · '+plan.invalid+' no válidos. Solo puedes añadir los válidos.':'.');
 step(title,description);
 const label=node('label','Lista de destino'), select=node('select');
 const detect=pick?.id||session.detected||'pending';
 const used=new Set(session.choices.map(c=>c.result.id));
 const items=session.draft.lists.filter(l=>!used.has(l.id)).map(l=>[l.id,l.name]);
 if(plan.id&&!pick)items.push(['new','Crear «'+plan.name+'»']);
 options(select,items,plan.id&&!pick?'new':detect);if(!items.length){label.hidden=true;}
 label.append(select);importStep.append(label);
 const add=btn('Añadir títulos',()=>confirmImport(plan,'add',select.value),'secondary');
 const replace=btn('Reemplazar esta lista',()=>confirmImport(plan,'replace',select.value),'primary');
 const update=()=>{replace.disabled=Boolean(plan.invalid)||select.value==='new'||!select.value;add.disabled=!select.value;};
 select.addEventListener('change',update);update();
 const cancel=btn('Cancelar',cancelTransfer,'move-no');
 const skip=btn('Saltar',()=>{session.index++;renderImport();});
 actions(cancel,...(multi?[skip,add,replace]:session.mode==='add'?[add]:[replace]));
}
importFile.addEventListener('change',async()=>{
 const file=importFile.files[0], mode=importMode;if(!file)return;
 try{
  if(file.size>10000000)throw Error('El archivo supera 10 MB. No se ha cambiado nada.');
  const raw=JSON.parse((await file.text()).replace(/^\uFEFF/,''));
  const plans=M.importPlans(raw), draft=structuredClone(state);
  const words=M.normalize(file.name+' '+(plans[0].name||''));
  const detected=/vist[oa]s?|watched|seen/.test(words)&&!/no[_ -]?vist/.test(words)?'seen':/por[_ -]?ver|pendient|watchlist/.test(words)?'pending':'';
  transfer={plans,draft,mode,index:0,choices:[],backups:new Map(),detected,rawDB:keyGet(DB),fingerprint:listFingerprint(state),stale:false};
  reportImport('');importDialog.showModal();renderImport();
 }catch(e){reportImport(e instanceof SyntaxError?'No se pudo leer este archivo de listas. No se ha cambiado nada.':e.message);}
});
const dialog=$('detail');$('detail-close').addEventListener('click',()=>dialog.close());dialog.addEventListener('close',()=>{detailVersion++;guidedReview=null;});
const episodeRequests=new Map();
let displayedRating=null;
const metadataPending=new Map(), metadataRequests=new Map();let metadataRun=false;
const metadataCache=new Map(), MAX_METADATA_CACHE=160;
function runtimeNeedsCheck(t){return !t.metadataChecked||!t.creditsChecked||(t.type==='tv'&&!t.runtime&&!t.episodeRuntimeChecked);}
function fetchSeason(t,n){
 const id=t.type+'/'+t.tmdbId+'/season/'+n;
 if(episodeRequests.has(id))return episodeRequests.get(id);
 const req=api(id,{language:'es-ES'}).catch(error=>{episodeRequests.delete(id);throw error;});
 if(episodeRequests.size>=60)episodeRequests.delete(episodeRequests.keys().next().value);
 episodeRequests.set(id,req);return req;
}
async function calculateRuntime(t,d,f){
 if(t.type!=='tv'||f.runtime)return;
 const seasons=Array.isArray(d.seasons)?d.seasons:[];
 const ready=seasons.filter(x=>Number.isSafeInteger(x?.season_number)&&x.season_number>0&&x.episode_count>0);
 const last=d.last_episode_to_air;
 const now=Date.now();
 const released=ready.filter(x=>!x.air_date||Date.parse(x.air_date)<=now).sort((a,b)=>a.season_number-b.season_number);
 const best=released.at(-1)?.season_number??(last?.season_number>0?last.season_number:null);
 let measured=[];
 if(best!==null)try{
  const data=await fetchSeason(t,best);
  measured=(Array.isArray(data.episodes)?data.episodes:[])
   .filter(e=>!e.air_date||Date.parse(e.air_date)<=now)
   .map(e=>e.runtime);
 }catch{f.episodeRuntimeChecked=false;}
 if(last?.season_number!==best||!measured.some(n=>Number.isSafeInteger(n)&&n>0))measured.push(last?.runtime);
 const runtime=M.episodeRuntime(measured);
 if(runtime)Object.assign(f,runtime);
 if(f.episodeRuntimeChecked!==false)f.episodeRuntimeChecked=true;
}
function requestMetadata(t,{credits=true}={}){
 const id=t.type+'/'+t.tmdbId, cacheKey=id+(credits?':credits':'');
 const pending=metadataRequests.get(cacheKey);
 if(pending)return pending;
 const cached=metadataCache.get(cacheKey);
 if(cached&&(!credits||cached.credits)&&!runtimeNeedsCheck(t))return Promise.resolve(cached);
 const req=api(id,{language:'es-ES',append_to_response:credits?'credits':''}).then(async d=>{
  const f=M.catalogFacts(d,t.type), desc=typeof d.overview==='string'&&d.overview.trim()?d.overview.trim().slice(0,4000):null;
  await calculateRuntime(t,d,f);
  const target=stored(t)||t;
  for(const item of new Set([target,t]))Object.assign(item,{runtime:f.runtime??item.runtime,runtimeEstimated:f.runtime?f.runtimeEstimated:item.runtimeEstimated,episodeRuntimeChecked:f.runtime?true:(f.episodeRuntimeChecked??item.episodeRuntimeChecked),by:f.by||item.by,byIsCreator:f.by?f.byIsCreator:item.byIsCreator,lead:f.lead||item.lead,producer:f.producer||item.producer,producerRole:f.producer?f.producerRole:item.producerRole,country:f.country||item.country,originalTitle:f.originalTitle||item.originalTitle,creditsChecked:Boolean(item.creditsChecked||d.credits),tmdbRating:f.tmdbRating??item.tmdbRating,genres:f.genres.length?f.genres:item.genres,overview:desc||item.overview,metadataChecked:true});
  if(stored(t))save();
  if(metadataCache.size>=MAX_METADATA_CACHE)metadataCache.delete(metadataCache.keys().next().value);
  metadataCache.set(cacheKey,d);
  return d;
 }).finally(()=>metadataRequests.delete(cacheKey));metadataRequests.set(cacheKey,req);return req;
}
function queueMetadata(titles){
 if(!key)return;
 for(const t of titles)if(t?.tmdbId&&runtimeNeedsCheck(t))metadataPending.set(t.type+'/'+t.tmdbId,t);
 if(!metadataRun&&metadataPending.size)void processMetadata();
}
async function processMetadata(){
 const status=$('metadata-status');metadataRun=true;status.hidden=false;status.textContent='Consultando datos de los títulos en segundo plano…';
 let failed=false;
 try{
  while(metadataPending.size&&key){
   const work=[...metadataPending.entries()].slice(0,3);
   for(const [id] of work)metadataPending.delete(id);
   const completed=await Promise.allSettled(work.map(([,t])=>!runtimeNeedsCheck(t)?null:requestMetadata(t)));
   if(completed.every(r=>r.status==='rejected')){failed=true;metadataPending.clear();break;}
   if(metadataPending.size)await new Promise(r=>setTimeout(r,240));
  }
 }finally{metadataRun=false;requestListRender();status.hidden=!failed;if(failed)status.textContent='No se pudieron consultar algunos datos. Se pueden reintentar al volver a la lista.';}
}
function setDetailRatings(t,box){
 const title=stored(t)||t, values=Object.entries(ratingNames).flatMap(([k,name])=>title[k]!=null?[name+' '+decimal(title[k])]:[]);
 const pending=title.imdb==null&&ratingReady&&key&&title.tmdbId&&!ratingMiss.has(title.id);
 box.replaceChildren(node('strong','Notas: '),document.createTextNode(values.length?values.join(' // '):pending?'Actualizando IMDb…':'No disponibles'));
 if(values.length&&pending)box.append(document.createTextNode(' · Actualizando IMDb…'));
}
function showDetail(t,source=null){
 const seq=++detailVersion, body=$('detail-body');$('detail-title').textContent=t.title;
 const poster=node('img','','detail-poster'), block=node('div','','detail-overview'), facts=node('div','','detail-facts'), scores=node('p','','detail-score');
 const meta=node('p',kind(t.type)+(t.year?' · '+t.year:''),'meta'), ext=node('section','','availability-detail');
 const seasonsArea=node('section','','season-detail'), description=node('section','','detail-synopsis'), synopsis=node('p',t.overview||'Descripción no disponible.');
 const genre=node('p'), runtime=node('p'), identity=node('p','','meta detail-identity');
 const paint=(el,label,value)=>el.replaceChildren(node('strong',label+': '),document.createTextNode(value));
 const paintFields=()=>{const x=stored(t)||t;paint(genre,'Género',x.genres?.join(' / ')||'No disponible');paint(runtime,'Duración',runtimeText(x)||'No disponible');identity.textContent=identityLine(x);identity.hidden=!identity.textContent;setDetailRatings(x,scores);};
 poster.alt='';poster.hidden=!t.poster;if(t.poster)poster.src='https://image.tmdb.org/t/p/w342'+t.poster;
 poster.referrerPolicy='no-referrer';poster.addEventListener('error',()=>{poster.hidden=true;block.classList.add('no-poster');},{once:true});
 if(!t.poster)block.classList.add('no-poster');
 paintFields();displayedRating={t,box:scores,seq};
 description.append(node('h3','Sinopsis'),synopsis);
 ext.append(node('h3','Dónde verla en España'));facts.append(meta,identity,scores,genre,runtime,description);block.append(poster,facts);
 body.replaceChildren(block,ext,seasonsArea);
 if(source&&t.tmdbId){
  const actions=node('section','','detail-controls');
  actions.append(btn('Corregir vínculo',()=>{const current=++detailVersion;void resolveImported(t,source,ext,current,{correct:true});ext.scrollIntoView({block:'nearest'});},'primary'),node('p','Si los datos no coinciden, busca el título correcto en TMDB y pega el enlace','muted'));
  body.append(actions);
 }
 if(!dialog.open)dialog.showModal();
 if(!t.tmdbId){
  if(source&&key)void resolveImported(t,source,ext,seq);
  else ext.append(node('p','Configura tu clave de TMDB para consultar este título.','muted'));
  return;
 }
 if(t.providersChecked){
  appendProviderGroup(ext,'Suscripción',t.subscriptionProviders.map(provider_name=>({provider_name})),'included');
  const other=t.providers.filter(n=>!t.subscriptionProviders.includes(n));
  appendProviderGroup(ext,'Otras opciones · última consulta',other.map(provider_name=>({provider_name})),'other');
  if(!t.providers.length)ext.append(node('p','Sin ofertas indicadas en la última comprobación.','muted'));
  ext.append(node('p','Datos de JustWatch a través de TMDB.','availability-footnote'));
 }
 const status=node('p',key?'Consultando plataformas…':'Configura tu clave para actualizar las plataformas.','muted');ext.append(status);
 if(!key)return;
 requestProviders(t).then(p=>{if(seq===detailVersion)renderExtra(t,source,ext,p);}).catch(e=>{if(seq===detailVersion)status.textContent=e.message;});
 requestMetadata(t).then(d=>{
  if(seq!==detailVersion)return;
  const desc=typeof d.overview==='string'&&d.overview.trim()?d.overview.trim():t.overview;
  synopsis.textContent=desc||'TMDB no ofrece descripción en español para este título.';
  paintFields();if(source)requestListRender();
  const seasons=Array.isArray(d.seasons)?d.seasons.filter(s=>Number.isSafeInteger(s?.season_number)&&s.season_number>=0&&s.season_number<=10000):[];
  const normal=seasons.filter(s=>s.season_number>0).length;
  const count=normal||(Number.isSafeInteger(d.number_of_seasons)&&d.number_of_seasons>0?d.number_of_seasons:0);
  meta.textContent=[kind(t.type),t.year,count?t.type==='tv'?(count===1?'1 temporada':count+' temporadas'):'':''].filter(Boolean).join(' · ');
  if(source&&desc&&!t.overview){t.overview=desc;save();}
  renderSeasons(t,source,seasonsArea,seasons,seq);
 }).catch(e=>{if(seq===detailVersion){if(!t.overview)synopsis.textContent=e.message;if(t.type==='tv')seasonsArea.textContent=e.message;}});
}
const reviewCandidates=new Map(), reviewInFlight=new Map();
let reviewIssues=new Map(), importRun=null;
try{for(const entry of JSON.parse(keyGet(IMPORT_REVIEW)||'[]')){
 if(Array.isArray(entry)&&entry.length===2&&typeof entry[0]==='string'&&['varias','ninguna'].includes(entry[1]))reviewIssues.set(...entry);
}}catch{}
function pendingImports(listId=null){const lists=listId?[M.list(state,listId)].filter(Boolean):state.lists;return [...new Set(lists.flatMap(l=>l.items))].map(id=>M.getTitle(state,id)).filter(t=>t&&!t.tmdbId);}
let maintenanceResult=null,guidedReview=null;
function showNextGuided(){
 if(!guidedReview)return false;
 const queue=guidedReview;
 while(queue.ids.length){
  const id=queue.ids.shift(),t=M.getTitle(state,id);
  if(!t||t.tmdbId||!reviewIssues.has(id)||!M.list(state,queue.listId)?.items.includes(id))continue;
  queue.current=id;showDetail(t,queue.listId);$('detail-close').focus({preventScroll:true});return true;
 }
 guidedReview=null;return false;
}
function updateMaintenanceReview(){
 const candidates=pendingImports(active), count=candidates.filter(t=>!reviewIssues.has(t.id)).length;
 const run=importRun, owned=run?.listId===active, result=maintenanceResult?.id===active?maintenanceResult.message:'';
 $('review-from-list').disabled=Boolean(run);
 $('maintenance-review-pause').hidden=!owned;$('maintenance-review-pause').disabled=Boolean(owned&&run.paused);
 const doubtful=candidates.filter(t=>reviewIssues.has(t.id)).length;
 const notice=$('maintenance-review-notice');
 $('maintenance-alert-outer').hidden=!doubtful;$('maintenance-alert-inner').hidden=!doubtful;
 notice.hidden=!doubtful;notice.textContent=doubtful===1?'1 ficha necesita que elijas la versión correcta.':doubtful+' fichas necesitan que elijas la versión correcta.';
 const status=$('maintenance-review-status');status.hidden=false;
 status.textContent=owned?run.processed+' de '+run.total+' revisados · '+run.bound+' vinculados.':result||(count?count+' fichas pendientes de completar.':'No quedan fichas pendientes de comprobación en esta lista.');
}
function updateImportReview(){
 updateMaintenanceReview();
 const pending=pendingImports(), count=pending.filter(t=>!reviewIssues.has(t.id)).length, candidates=pending.filter(t=>reviewIssues.has(t.id));
 const run=importRun, n=$('review-imports-status');
 $('review-imports').disabled=Boolean(run)||!count;
 $('review-pause').hidden=!run;$('review-pause').disabled=Boolean(run?.paused);
 n.textContent=run?run.processed+' de '+run.total+' revisados · '+run.bound+' vinculados.'
  :count+' por comprobar · '+candidates.length+' necesitan revisión.';
 $('review-issue-list').replaceChildren(...candidates.map(t=>{
  const li=node('li'), l=state.lists.find(l=>l.items.includes(t.id));
  li.append(btn(t.title+' · '+kind(t.type),()=>showDetail(t,l?.id||null)));
  if(reviewIssues.get(t.id)==='ninguna')li.append(document.createTextNode(' No se encontró una coincidencia segura.'));
  return li;
 }));
 $('review-issues').hidden=!candidates.length;
 $('review-archive').hidden=!state.archived.length;
 $('review-archive-list').replaceChildren(...state.archived.map(({title:t,lists})=>{
  const details=[t.title,kind(t.type)+(t.year?' · '+t.year:''),t.imdb==null?'':'IMDb '+decimal(t.imdb),t.filmAffinity==null?'':'FilmAffinity '+decimal(t.filmAffinity)];
  const eps=Object.values(t.episodes).reduce((n,x)=>n+x.length,0);
  if(eps||t.seasons.length)details.push(t.seasons.length+' temporadas completas, '+eps+' episodios registrados');
  const names=lists.map(l=>M.list(state,l)?.name).filter(Boolean);
  if(names.length)details.push(names.join(', '));
  return node('li',details.filter(Boolean).join(' · '));
 }));
}
function persistImportIssues(){keySet(IMPORT_REVIEW,JSON.stringify([...reviewIssues]));}
function lookupImport(t,again=false){
 if(!again&&reviewCandidates.has(t.id))return Promise.resolve(reviewCandidates.get(t.id));
 if(reviewInFlight.has(t.id))return reviewInFlight.get(t.id);
 const req=api('search/'+t.type,{query:t.title,language:'es-ES',include_adult:false,page:1}).then(data=>{
  const raw=Array.isArray(data.results)?data.results:[];
  const results=raw.map(r=>M.fromTmdb({...r,media_type:t.type})).filter(Boolean);
  const exact=results.filter(a=>M.normalize(a.title)===M.normalize(t.title)&&(!t.year||t.year===a.year));
  const distinct=[...new Map(exact.map(a=>[a.tmdbId,a])).values()];
  const confident=distinct.length===1&&(Number(data.total_pages??1)<=1||Boolean(t.year&&t.poster&&distinct[0].poster===t.poster));
  const found={results:results.slice(0,20),automatic:confident?distinct[0]:null};
  reviewCandidates.set(t.id,found);return found;
 }).finally(()=>reviewInFlight.delete(t.id));
 reviewInFlight.set(t.id,req);return req;
}
function bindImport(t,candidate){
 const live=M.getTitle(state,t.id);
 if(!live||live.tmdbId)return live?.tmdbId===candidate.tmdbId?live:null;
 const next=M.bind(state,t.id,candidate);
 if(next){reviewIssues.delete(t.id);reviewCandidates.delete(t.id);persistImportIssues();save();queueRatings([next]);queueProviders([next]);queueMetadata([next]);}
 return next;
}
function pauseImportReview(){if(importRun){importRun.paused=true;updateImportReview();}}
$('review-pause').addEventListener('click',pauseImportReview);
$('maintenance-review-pause').addEventListener('click',pauseImportReview);
$('review-from-list').addEventListener('click',()=>{
 const doubtful=pendingImports(active).filter(t=>reviewIssues.has(t.id));
 if(!key||!doubtful.length){void runImportReview(active);return;}
 guidedReview={listId:active,ids:doubtful.map(t=>t.id),current:null};
 showNextGuided();
});
$('review-imports').addEventListener('click',()=>void runImportReview());
async function runImportReview(listId=null){
 const message=text=>{if(listId){maintenanceResult={id:listId,message:text};updateMaintenanceReview();}else $('review-imports-status').textContent=text;};
 if(!key){message('Guarda primero tu clave en Ajustes.');return;}
 if(importRun)return;
 const queue=pendingImports(listId).filter(t=>!reviewIssues.has(t.id)).reverse();
 if(!queue.length){message('No quedan fichas pendientes de comprobación en esta lista.');return;}
 const run={total:queue.length,processed:0,bound:0,paused:false,listId};
 importRun=run;updateImportReview();let stop='';
 try{
  for(const t of queue){
   if(run.paused)break;
   if(!M.getTitle(state,t.id)?.tmdbId){
    const result=await lookupImport(t);
    if(run.paused||!M.getTitle(state,t.id))break;
    if(result.automatic){if(bindImport(t,result.automatic))run.bound++;}
    else{reviewIssues.set(t.id,result.results.length?'varias':'ninguna');persistImportIssues();}
   }
   run.processed++;updateImportReview();
   if(run.processed<queue.length)await new Promise(r=>setTimeout(r,500));
  }
 }catch(e){stop=e.message;}
 finally{
  importRun=null;refresh();updateImportReview();
  if(stop)message('Revisión interrumpida: '+stop+' Lo ya revisado se conserva.');
  else if(run.paused)message('Revisión pausada. Lo ya revisado se conserva.');
  else if(listId)message(run.processed+' revisados · '+run.bound+' vinculados.');
 }
}
function catalogQuery(q){
 if(/^tt[0-9]{5,15}$/i.test(q))return {imdb:q.toLowerCase()};
 let u;try{u=new URL(q);}catch{return null;}
 if(u.protocol!=='https:'||u.port||u.username||u.password||!['themoviedb.org','www.themoviedb.org'].includes(u.hostname))return null;
 const match=u.pathname.match(/^\/(movie|tv)\/([1-9]\d{0,14})(?:-[^/]+)?\/?$/);
 return match?{type:match[1],id:match[2]}:null;
}
async function correctionResults(query,type){
 const exact=catalogQuery(query);
 if(!exact){
  if(/^https?:\/\//i.test(query))throw Error('Pega un enlace de una película o serie de TMDB, o escribe su título.');
  return await findTitles(query,type);
 }
 if(exact.imdb){
  const found=await api('find/'+exact.imdb,{external_source:'imdb_id',language:'es-ES'});
  const data=type==='movie'?found.movie_results:found.tv_results;
  return (Array.isArray(data)?data:[]).map(d=>M.fromTmdb({...d,media_type:type})).filter(Boolean);
 }
 if(exact.type!==type)throw Error('El enlace es de otro tipo de título. Comprueba si es película o serie.');
 const data=await api(type+'/'+exact.id,{language:'es-ES'});
 const candidate=M.fromTmdb({...data,media_type:type});
 if(!candidate||candidate.tmdbId!==exact.id)throw Error('TMDB no devolvió la ficha exacta del enlace.');
 return [candidate];
}
async function resolveImported(t,source,ext,seq,{correct=false,query=t.title}={}){
 const area=node('div','','match-area');
 const intro=correct?'Elige la versión correcta. Si eliges varias, se guardarán por separado.':'Si dudas entre varias versiones, puedes marcar más de una.';
 ext.replaceChildren(node('h3',correct?'Corregir vínculo':'Dónde verla en España'),area);
 const status=node('p','Consultando coincidencias en TMDB…','muted');
 const form=node('form','','row match-search'), input=node('input'), label=node('label','Título, enlace de TMDB o ID de IMDb');
 input.type='search';input.value=query;input.required=true;input.maxLength=220;label.append(input);
 const search=node('button','Buscar coincidencias','secondary');search.type='submit';form.append(label,search);
 form.addEventListener('submit',e=>{e.preventDefault();const q=input.value.trim();if(q)void resolveImported(t,source,ext,seq,{correct,query:q});});
 const row=node('div','','row match-actions'), left=node('div','','row tight'), right=node('div','','row tight');
 left.append(btn('Cancelar',()=>correct?showDetail(t,source):dialog.close()));
 row.append(left,right);
 area.append(node('p',intro,'muted'),form,row,status);
 const live=()=>seq===detailVersion&&area.isConnected;
 const saveSelection=(candidates)=>{
  if(!live()||!candidates.length)return;
  if(t.tmdbId&&candidates.length===1&&candidates[0].tmdbId===t.tmdbId){status.textContent='Ese es el vínculo actual. Elige otra versión para corregirlo.';return;}
  const editions=M.replaceVariants(state,t.id,candidates);if(!editions.length){status.textContent='No se pudo actualizar este vínculo.';return;}
  reviewIssues.delete(t.id);reviewCandidates.delete(t.id);persistImportIssues();updateImportReview();
  change(editions.length>1?'Versiones guardadas por separado.':'Vínculo guardado.');
  afterAdding(editions);
  if(guidedReview?.current===t.id&&showNextGuided())return;
  showDetail(editions[0],source);
 };
 try{
  const result=!correct&&query===t.title?await lookupImport(t):{results:await correctionResults(query,t.type),automatic:null};
  if(!live())return;
  if(result.automatic){saveSelection([result.automatic]);return;}
  const results=result.results;
  status.textContent=results.length?'Comprueba el año, la dirección y la duración.':'No encontré coincidencias. Puedes buscar por el título original.';
  if(!results.length)return;
  const selected=new Map(), cards=node('div','','match-list');
  const done=btn('LISTO, OK',()=>saveSelection([...selected.values()]),'primary');done.disabled=true;right.append(done);
  const count=node('span','0 seleccionadas','muted');count.setAttribute('role','status');left.append(count);
  const update=()=>{done.disabled=selected.size===0;count.textContent=selected.size+' seleccionadas';};
  const hydration=[];
  for(const candidate of results){
   const b=btn('Seleccionar',()=>{
    if(selected.has(candidate.id))selected.delete(candidate.id);else selected.set(candidate.id,candidate);
    const chosen=selected.has(candidate.id);b.setAttribute('aria-pressed',String(chosen));b.textContent=chosen?'✓ Seleccionada':'Seleccionar';update();
   });
   b.setAttribute('aria-pressed','false');
   b.setAttribute('aria-label','Seleccionar '+candidate.title+(candidate.year?' · '+candidate.year:''));
   const item=card(candidate,[b],false), line=node('p','Consultando dirección y duración…','meta');item.querySelector('.card-identity').remove();item.querySelector('.card-main div').append(line);
   if(candidate.tmdbId===t.tmdbId)line.prepend(node('strong','Vínculo actual · '));
   hydration.push([candidate,line]);
   cards.append(item);
  }
  area.append(cards);
  for(let i=0;i<hydration.length&&live();i+=3){
   await Promise.all(hydration.slice(i,i+3).map(async([candidate,line])=>{
    try{await requestMetadata(candidate,{credits:true});}catch{}
    if(!live())return;
    const label=identityLine(candidate)||'Créditos no disponibles';
    line.textContent=(candidate.tmdbId===t.tmdbId?'Vínculo actual · ':'')+label+' · '+(runtimeText(candidate)||'Duración no disponible');
   }));
  }
 }catch(e){if(live())status.textContent=e.message;}
}

function splitProviderName(name){
 const amazon=name.match(/^(.+?)\s+Amazon Channel$/i);
 if(amazon)return [amazon[1],'Canal de Prime Video'];
 const apple=name.match(/^(.+?)\s+Apple TV channel$/i);
 if(apple)return [apple[1],'Canal de Apple TV'];
 const movistar=name.match(/^(Movistar Plus\+)\s+(.+)$/i);
 if(movistar)return [movistar[1],movistar[2]];
 const sky=name.match(/^Sky\s*Showtime\s+(.+)$/i);
 if(sky)return ['SkyShowtime',sky[1]];
 if(/^Sky\s*Showtime$/i.test(name))return ['SkyShowtime',''];
 return [name,''];
}
function providerLabel(full){const [name,plan]=splitProviderName(full);return plan?name+' · '+plan:name;}
function appendProviderGroup(ext,caption,rows,tone){
 const unique=new Map();
 for(const r of Array.isArray(rows)?rows:[]){
  const name=typeof r?.provider_name==='string'?r.provider_name.trim():'';
  const normalized=name&&M.normalize(providerLabel(name)).replace(/\s+/g,' ');
  if(normalized&&!unique.has(normalized))unique.set(normalized,[name,r]);
 }
 if(!unique.size)return false;
 const block=node('section','','offer-group '+tone), list=node('ul','','offer-list');
 block.append(node('h4',caption,'offer-label'),list);
 for(const [full,provider] of unique.values()){
  const [name,variant]=splitProviderName(full), entry=node('li','','offer-card'), words=node('span','','offer-copy');
  if(/^\/[\w.-]+\.(?:jpg|jpeg|png|webp)$/i.test(provider.logo_path??'')){
   const img=node('img','','offer-logo');img.alt='';img.src='https://image.tmdb.org/t/p/w45'+provider.logo_path;
   img.referrerPolicy='no-referrer';img.loading='lazy';img.addEventListener('error',()=>img.remove(),{once:true});entry.append(img);
  }
  words.append(node('strong',name));
  if(variant)words.append(node('small',variant));
  entry.append(words);list.append(entry);
 }
 ext.append(block);return true;
}
function renderExtra(t,source,ext,p){
 ext.replaceChildren(node('h3','Dónde verla en España'));
 if(p===undefined)ext.append(node('p','Disponibilidad no consultada.','muted'));
 else {
  const groups=[['Suscripción','flatrate','included'],['Gratis','free','included'],['Con anuncios','ads','other'],['Alquiler','rent','extra'],['Compra','buy','extra']];
  let hasOffers=false;
  for(const [caption,k,tone] of groups)if(appendProviderGroup(ext,caption,p?.[k],tone))hasOffers=true;
  if(!hasOffers)ext.append(node('p','TMDB no indica plataformas en España para este título.','muted'));
  const foot=node('div','','availability-footnote');
  if(typeof p?.link==='string'){try{const u=new URL(p.link);if(u.origin==='https://www.themoviedb.org'){const a=node('a','Ver disponibilidad en TMDB');a.href=u.href;a.target='_blank';a.rel='noopener noreferrer';foot.append(a);}}catch{}}
  foot.append(node('p','Datos de JustWatch a través de TMDB; la disponibilidad puede cambiar.'));ext.append(foot);
  if(source){rememberProvider(t,p);save();requestListRender();}
 }
}
function renderSeasons(t,source,ext,rows,seq){
 if(t.type!=='tv'||!rows.length)return;
 ext.append(node('h3','Temporadas'));
 if(!source){ext.append(node('p','Guarda la serie en una lista para registrar los capítulos vistos.','muted'));return;}
 const title=M.getTitle(state,t.id);if(!title)return;
 for(const info of rows){
  const n=info.season_number, name=n===0?'Especiales':'Temporada '+n;
  const season=node('details','','episode-section'), sum=node('summary'), row=node('label','','inline');
  const box=node('input'), list=node('div'), status=node('p','','episode-status muted');box.type='checkbox';
  row.append(box,document.createTextNode('Marcar '+(n===0?'especiales':name.toLowerCase())+' completa'));
  season.append(sum,row,status,list);ext.append(season);
  let entries=null,loading=false;
  const knownCount=Number.isSafeInteger(info.episode_count)&&info.episode_count>0?info.episode_count:0;
  let episodeBoxes=[];
  const selected=()=>new Set(title.episodes[n]||[]);
  const complete=()=>title.seasons.includes(n);
  function paint(){
   const done=selected(), total=knownCount||entries?.length||0;
   sum.textContent=name+(complete()?' · Completa':total?' · '+done.size+' de '+total+' vistos':done.size?' · '+done.size+' vistos':'');
   box.checked=complete();box.indeterminate=!complete()&&done.size>0;
   for(const [id,b] of episodeBoxes)b.checked=complete()||done.has(id);
  }
  function toggleSeason(flag){
   title.seasons=flag?[...new Set([...title.seasons,n])].sort((a,b)=>a-b):title.seasons.filter(k=>k!==n);
   if(!flag)delete title.episodes[n];
   save();paint();
  }
  box.addEventListener('change',()=>toggleSeason(box.checked));
  async function load(){
   if(entries||loading||!season.open)return;
   loading=true;status.textContent='Cargando capítulos…';
   const id=title.type+'/'+title.tmdbId+'/season/'+n;
   try{
   const data=await fetchSeason(title,n);if(seq!==detailVersion)return;
    const records=Array.isArray(data.episodes)?data.episodes:[];
    entries=[...new Map(records.filter(e=>Number.isSafeInteger(e?.episode_number)&&e.episode_number>0&&e.episode_number<=10000).map(e=>[e.episode_number,e])).values()].sort((a,b)=>a.episode_number-b.episode_number);
    if(!entries.length){episodeRequests.delete(id);entries=null;status.textContent='TMDB no indica capítulos para esta temporada.';return;}
    status.textContent='';
    for(const ep of entries){
     const idx=ep.episode_number, label=node('label','','inline'), control=node('input');control.type='checkbox';
     label.append(control,document.createTextNode('Capítulo '+idx+(ep.name?' · '+ep.name:'')));list.append(label);episodeBoxes.push([idx,control]);
     control.addEventListener('change',()=>{
      const wasComplete=complete(), done=wasComplete?new Set([...(title.episodes[n]||[]),...entries.map(x=>x.episode_number)]):selected();
      if(control.checked)done.add(idx);else done.delete(idx);
      if(done.size)title.episodes[n]=[...done].sort((a,b)=>a-b);else delete title.episodes[n];
      const all=entries.length>0&&(!knownCount||entries.length>=knownCount)&&entries.every(x=>done.has(x.episode_number));
      title.seasons=all?[...new Set([...title.seasons,n])].sort((a,b)=>a-b):title.seasons.filter(k=>k!==n);
      save();paint();
     });
    }
    paint();
   }catch(e){if(seq===detailVersion){status.textContent=e.message+' ';status.append(btn('Reintentar',load));}}
   finally{loading=false;}
  }
  season.addEventListener('toggle',load);paint();
 }
}
keyMessage();refresh();route();void loadPersonalRatings();
setInterval(refreshSaved,15*60*1000);document.addEventListener('visibilitychange',refreshSaved);
if('serviceWorker' in navigator&&window.isSecureContext)navigator.serviceWorker.register('./sw.js?v=12-borrado').catch(()=>{});

let installEvent=null;
window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();installEvent=event;$('install').hidden=false;});
$('install').addEventListener('click',async()=>{if(!installEvent)return;const event=installEvent;installEvent=null;$('install').hidden=true;try{await event.prompt();}catch{notify('Usa el menú del navegador para instalar la app.');}});
window.addEventListener('appinstalled',()=>{$('install').hidden=true;installEvent=null;});
