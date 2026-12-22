import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import pkg from './package.json' with { type: 'json' }

export default defineConfig({
  define: { __VERSION__: JSON.stringify(pkg.version) },
  build: { target: 'es2023', chunkSizeWarningLimit: 900 },
  plugins: [
    react(), tailwindcss(),
    VitePWA({
      registerType: 'prompt', injectRegister: null,
      manifest: {
        name: 'NEXUS CALC', short_name: 'NEXUS', description: 'A calculator that checks its own answers.', start_url: '/calculator', display: 'standalone', background_color: '#070b16', theme_color: '#070b16',
        icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }, { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' }, { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }, { src: '/icon-192.png', sizes: '192x192', type: 'image/png' }],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,woff2,png}'], globIgnores: ['ocr/**'], maximumFileSizeToCacheInBytes: 3_000_000,
        navigateFallback: '/index.html', navigateFallbackDenylist: [/^\/api\//], cleanupOutdatedCaches: true,
        // The reading model is 7 MB, so it is kept after first use instead of slowing the first visit.
        runtimeCaching: [{ urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith('/ocr/'), handler: 'CacheFirst', options: { cacheName: 'ocr', expiration: { maxEntries: 8 } } }],
      },
    }),
  ],
})
