const CACHE='liga-english-math-v1';
const ASSETS=['./','./index.html','./styles.css','./app.js','./course.json','./manifest.webmanifest','./icon-192.png','./icon-512.png'];
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(ASSETS))));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('liga-english-math-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
  const u=new URL(event.request.url);
  if(event.request.method!=='GET'||u.origin!==self.location.origin||!u.href.startsWith(self.registration.scope)) return;
  if(!ASSETS.some(p=>new URL(p,self.registration.scope).pathname===u.pathname)) return;
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE);
    try {
      const response=await fetch(event.request);
      if(response.ok){await cache.put(event.request,response.clone());return response;}
      const old=await cache.match(event.request,{ignoreSearch:true});return old||response;
    } catch(e) {
      const old=await cache.match(event.request,{ignoreSearch:true});
      if(old)return old;
      if(event.request.mode==='navigate'){const page=await cache.match('./index.html');if(page)return page;}
      return new Response('Нет сети и сохранённой копии.',{status:503});
    }
  })());
});
