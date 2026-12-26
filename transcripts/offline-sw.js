'use strict';
const shell = 'dzc-transcripts-shell-v1';
const assets = ['./', './offline.js', './offline-query.js'].map(path => new URL(path, self.location).href);
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(shell);
    await cache.addAll(assets.map(url => new Request(url, {cache:'reload'})));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  url.search = '';
  url.hash = '';
  if (url.href === assets[0] + 'index.html') url.pathname = url.pathname.slice(0,-10);
  if (!assets.includes(url.href)) return;
  // Never intercept API calls, sign-in, private data, or other site routes.
  event.respondWith((async () => {
    const cache = await caches.open(shell);
    const saved = await cache.match(url.href);
    if (!saved) return fetch(event.request);
    try {
      const fresh = await fetch(event.request, {cache:'no-store', signal:AbortSignal.timeout(2200)});
      if (fresh.ok && !fresh.redirected) {
        await cache.put(url.href, fresh.clone());
        return fresh;
      }
    } catch (_) {}
    return saved;
  })());
});
