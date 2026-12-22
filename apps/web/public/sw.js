// Service worker mínimo: solo necesario para que el navegador considere la
// PWA instalable. Sin caché de negocio todavía — eso llega con las
// pantallas reales (tickets 21/29), que sabrán qué vale la pena guardar
// para seguir funcionando con poca conexión.
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});
