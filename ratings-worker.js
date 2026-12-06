'use strict';
// The user's licensed personal-use file stays within this browser. Stream only requested ids.
let current=null;
async function stream(file){
 const raw=file.stream();
 if(new Uint8Array(await file.slice(0,2).arrayBuffer()).join(',')==='31,139'){
  if(!('DecompressionStream' in self))throw Error('Tu navegador no puede abrir el archivo comprimido. Extrae el .tsv y selecciónalo.');
  return raw.pipeThrough(new DecompressionStream('gzip'));
 }
 return raw;
}
async function scan(file,ids=null){
 const read=(await stream(file)).getReader(), decoder=new TextDecoder();
 const found={};let carry='',first=true;
 function visit(line){
  if(first){first=false;if(line.replace(/^\uFEFF/,'').trim()!=='tconst\taverageRating\tnumVotes')throw Error('Elige el archivo oficial title.ratings.tsv.gz o su TSV descomprimido.');return !ids;}
  const i=line.indexOf('\t');if(i<1)return false;
  const id=line.slice(0,i);if(!ids.has(id))return false;
  const val=Number(line.slice(i+1,line.indexOf('\t',i+1)));if(val>0&&val<=10)found[id]=val;
  ids.delete(id);return ids.size===0;
 }
 try{
  for(;;){
   const {value,done}=await read.read();carry+=decoder.decode(value,{stream:!done});
   let start=0,end;
   while((end=carry.indexOf('\n',start))>=0){if(visit(carry.slice(start,end)))return found;start=end+1;}
   carry=carry.slice(start);
   if(carry.length>8192)throw Error('El archivo no tiene el formato esperado.');
   if(done){if(carry)visit(carry);if(first)throw Error('El archivo de IMDb está vacío.');return found;}
  }
 }finally{await read.cancel().catch(()=>{});}
}
function openDB(){
 return new Promise((ok,fail)=>{const q=indexedDB.open('qqv-personal-imdb',1);q.onupgradeneeded=()=>q.result.createObjectStore('files');q.onsuccess=()=>ok(q.result);q.onerror=()=>fail(q.error);});
}
async function op(mode,method,arg){
 const db=await openDB();try{return await new Promise((ok,fail)=>{
   const tx=db.transaction('files',mode), s=tx.objectStore('files'), r=method==='put'?s.put(arg,'ratings'):s[method]('ratings');
   tx.oncomplete=()=>ok(r.result);tx.onabort=()=>fail(tx.error);tx.onerror=()=>fail(tx.error);
 });}finally{db.close();}
}
let jobs=Promise.resolve();
self.onmessage=({data})=>{jobs=jobs.then(async()=>{
 const {rid,type,file,ids}=data;let value=null,persistent=true;
 try{
  if(type==='install'){
   if(!file?.size)throw Error('No has seleccionado ningún archivo.');
   await scan(file);try{await op('readwrite','put',file);}catch{persistent=false;}current=file;value=file.name;
  }else if(type==='load'){
   try{current=await op('readonly','get');}catch{persistent=false;}value=current?.name??null;
  }else if(type==='forget'){
   await op('readwrite','delete');current=null;
  }else if(type==='lookup'&&current&&Array.isArray(ids)&&ids.length){
   value=await scan(current,new Set(ids.filter(id=>/^tt\d{5,15}$/.test(id))));
  }
  self.postMessage({rid,value,persistent});
 }catch(e){self.postMessage({rid,error:e.message||'No se pudo usar el archivo de IMDb.'});}
});};
