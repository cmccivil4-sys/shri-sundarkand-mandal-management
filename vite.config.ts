import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: [
        'apple-touch-icon.png',
        'pwa-192x192.png',
        'pwa-512x512.png',
        'pwa-maskable-512x512.png',
        'assets/branding/shri-ram-darbar-logo.png',
        'assets/branding/shri-ram-darbar-logo.webp',
        'assets/branding/mandal-banner.webp',
      ],
      manifest: {
        id: '/',
        name: 'Shri Sundarkand Mandal Urjanagar',
        short_name: 'Sundarkand',
        description:
          'सुंदरकांड मंडळ, ऊर्जानगर — नियमित व कार्यक्रम जमा-खर्च, सभासद व्यवस्थापन, अहवाल, पंचांग व ऑफलाइन वाचन प्रणाली.',
        theme_color: '#6B1D1D',
        background_color: '#FAF6EC',
        display: 'standalone',
        start_url: '/',
        scope: '/',
        lang: 'mr',
        icons: [
          {
            src: '/pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/pwa-maskable-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,webp,svg,woff,woff2,ttf}'],
        globIgnores: ['**/assets/aistudio/**'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//],
        runtimeCaching: [
          {
            urlPattern: ({ request }) => request.destination === 'font',
            handler: 'CacheFirst',
            options: {
              cacheName: 'mandal-fonts-cache',
              expiration: {
                maxEntries: 20,
                maxAgeSeconds: 60 * 60 * 24 * 365,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
          {
            urlPattern: ({ sameOrigin, url }) =>
              sameOrigin && url.pathname.startsWith('/assets/branding/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'mandal-branding-cache',
              expiration: {
                maxEntries: 20,
                maxAgeSeconds: 60 * 60 * 24 * 90,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
          {
            // Only public event photos from Supabase Storage are cached; no authenticated API data.
            urlPattern: ({ request, url }) =>
              request.destination === 'image' &&
              url.hostname.endsWith('.supabase.co') &&
              url.pathname.includes('/storage/v1/object/public/program-event-photos/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'mandal-program-photos-cache',
              expiration: {
                maxEntries: 100,
                maxAgeSeconds: 60 * 60 * 24 * 30,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
        ],
      },
      devOptions: {
        enabled: true,
        type: 'module',
      },
    }),
  ],
  server: {
    host: '0.0.0.0',
    port: 3000,
    allowedHosts: true,
  },
  preview: {
    host: '0.0.0.0',
    port: 3000,
    allowedHosts: true,
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return;
          if (id.includes('react-dom') || id.includes('react-router') || /\/react\//.test(id)) {
            return 'react-vendor';
          }
          if (id.includes('@supabase/')) {
            return 'supabase-vendor';
          }
        },
      },
    },
  },
});
