/* Keeps the last game that was played, so that it opens with no signal. With a signal it is always the newest one. */
const KEEP = 'skerrylight-page';
const SLOW = 5000;
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

const page = () => new URL('./', self.location).href;
async function fresh() {
  // The browser asks whether its own copy is still the newest: a few letters, and not the whole game again.
  const got = await fetch(page(), { cache: 'no-cache' });
  if (!got.ok) throw new Error(String(got.status));
  const shelf = await caches.open(KEEP);
  const had = await shelf.match(page());
  const tag = got.headers.get('etag');
  if (!had || !tag || had.headers.get('etag') !== tag) await shelf.put(page(), got.clone());
  return got;
}
async function open() {
  const kept = await (await caches.open(KEEP)).match(page());
  const now = fresh();
  if (!kept) return now;
  now.catch(() => {});
  const late = new Promise((done) => setTimeout(() => done(kept), SLOW));
  return Promise.race([now.catch(() => kept), late]);
}
self.addEventListener('fetch', (e) => {
  const at = new URL(e.request.url);
  if (e.request.mode === 'navigate' && at.origin === self.location.origin && (at.href.split(/[?#]/)[0] === page() || at.pathname.endsWith('/index.html'))) e.respondWith(open());
});
self.addEventListener('message', (e) => {
  // The page that brings this has been fetched already, before there was anybody to keep it.
  if (e.data === 'keep') e.waitUntil(caches.open(KEEP).then((c) => c.match(page())).then((had) => had || fresh()).catch(() => {}));
});
