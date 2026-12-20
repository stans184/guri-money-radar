/* Guri Money Radar service worker (scope: /guri-money-radar/)
 *
 * - 앱 파일 캐시만 다룬다: 캐시 이름은 'gmr-app-<버전>'.
 * - 같은 호스트(stans184.github.io)의 다른 프로젝트 캐시는 건드리지 않는다:
 *   정리 대상은 'gmr-app-' 접두사이면서 현재 버전이 아닌 캐시뿐이다.
 * - 공개 데이터(data/)는 다루지 않는다.
 * - 새 버전은 사용자가 '새 버전 적용'을 누를 때만 활성화한다 (작성 중 강제 새로고침 금지).
 */
/* eslint-disable no-restricted-globals */
const VERSION = __VERSION__
const PRECACHE = __PRECACHE__
const APP_CACHE = 'gmr-app-' + VERSION
const SCOPE = self.registration.scope // https://stans184.github.io/guri-money-radar/

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(APP_CACHE).then((cache) =>
      cache.addAll(PRECACHE.map((p) => new Request(SCOPE + p, { cache: 'reload' }))),
    ),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k.startsWith('gmr-app-') && k !== APP_CACHE).map((k) => caches.delete(k))),
    ).then(() => self.clients.claim()),
  )
})

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'GMR_SKIP_WAITING') self.skipWaiting()
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (!url.href.startsWith(SCOPE)) return // 범위 밖 요청은 관여하지 않음
  const rel = url.href.slice(SCOPE.length)
  if (rel.startsWith('data/')) return // 공개 데이터는 페이지의 원자적 전환 로직이 관리

  if (req.mode === 'navigate') {
    // 앱 셸 일관성 유지: 현재 활성 SW 의 precache index.html 을 우선 제공해
    // 새 배포 전 해시 자산 불일치(오프라인 깨짐)를 막는다. 새 버전은 '새 버전 적용' 시 일괄 전환.
    event.respondWith(
      caches.match(SCOPE + 'index.html', { cacheName: APP_CACHE }).then((hit) => hit || fetch(req)),
    )
    return
  }

  event.respondWith(
    caches.match(req, { cacheName: APP_CACHE, ignoreSearch: false }).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (res.ok && rel.startsWith('assets/')) {
            const copy = res.clone()
            caches.open(APP_CACHE).then((c) => c.put(req, copy))
          }
          return res
        }),
    ),
  )
})
