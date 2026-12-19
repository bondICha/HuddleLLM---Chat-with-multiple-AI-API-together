import { fileURLToPath } from 'node:url'

// Imports in core are resolved from the importing file. Without an explicit
// alias, vite-tsconfig-paths can pick core's Chrome defaults in other hosts.
export function webviewAliases(source: URL) {
  const host = fileURLToPath(source)
  const core = fileURLToPath(new URL('./src/', import.meta.url))
  return [
    { find: 'webextension-polyfill', replacement: host + 'platform/browser-shim.ts' },
    { find: /^~\/?(platform\/.*|app\/utils\/permissions|services\/(?:sentry|host-permissions))$/, replacement: host + '$1' },
    { find: /^~\/?(.+)$/, replacement: core + '$1' },
  ]
}
