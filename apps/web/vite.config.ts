import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  cacheDir: process.env.E2E_ISOLATED ? 'node_modules/.vite-e2e' : undefined,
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
        // Only Latin and Devanagari fonts are needed offline. The landing page's 3D engine is never
        // needed offline, so phones do not spend data pre-caching it.
        globIgnores: ['**/*-cyrillic*', '**/*-greek*', '**/*-vietnamese*', '**/RiseScene-*.js'],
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
