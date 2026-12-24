const C='cadernos-v12',A='cadernos-art-1';
const SHELL=["./", "index.html", "manifest.webmanifest", "icone-180.png", "icone-192.png", "icone-512.png", "css/app.css", "css/fonts.css", "js/app.js", "js/book.js", "js/edit.js", "js/ink.js", "js/pages.js", "js/pwa.js", "js/ribbon.js", "js/spin.js", "js/store.js", "js/tabs.js", "js/turn.js", "js/zoom.js", "js/side.js", "js/util.js", "vendor/three.module.min.js", "fonts/caveat-latin-400-normal.woff2", "fonts/caveat-latin-700-normal.woff2", "fonts/eb-garamond-latin-400-italic.woff2", "fonts/eb-garamond-latin-400-normal.woff2", "fonts/eb-garamond-latin-700-italic.woff2", "fonts/eb-garamond-latin-700-normal.woff2", "fonts/inter-latin-400-normal.woff2", "fonts/inter-latin-700-normal.woff2", "fonts/kalam-latin-400-normal.woff2", "fonts/kalam-latin-700-normal.woff2", "fonts/mansalva-latin-400-normal.woff2", "fonts/patrick-hand-latin-400-normal.woff2", "fonts/shadows-into-light-latin-400-normal.woff2", "fonts/special-elite-latin-400-normal.woff2"];
const ART=["art/out/meta.json", "art/out/black-lift-00.webp", "art/out/navy-lift-00.webp", "art/out/red-lift-00.webp", "art/out/green-lift-00.webp", "art/out/tan-lift-00.webp"];
/* o código inteiro entra de uma vez por versão: nunca mistura arquivo novo com antigo */
self.addEventListener('install',e=>{e.waitUntil(Promise.all([caches.open(C).then(c=>c.addAll(SHELL.map(u=>new Request(u,{cache:'reload'})))),caches.open(A).then(c=>c.addAll(ART))]).then(()=>self.skipWaiting()))});
/* apaga só caches do próprio Cadernos: o domínio é compartilhado com os outros apps */
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('cadernos-')&&x!==C&&x!==A).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url),root=new URL(self.registration.scope).pathname;
  if(e.request.method!=='GET'||u.origin!==location.origin||!u.pathname.startsWith(root))return;
  const art=u.pathname.startsWith(root+'art/');
  e.respondWith(caches.open(art?A:C).then(c=>c.match(e.request,{ignoreSearch:true}).then(hit=>hit||fetch(e.request).then(r=>{if(art&&r.status===200){const cp=r.clone();e.waitUntil(c.put(e.request,cp))}return r}))));
});
