/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import pkg from './package.json' with { type: 'json' }

export default defineConfig({
  base: '/workout/',
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.ico', 'icon.svg', 'apple-touch-icon-180x180.png'],
      manifest: {
        name: 'Corner',
        short_name: 'Corner',
        description: 'Home workouts, habits and progress',
        theme_color: '#0E0F11',
        background_color: '#0E0F11',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/workout/',
        scope: '/workout/',
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        // long-press the app icon (handled by today/useShortcut)
        shortcuts: [
          { name: "Today's workout", short_name: 'Workout', url: '/workout/#/today?do=workout', icons: [{ src: 'pwa-192x192.png', sizes: '192x192' }] },
          { name: 'Standing desk', short_name: 'Desk', url: '/workout/#/today?do=desk', icons: [{ src: 'pwa-192x192.png', sizes: '192x192' }] },
          { name: 'Log weight', short_name: 'Weight', url: '/workout/#/today?do=weight', icons: [{ src: 'pwa-192x192.png', sizes: '192x192' }] },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
        // Bosnian needs only latin + latin-ext glyphs
        globIgnores: ['**/*-{cyrillic,cyrillic-ext,greek,greek-ext,vietnamese}-*'],
      },
    }),
  ],
  test: {
    environment: 'node',
  },
})
