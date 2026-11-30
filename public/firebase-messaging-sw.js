/* eslint-disable no-undef */
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

importScripts('https://www.gstatic.com/firebasejs/11.4.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/11.4.0/firebase-messaging-compat.js');
importScripts('/firebase-config.js');

if (self.FIREBASE_CONFIG && self.FIREBASE_CONFIG.apiKey && self.FIREBASE_CONFIG.apiKey !== 'INCOLLA_API_KEY') {
  firebase.initializeApp(self.FIREBASE_CONFIG);
  const messaging = firebase.messaging();

  // Gestisce eventuali messaggi data-only quando l'app è chiusa (se payload.notification è presente, FCM la mostra già in automatico)
  messaging.onBackgroundMessage((payload) => {
    if (payload.notification) return;
    const title = payload.data?.title || 'Soccorso degli Alpini — Aggiornamento Turno';
    const options = {
      body: payload.data?.body || 'Hai un aggiornamento turno che richiede presa visione.',
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      tag: payload.data?.notifId || 'turni-sda-alert',
      requireInteraction: true,
      vibrate: [200, 100, 200],
      data: {
        url: payload.data?.url || '/',
        notifId: payload.data?.notifId || ''
      }
    };

    return self.registration.showNotification(title, options);
  });
}

// Quando il volontario tocca la notifica sullo schermo bloccato, apre direttamente l'app
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = event.notification.data?.url || '/';

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url.includes(self.location.origin) && 'focus' in client) {
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
    })
  );
});
