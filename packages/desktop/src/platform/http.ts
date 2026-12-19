import { fetch as httpFetch } from '@tauri-apps/plugin-http'

// Install before SDKs capture fetch. Tauri IPC, Vite assets, blob and data URLs
// must stay inside the WebView. Remote HTTP uses the Rust client's body stream.
export function installHttpClient() {
  const webFetch = globalThis.fetch.bind(globalThis)
  globalThis.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input, location.href)
    if (!['http:', 'https:'].includes(url.protocol) || url.origin === location.origin || url.hostname === 'ipc.localhost') {
      return webFetch(input, init)
    }
    const redirect = init?.redirect ?? (input instanceof Request ? input.redirect : 'follow')
    const signal = init?.signal ?? (input instanceof Request ? input.signal : undefined)
    try {
      const response = await httpFetch(input, {
        ...init,
        maxRedirections: redirect === 'follow' ? undefined : 0,
      })
      if (redirect === 'error' && [301, 302, 303, 307, 308].includes(response.status)) {
        await response.body?.cancel()
        throw new TypeError('Unexpected HTTP redirect')
      }
      return response
    } catch (error) {
      if (signal?.aborted) throw new DOMException('The operation was aborted.', 'AbortError')
      throw error instanceof Error ? error : new TypeError(String(error))
    }
  }
}
