import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { resolve } from 'node:path'

// one app per role, all from the same code and database
const STAFF_APPS = ['kitchen', 'floor', 'cashier', 'delivery', 'owner']

/** deep links like /kitchen/login open that app's page, in dev and preview (Vercel does the same with vercel.json) */
function roleAppsFallback(): Plugin {
  const rewrite = (req: { url?: string }, _res: unknown, next: () => void) => {
    const url = req.url ?? '/'
    const path = url.split('?')[0]
    const app = STAFF_APPS.find((a) => path === `/${a}` || path.startsWith(`/${a}/`))
    const isFile = /\.[a-z0-9]+$/i.test(path) || path.startsWith('/@') || path.startsWith('/src/') || path.startsWith('/node_modules/')
    if (!isFile) req.url = app ? `/${app}/index.html` : '/index.html'
    next()
  }
  return {
    name: 'role-apps-fallback',
    configureServer: (s) => { s.middlewares.use(rewrite) },
    configurePreviewServer: (s) => { s.middlewares.use(rewrite) },
  }
}

export default defineConfig({
  appType: 'mpa',
  plugins: [
    react(),
    roleAppsFallback(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: false, // each app links its own file in public/manifests
      workbox: {
        navigateFallback: null,
        globPatterns: ['**/*.{js,css,html,svg,png,webp,woff2,webmanifest}'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        runtimeCaching: [{ urlPattern: /supabase\.co/, handler: 'NetworkOnly' }],
      },
    }),
  ],
  build: {
    rollupOptions: {
      input: Object.fromEntries([['customer', resolve(__dirname, 'index.html')], ...STAFF_APPS.map((a) => [a, resolve(__dirname, `${a}/index.html`)])]),
    },
  },
})
