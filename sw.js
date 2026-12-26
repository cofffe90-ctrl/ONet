const CACHE_NAME = 'onet-shell-v170';
const APP_SHELL = ['/', '/index.html', '/style.css', '/app.js', '/auth.js', '/manifest.json', '/network.js', '/icons/apple-touch-icon.png', '/DJ%20HAI%20CENA%20%E2%80%94%20Not%20the%20One%20(Complete%20Version)%20(www.lightaudio.ru).m4a'];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;

  const requestUrl = new URL(event.request.url);
  // API proxy traffic must never be cached by the app-shell service worker.\n  if (requestUrl.origin === self.location.origin && requestUrl.pathname.startsWith('/supabase/')) return;\n\n  const isAppAsset = requestUrl.origin === self.location.origin;
  // Supabase's browser SDK is loaded from jsDelivr. Keep its successful response
  // locally so the already-authenticated PWA can boot without a connection.
  const isSupabaseSdk = requestUrl.origin === 'https://cdn.jsdelivr.net' &&
    requestUrl.pathname.startsWith('/npm/@supabase/supabase-js@');

  if (!isAppAsset && !isSupabaseSdk) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(event.request);
    if (cached && (!isAppAsset || !self.navigator?.onLine)) return cached;

    try {
      const response = await fetch(event.request);
      if (response && (response.ok || response.type === 'opaque')) {
        await cache.put(event.request, response.clone());
      }
      return response;
    } catch (error) {
      if (cached) return cached;
      throw error;
    }
  })());
});

self.addEventListener('push', event => {
  let data = {
    title: 'ONet',
    body: 'У вас новое сообщение',
    url: '/'
  };

  try {
    if (event.data) {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object') data = { ...data, ...parsed };
    }
  } catch (_) {
    try {
      if (event.data) data.body = event.data.text() || data.body;
    } catch (_) {}
  }

  const options = {
    body: String(data.body || 'У вас новое сообщение'),
    tag: String(data.tag || `onet-${Date.now()}`),
    renotify: true,
    data: { url: data.url || '/' }
  };

  if (data.icon) options.icon = data.icon;
  if (data.badge) options.badge = data.badge;

  event.waitUntil(
    self.registration.showNotification(String(data.title || 'ONet'), options)
  );
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const targetUrl = new URL(event.notification.data?.url || '/', self.location.origin).href;

  event.waitUntil((async () => {
    const windowClients = await self.clients.matchAll({
      type: 'window',
      includeUncontrolled: true
    });

    for (const client of windowClients) {
      if (client.url.startsWith(self.location.origin) && 'focus' in client) {
        if ('navigate' in client) await client.navigate(targetUrl);
        return client.focus();
      }
    }

    return self.clients.openWindow(targetUrl);
  })());
});