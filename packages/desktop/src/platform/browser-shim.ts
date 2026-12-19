import { getCurrentWebview } from '@tauri-apps/api/webview'
import { version } from '../../package.json'
import { storage } from './storage'
import { fetchUrlMessage } from '~services/fetch-url-message'

const zoomKey = 'huddlellm.zoomLevel'

export async function applyZoom(factor = Number(localStorage.getItem(zoomKey) ?? 1)) {
  if (!Number.isFinite(factor) || factor < 0.7 || factor > 1.2) throw new Error('Invalid zoom level')
  await getCurrentWebview().setZoom(factor)
  localStorage.setItem(zoomKey, String(factor))
}

// The native client accepts HTTP(S) only. Chrome's optional host permission
// prompt does not exist on desktop.
async function checkOrigins({ origins }: { origins: string[] }) {
  return origins.every((origin) => /^https?:\/\//i.test(origin))
}

export default {
  storage,
  runtime: {
    getManifest: () => ({ name: 'HuddleLLM', version }),
    sendMessage: fetchUrlMessage,
  },
  tabs: {
    getZoom: async () => Number(localStorage.getItem(zoomKey) ?? 1),
    setZoom: applyZoom,
  },
  permissions: {
    contains: checkOrigins,
    request: checkOrigins,
    async remove(_permissions: unknown) { throw new Error('Host permissions are managed by Tauri') },
  },
}
