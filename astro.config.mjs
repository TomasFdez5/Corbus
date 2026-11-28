// @ts-check
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import vercel from '@astrojs/vercel';
import tailwindcss from '@tailwindcss/vite';

// Static output by default; API endpoints opt into on-demand rendering with `prerender = false`.
export default defineConfig({
  site: 'https://corbus.tfernandez.dev',
  output: 'static',
  adapter: vercel(),
  integrations: [react()],
  vite: {
    plugins: [tailwindcss()],
    // MapLibre (~1.1 MB minified) is one prebuilt module loaded on demand by the map island only.
    build: { chunkSizeWarningLimit: 1200 },
  },
});
