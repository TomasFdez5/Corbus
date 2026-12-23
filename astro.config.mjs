// @ts-check
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import vercel from '@astrojs/vercel';
import tailwindcss from '@tailwindcss/vite';
import { AstroPWAIntegration } from '@vite-pwa/astro';

// The light --background token of DESIGN.md: a manifest takes only one colour for both themes.
const BACKGROUND = '#f3f5f8';

const pwa = AstroPWAIntegration({
  // The rider decides when to update (UpdateNotice); the page never reloads on its own.
  registerType: 'prompt',
  injectRegister: false,
  // Only the operating system reads them, when installing.
  includeManifestIcons: false,
  manifest: {
    id: '/',
    name: 'CorBus',
    short_name: 'CorBus',
    description: 'Cuándo pasa el autobús urbano en Córdoba. Sitio no oficial.',
    lang: 'es',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    theme_color: BACKGROUND,
    background_color: BACKGROUND,
    icons: [
      { src: '/pwa-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/pwa-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/pwa-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  },
  generateSW: {
    globPatterns: ['index.html', '_astro/*.{js,css,woff2}', 'favicon.svg'],
    // MapLibre is most of the weight and many visits never open the map: cached on first use.
    globIgnores: ['**/maplibre-gl*'],
    cleanupOutdatedCaches: true,
    // From the first visit, so its data can be kept for the next one (see useAppUpdate).
    clientsClaim: true,
    inlineWorkboxRuntime: true,
    // The app is one page: any other path keeps its real response, 404 included.
    navigateFallback: '/',
    navigateFallbackAllowlist: [/^\/(?:\?.*)?$/],
    runtimeCaching: [
      {
        // Never cached: old arrivals must not pass for live ones.
        urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith('/api/'),
        handler: 'NetworkOnly',
      },
      {
        // The network and up to four service days; their versions are matched in decodeDay.
        urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith('/datos/'),
        handler: 'NetworkFirst',
        options: {
          cacheName: 'corbus-datos',
          networkTimeoutSeconds: 5,
          cacheableResponse: { statuses: [200] },
          expiration: { maxEntries: 5 },
        },
      },
      {
        // Module, worker and CSS, of this build and the previous one; their names are hashed.
        urlPattern: ({ url, sameOrigin }) =>
          sameOrigin && url.pathname.startsWith('/_astro/maplibre-gl'),
        handler: 'CacheFirst',
        options: {
          cacheName: 'corbus-maplibre',
          cacheableResponse: { statuses: [200] },
          expiration: { maxEntries: 6 },
        },
      },
    ],
  },
});

// Static output by default; API endpoints opt into on-demand rendering with `prerender = false`.
export default defineConfig({
  site: 'https://corbus.tfernandez.dev',
  output: 'static',
  adapter: vercel(),
  integrations: [react(), pwa],
  // The PWA integration writes to `outDir`, but the adapter publishes `build.client`: same folder.
  build: { client: './' },
  vite: {
    plugins: [tailwindcss()],
    // MapLibre (~1.1 MB minified) is one prebuilt module loaded on demand by the map island only.
    build: { chunkSizeWarningLimit: 1200 },
  },
});
