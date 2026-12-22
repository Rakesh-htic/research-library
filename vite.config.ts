/// <reference types="vitest" />
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

// Strict Content-Security-Policy, added to the built page only (Vite's dev server needs inline scripts).
// Allowed hosts: Google sign-in + Drive, the paper lookup APIs, and YouTube (no-cookie) / Vimeo players for video links.
const CSP = [
  "default-src 'self'",
  "script-src 'self' https://accounts.google.com/gsi/client",
  "style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style",
  "img-src 'self' data: blob: https://*.googleusercontent.com https://i.ytimg.com",
  "media-src 'self' blob:",
  "font-src 'self' data:",
  "connect-src 'self' https://accounts.google.com https://oauth2.googleapis.com https://www.googleapis.com https://api.openalex.org https://api.crossref.org https://api.datacite.org",
  'frame-src https://accounts.google.com https://www.youtube-nocookie.com https://player.vimeo.com',
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ');

const cspPlugin = (): Plugin => ({
  name: 'rl-csp',
  apply: 'build',
  transformIndexHtml: html =>
    html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`),
});

export default defineConfig({
  base: '/research-library/',
  plugins: [
    react(),
    cspPlugin(),
    // Installable, offline app. The new version waits until the user clicks "Reload" (registerType: prompt).
    VitePWA({
      registerType: 'prompt',
      injectRegister: null, // registered from React (src/pwa/UpdatePrompt.tsx)
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Research Library',
        short_name: 'Research Library',
        description: 'Research-paper databases, saved in your Google Drive.',
        start_url: '/research-library/',
        scope: '/research-library/',
        display: 'standalone',
        background_color: '#f6f3ec',
        theme_color: '#2b4c7e',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // the whole app shell incl. lazy chunks, KaTeX fonts, MathJax and the pdf.js worker
        globPatterns: ['**/*.{js,mjs,css,html,svg,png,woff2}'],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        navigateFallback: '/research-library/index.html',
        cleanupOutdatedCaches: true,
        // never cache Google sign-in / Drive or lookup APIs (data lives in IndexedDB / Drive)
        navigateFallbackDenylist: [/^\/research-library\/assets\//, /\/privacy\.html$/],
      },
      devOptions: { enabled: false },
    }),
  ],
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __BUILD_DATE__: JSON.stringify(new Date().toISOString()),
  },
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true },
  test: {
    environment: 'jsdom',
    include: ['tests/unit/**/*.test.ts', 'tests/unit/**/*.test.tsx'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'], // logic; screens (.tsx) are covered by the browser tests
      exclude: ['src/**/*.d.ts', 'src/main.tsx'],
      reporter: ['text-summary', 'html'],
      // floors: just under today's numbers. Raise them when tests are added; never lower them.
      thresholds: {
        lines: 67,
        statements: 67,
        functions: 74,
        branches: 77,
        'src/core/**': { lines: 90, statements: 90, functions: 89, branches: 89 },
      },
    },
  },
});
