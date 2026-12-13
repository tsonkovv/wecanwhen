// Local sample only. Never cache authenticated HTML, API, payment or media responses.
const CACHE='wecanwhen-local-shell-v4';
const ROOT=new URL(self.registration.scope);
const SHELL=['./','index.html','app.mjs','domain.mjs','pwa.mjs','style.css','manifest.webmanifest','icons/icon-192.png','icons/icon-512.png','icons/maskable-512.png','icons/apple-touch-icon.png'].map(p=>new URL(p,ROOT).href);
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(SHELL))));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>(k.startsWith('folkspan-local-shell-')||k.startsWith('wecanwhen-local-shell-'))&&k!==CACHE).map(k=>caches.delete(k))))));
self.addEventListener('fetch',event=>{
 const req=event.request;
 if(req.method!=='GET'||!SHELL.includes(req.url))return;
 event.respondWith(caches.open(CACHE).then(async cache=>{
  const cached=await cache.match(req);
  return cached||fetch(req);
 }));
});
