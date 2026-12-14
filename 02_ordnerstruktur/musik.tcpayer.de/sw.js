/* ============================================================================
   Service Worker der Mobil-Ansicht (PWA, Schritt 39)
   ============================================================================
   Zweck: Installierbarkeit + eine Ersatzseite, wenn kein Netz da ist.
   BEWUSST KEIN Zwischenspeichern der Anzeige: Songs, Playlists und Skripte
   kommen immer frisch vom Server (Live-Inhalt — ein veralteter Song wäre
   schlimmer als gar keiner). Anfragen an screen.tcpayer.de (Skripte, CSS,
   Proxys) werden gar nicht angefasst.

   Gecacht werden nur die Offline-Seite und ihr Icon. Bei Änderungen an
   offline.html die VERSION hochzählen, damit der neue Stand geholt wird.
   ========================================================================== */

var VERSION = 'tm-pwa-2';
var OFFLINE = ['offline.html', 'app-icons/icon-192.png'];

self.addEventListener('install', function (e) {
    e.waitUntil(
        caches.open(VERSION)
            .then(function (c) { return c.addAll(OFFLINE); })
            .then(function () { return self.skipWaiting(); })
    );
});

self.addEventListener('activate', function (e) {
    e.waitUntil(
        caches.keys().then(function (namen) {
            return Promise.all(namen.map(function (n) {
                return n === VERSION ? null : caches.delete(n);
            }));
        }).then(function () { return self.clients.claim(); })
    );
});

self.addEventListener('fetch', function (e) {
    var req = e.request;
    if (req.mode === 'navigate') {
        // Seite immer vom Netz; nur wenn das scheitert, die Ersatzseite
        e.respondWith(
            fetch(req).catch(function () {
                return caches.match('offline.html');
            })
        );
        return;
    }
    // Icon der Offline-Seite aus dem Cache, alles andere unberührt durchlassen
    if (new URL(req.url).origin === self.location.origin) {
        e.respondWith(
            caches.match(req).then(function (treffer) {
                return treffer || fetch(req);
            })
        );
    }
});
