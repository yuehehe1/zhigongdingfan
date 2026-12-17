const CACHE_NAME = 'zhigong-dingfanben-v191';
const ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './apple-touch-icon.png'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache =>
      Promise.all(ASSETS.map(url => {
        const isHtml = url === './' || url.endsWith('.html');
        const req = isHtml ? new Request(url, { cache: 'no-cache' }) : url;
        return fetch(req).then(res => {
          if (res && res.ok) return cache.put(url, res);
        });
      }))
    )
  );
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.includes('/api/')) return;

  const isHtmlNav = req.mode === 'navigate' || url.pathname.endsWith('/') || url.pathname.endsWith('/index.html');
  const fetchReq = isHtmlNav ? new Request(req.url, { cache: 'no-cache' }) : req;

  let cacheWritePromise = Promise.resolve();
  const networkPromise = fetch(fetchReq).then(res => {
    if (res && res.status === 200 && res.type === 'basic') {
      const clone1 = res.clone();
      const isRootNav = req.mode === 'navigate' && url.pathname.endsWith('/');
      const clone2 = isRootNav ? res.clone() : null;
      cacheWritePromise = caches.open(CACHE_NAME).then(cache => {
        const tasks = [cache.put(req, clone1)];
        if (clone2) tasks.push(cache.put('./index.html', clone2));
        return Promise.all(tasks);
      }).catch(() => {});
    }
    return res;
  });

  // 后台静默绕过 HTTP 缓存拉取最新版本写回本地，加速更新生效
  event.waitUntil(
    networkPromise.then(() => cacheWritePromise).catch(() => {})
  );

  // 本地有缓存立刻秒开；首次无缓存走网络，失败则兜底回退 ./index.html
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then(cached => {
      if (cached) return cached;
      return networkPromise.catch(() => caches.match('./index.html', { ignoreSearch: true }));
    })
  );
});
