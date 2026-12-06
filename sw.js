'use strict';
const cacheName='series-peliculas-app-v12-borrado';
const shell=['./','./index.html','./style.css?v=12-borrado','./model.js?v=12-borrado','./app.js?v=12-borrado','./ratings-worker.js?v=12-borrado','./manifest.webmanifest','./tmdb-logo.svg','./icon.svg','./icon-192.png','./icon-512.png','./icon-maskable.png'];
self.addEventListener('install',event=>event.waitUntil(caches.open(cacheName).then(cache=>cache.addAll(shell)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('series-peliculas-app-')&&k!==cacheName).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
 const req=event.request,u=new URL(req.url);
 if(req.method!=='GET'||u.origin!==self.location.origin||!u.href.startsWith(self.registration.scope))return;
 if(req.mode==='navigate'){event.respondWith(fetch(req).catch(()=>caches.open(cacheName).then(c=>c.match(new URL('./index.html',self.registration.scope).href))));return;}
 const allowed=shell.some(path=>new URL(path,self.registration.scope).href===u.href);
 if(allowed)event.respondWith(caches.open(cacheName).then(c=>c.match(req)).then(saved=>saved||fetch(req)));
});
