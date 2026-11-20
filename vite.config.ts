import { fileURLToPath } from 'node:url'

import vue from '@vitejs/plugin-vue'
import { defineConfig, type Plugin } from 'vite'

const page = (name: string) => fileURLToPath(new URL(`./${name}`, import.meta.url))

// The mobile viewer is a second app in this bundle, served under /m/ with
// history-mode routes. nginx maps every /m/* path to viewer.html in production;
// this does the same for the dev server.
function viewerFallback(): Plugin {
  return {
    name: 'viewer-fallback',
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        const path = req.url?.split('?')[0] ?? ''
        if (/^\/m(\/|$)/.test(path) && !path.slice(1).includes('.')) {
          req.url = '/viewer.html'
        }
        next()
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  // `vite build --mode demo` produces a self-contained viewer backed by
  // generated sample data, for trying the design without a running bot.
  const demo = mode === 'demo'
  const input: Record<string, string> = demo
    ? { viewer: page('viewer.html') }
    : { main: page('index.html'), viewer: page('viewer.html') }
  return {
    plugins: [vue(), viewerFallback()],
    base: demo ? './' : '/',
    build: {
      outDir: demo ? 'dist-demo' : 'dist',
      rolldownOptions: {
        input,
        // The demo is published as one self-contained HTML file, so its
        // lazily imported sample data must land in the same chunk.
        output: demo ? { codeSplitting: false } : {},
      },
    },
  }
})
