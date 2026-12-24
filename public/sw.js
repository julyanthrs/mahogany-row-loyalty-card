self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('push', (e) => {
  const m = e.data?.json() ?? { title: 'Your card', body: '' };
  e.waitUntil(self.registration.showNotification(m.title, { body: m.body, icon: '/icons/icon-192.png', badge: '/icons/icon-192.png', data: { url: m.url || '/card' } }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const url = new URL(e.notification.data.url, self.location.origin).href;
    const open = (await self.clients.matchAll({ type: 'window' })).find((c) => new URL(c.url).pathname === '/card');
    if (open) { await open.focus(); return open.navigate(url); }
    return self.clients.openWindow(url);
  })());
});
