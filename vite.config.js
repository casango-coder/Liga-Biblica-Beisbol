import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.ico', 'apple-touch-icon.png'],
      workbox: {
        // Sonidos e imágenes se guardan al primer uso para que la app funcione offline
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.startsWith('/sounds/') || url.pathname.startsWith('/img/'),
            handler: 'CacheFirst',
            options: { cacheName: 'lbb-media', expiration: { maxEntries: 30 }, rangeRequests: true },
          },
        ],
      },
      manifest: {
        name: 'Liga Bíblica de Béisbol',
        short_name: 'LBB',
        description: 'Juego de trivia bíblica con dinámica de béisbol',
        theme_color: '#0B132B',
        background_color: '#0B132B',
        display: 'standalone',
        lang: 'es',
        icons: [
          {
            src: 'pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png'
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png'
          },
          {
            src: 'pwa-maskable-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable'
          }
        ]
      }
    })
  ]
})