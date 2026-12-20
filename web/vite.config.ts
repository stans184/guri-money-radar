import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { resolve } from 'node:path'

// GitHub Pages 프로젝트 하위 경로. Vite base · manifest(id/start_url/scope) · SW 범위를 모두 여기에 맞춘다.
export const BASE = '/guri-money-radar/'

/**
 * 서비스 워커 생성 플러그인.
 * - 빌드 산출 자산 목록을 precache 로 주입한다 (앱 파일 캐시: gmr-app-<hash>).
 * - 공개 데이터(data/)는 서비스 워커가 다루지 않는다: 페이지가 Cache API(gmr-data-v1)로
 *   요약·상세를 함께 검증한 뒤 원자적으로 전환한다.
 * - 이전 버전 IndexedDB(gmr-journal) 및 localStorage 설정은 어떤 캐시 정리에도 포함되지 않는다.
 */
function serviceWorker(): Plugin {
  return {
    name: 'gmr-service-worker',
    apply: 'build',
    generateBundle(_opts, bundle) {
      const assets = Object.keys(bundle).filter((f) => !f.endsWith('.map'))
      const staticFiles = [
        '',
        'index.html',
        'manifest.webmanifest',
        'icons/icon-192.png',
        'icons/icon-512.png',
        'icons/maskable-512.png',
        'icons/apple-touch-icon.png',
        'icons/favicon.svg',
      ]
      const precache = Array.from(new Set([...staticFiles, ...assets]))
      const version = createHash('sha256').update(precache.join('|')).digest('hex').slice(0, 12)
      const template = readFileSync(resolve(import.meta.dirname, 'src/sw-template.js'), 'utf-8')
      const source = template
        .replace('__PRECACHE__', JSON.stringify(precache))
        .replace('__VERSION__', JSON.stringify(version))
      this.emitFile({ type: 'asset', fileName: 'sw.js', source })
    },
  }
}

export default defineConfig({
  base: BASE,
  plugins: [react(), tailwindcss(), serviceWorker()],
  build: {
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 900,
  },
})
