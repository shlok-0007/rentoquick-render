self.addEventListener('push', event => {
    const { title, body, data } = event.data?.json() || {};
    if (title) event.waitUntil(self.registration.showNotification(title, { body, data, icon: '/favicon.png' }));
});

self.addEventListener('notificationclick', event => {
    event.notification.close();
    const url = new URL(event.notification.data?.url || '/', self.location.origin);
    if (url.origin === self.location.origin) event.waitUntil(self.clients.openWindow(url.href));
});
