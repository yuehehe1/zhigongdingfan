const CACHE_NAME = 'zhigong-dingfanben-v219';
const OPTIONAL_ASSETS = [
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './apple-touch-icon.png'
];

async function cacheCoreHtml(cache) {
  try {
    const res = await fetch(new Request('./index.html', { cache: 'reload' }));
    if (res && res.ok) {
      await cache.put('./index.html', res.clone());
      await cache.put('./', res.clone());
      return true;
    }
  } catch (e) {}
  try {
    const res2 = await fetch(new Request('./', { cache: 'reload' }));
    if (res2 && res2.ok) {
      await cache.put('./', res2.clone());
      await cache.put('./index.html', res2.clone());
      return true;
    }
  } catch (e) {}
  return false;
}

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async cache => {
      await cacheCoreHtml(cache);
      // 图标与清单逐个容错缓存：缺少任意图标绝不拖垮主页面离线缓存
      await Promise.all(
        OPTIONAL_ASSETS.map(url =>
          fetch(new Request(url, { cache: 'reload' }))
            .then(res => {
              if (res && res.ok) return cache.put(url, res);
            })
            .catch(() => {})
        )
      );
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function matchCachedHtml() {
  const c1 = await caches.match('./index.html', { ignoreSearch: true });
  if (c1) return c1;
  const c2 = await caches.match('./', { ignoreSearch: true });
  if (c2) return c2;
  return null;
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.includes('/api/')) return;

  // 页面冷启动 / 导航请求：强制本地缓存优先秒开，彻底杜绝弱网或代理唤醒白屏
  if (req.mode === 'navigate' || url.pathname.endsWith('/') || url.pathname.endsWith('/index.html')) {
    event.respondWith(
      matchCachedHtml().then(cached => {
        if (cached) return cached;
        return fetch(req).then(res => {
          if (res && res.status === 200) {
            const cA = res.clone();
            const cB = res.clone();
            caches.open(CACHE_NAME).then(cache => {
              cache.put('./index.html', cA).catch(() => {});
              cache.put('./', cB).catch(() => {});
            }).catch(() => {});
          }
          return res;
        }).catch(() => matchCachedHtml());
      })
    );
    return;
  }

  // 其他本地静态资源：缓存优先，未命中再走网络并补存
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then(cached => {
      if (cached) return cached;
      return fetch(req).then(res => {
        if (res && res.status === 200 && res.type === 'basic') {
          const clone = res.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(req, clone)).catch(() => {});
        }
        return res;
      }).catch(() => cached);
    })
  );
});
