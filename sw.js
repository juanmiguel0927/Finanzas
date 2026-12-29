const CACHE_NAME = 'finanzas-cache-v18';
const ASSETS = [
    './',
    './index.html',
    './privacy.html',
    './manifest.json',
    './ICO.gif',
    './icons/icon-180.png',
    './icons/icon-192.png',
    './icons/icon-512.png',
    './icons/icon-maskable-192.png',
    './icons/icon-maskable-512.png',
    './css/styles.css',
    './vendor/tailwindcss.js',
    './vendor/jspdf.umd.min.js',
    './vendor/jspdf.plugin.autotable.min.js',
    './vendor/pdf.min.js',
    './vendor/pdf.worker.min.js',
    './js/constants.js',
    './js/utils.js',
    './js/storage.js',
    './js/drive.js',
    './js/ui.js',
    './js/pdf.js',
    './js/wealth.js',
    './js/extras.js',
    './js/importer.js',
    './js/app.js'
];

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS))
    );
    self.skipWaiting();
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((keys) =>
            Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
        )
    );
    self.clients.claim();
});

self.addEventListener('fetch', (event) => {
    if (event.request.method !== 'GET') return;

    event.respondWith(
        caches.match(event.request).then((cached) => {
            if (cached) return cached;
            return fetch(event.request)
                .then((response) => {
                    if (!response || response.status !== 200 || response.type !== 'basic') {
                        return response;
                    }
                    const cloned = response.clone();
                    caches.open(CACHE_NAME).then((cache) => cache.put(event.request, cloned));
                    return response;
                })
                .catch(() => caches.match('./index.html'));
        })
    );
});
