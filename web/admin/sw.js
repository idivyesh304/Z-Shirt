// Team app service worker: lets the app install on phones and shows alerts even when it is closed.
// It never caches: money data must never be served stale.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = { title: 'SINDIICAT', body: e.data && e.data.text() }; }
  // approvals, orders, payments and reminders: long buzz, re-alerts, stays until tapped
  const strong = !!d.strong;
  e.waitUntil(self.registration.showNotification(d.title || 'SINDIICAT', {
    body: d.body || '', tag: d.tag, icon: 'icon.png', badge: 'icon.png',
    vibrate: strong ? [400, 150, 400, 150, 800] : [80, 40, 80],
    requireInteraction: strong, renotify: strong && !!d.tag, silent: false,
    data: { url: self.registration.scope },
  }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || './';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) if (c.url.startsWith(url) && 'focus' in c) return c.focus();
    return self.clients.openWindow(url);
  }));
});
