/* 仅用于 http(s) 部署后的断网重开：联网时取最新，断网时用缓存。双击打开不经过这里。 */
var NAME = 'yeshi-v2';
var FILES = ['./', 'index.html', 'icon.svg', 'css/style.css', 'js/engine.js', 'js/bot.js', 'js/art.js', 'js/sound.js', 'js/app.js'];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(NAME).then(function (c) { return c.addAll(FILES); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) { 
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k.indexOf('yeshi-') === 0 && k !== NAME; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
 });
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(function (r) {
    if (r.ok) { var copy = r.clone(); e.waitUntil(caches.open(NAME).then(function (c) { return c.put(e.request, copy); })); }
    return r;
  }).catch(function () {
    return caches.match(e.request, { ignoreSearch: true }).then(function (r) { return r || Response.error(); });
  }));
});
