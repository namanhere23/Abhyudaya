import { defineConfig } from 'vite';
import { existsSync, readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

const poseManifest = new URL('./public/mediapipe/source.json', import.meta.url);

export default defineConfig({
  define: {
    'import.meta.env.VITE_LOCAL_POSE_SOURCE': existsSync(poseManifest)
      ? readFileSync(poseManifest, 'utf8')
      : 'null',
  },
  optimizeDeps: { include: ['@huggingface/transformers'] },
  worker: { format: 'es' },
  cacheDir:
    process.env.RECORDING_CACHE_DIR || (process.env.E2E_ISOLATED ? 'node_modules/.vite-e2e' : undefined),
  // Tailwind runs as a Vite plugin; an explicit empty PostCSS config stops Vite from picking up a
  // postcss.config file from a parent folder outside the repository.
  css: { postcss: {} },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'Abhyudaya',
        short_name: 'Abhyudaya',
        description: 'Athlete and coach progress for the Uttar Pradesh Sports Directorate',
        lang: 'en-IN',
        theme_color: '#0a1230',
        background_color: '#F6F5F1',
        display: 'standalone',
        start_url: '/',
        icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' }],
      },
      workbox: {
        // App shell only: API data is never cached by the service worker (it may be personal data).
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//, /^\/docs/],
        globPatterns: ['**/*.{js,css,html,svg,woff2}'],
        // Precache the two UI scripts' fonts. Fetch the landing scene and optional speech worker on use.
        globIgnores: [
          'mediapipe/**',
          '**/*-cyrillic*',
          '**/*-greek*',
          '**/*-vietnamese*',
          '**/RiseScene-*.js',
          '**/session-speech.worker-*.js',
        ],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
      },
    }),
  ],
  server: {
    port: 5173,
    ...(process.env.E2E_ISOLATED ? { watch: null, hmr: false } : {}),
    proxy: { '/api': { target: process.env.VITE_API_URL ?? 'http://localhost:4000', changeOrigin: true } },
  },
});
