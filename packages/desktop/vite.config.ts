import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { webviewAliases } from '../core/vite-platform'

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  define: {
    'import.meta.env.DISABLE_COMPANY_PROFILES': JSON.stringify(process.env.HUDDLELLM_COMPANY_PROFILES !== '1'),
  },
  server: {
    host: '127.0.0.1',
    port: 1420,
    strictPort: true,
    watch: { ignored: ['**/src-tauri/**'] },
  },
  resolve: { alias: webviewAliases(new URL('./src/', import.meta.url)) },
  build: {
    target: ['es2022', 'safari16'],
    chunkSizeWarningLimit: 1000,
  },
  esbuild: { drop: mode === 'production' ? ['console', 'debugger'] : [] },
}))
