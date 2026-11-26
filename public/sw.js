const CACHE_NAME = 'afemec-cache-v6';
const ASSETS_TO_CACHE = [
  '/',
  '/manifest.json',
  '/logo.jpg',
  '/icon-192.png',
  '/icon-512.png',
  '/footer.png'
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS_TO_CACHE))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  // Ignorar peticiones que no sean GET. También ignoramos la API, EXCEPTO la ruta de búsqueda de empleados para que funcione offline.
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  // NUNCA interceptar ni cachear rutas administrativas (/admin/*)
  if (url.pathname.startsWith('/admin')) return;
  // Ignorar APIs excepto la búsqueda offline de empleados
  if (url.pathname.startsWith('/api/') && !url.pathname.startsWith('/api/employees/')) return;

  // Navegaciones HTML y raíz '/': Network-First con timeout de 1.5s para no bloquear el inicio si la red móvil está lenta
  if (event.request.mode === 'navigate' || url.pathname === '/') {
    event.respondWith(
      caches.match(event.request).then((cachedMatch) => {
        const networkFetch = fetch(event.request)
          .then((networkResponse) => {
            if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
              const responseToCache = networkResponse.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(event.request, responseToCache));
            }
            return networkResponse;
          })
          .catch(() => cachedMatch || caches.match('/'));

        if (!cachedMatch) return networkFetch;

        return new Promise((resolve) => {
          const timer = setTimeout(() => resolve(cachedMatch), 1500);
          networkFetch
            .then((res) => {
              clearTimeout(timer);
              resolve(res);
            })
            .catch(() => {
              clearTimeout(timer);
              resolve(cachedMatch);
            });
        });
      })
    );
    return;
  }

  // Estrategia: Stale-While-Revalidate (Sirve del caché rápido y actualiza en fondo)
  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      const fetchPromise = fetch(event.request).then((networkResponse) => {
        // Guardar dinámicamente en el caché (Archivos JS, CSS y Modelos de MediaPipe)
        if (networkResponse && networkResponse.status === 200 && (networkResponse.type === 'basic' || networkResponse.type === 'cors')) {
          const responseToCache = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, responseToCache);
          });
        }
        return networkResponse;
      }).catch(() => {
        // Fallback si no hay internet y no está en caché (se retorna el caché previo, si existe)
      });
      
      return cachedResponse || fetchPromise;
    })
  );
});

// Helper para abrir la BD cruda en el Service Worker
function openDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('afemec-offline-db', 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

// Función para sincronizar marcaciones
async function syncPunches() {
  try {
    const db = await openDB();
    const transaction = db.transaction('punches', 'readwrite');
    const store = transaction.objectStore('punches');
    const index = store.index('by-sync');
    
    return new Promise((resolve, reject) => {
      const getRequest = index.getAll(IDBKeyRange.only(false));
      
      getRequest.onsuccess = async () => {
        const punches = getRequest.result;
        
        if (!punches || punches.length === 0) {
          return resolve();
        }

        for (const punch of punches) {
          try {
            const response = await fetch('/api/attendance', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ ...punch, offline_sync: true })
            });

            if (response.ok) {
              const delTransaction = db.transaction('punches', 'readwrite');
              delTransaction.objectStore('punches').delete(punch.id);
            }
          } catch (err) {
            console.error('SW: Error enviando punch offline:', err);
          }
        }
        resolve();
      };
      
      getRequest.onerror = () => reject(getRequest.error);
    });
  } catch (error) {
    console.error('SW: Fallo al abrir DB', error);
  }
}

self.addEventListener('sync', (event) => {
  if (event.tag === 'sync-punches') {
    console.log('SW: Ejecutando Background Sync para marcaciones');
    event.waitUntil(syncPunches());
  }
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'FORCE_SYNC') {
    console.log('SW: Sincronización forzada desde la UI');
    event.waitUntil(syncPunches());
  }
});
