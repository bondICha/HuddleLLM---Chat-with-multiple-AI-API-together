// VS Code and Tauri already route fetch through the host. Keep the response
// contract used by the extension's URL importer and web search tools.
export async function fetchUrlMessage(message: { type: string; url: string; responseType?: string }) {
  if (message.type !== 'FETCH_URL' || !/^https?:\/\//i.test(message.url)) {
    throw new Error('Expected an HTTP(S) URL')
  }
  try {
    const response = await fetch(message.url)
    if (!response.ok) return { success: false, error: `HTTP ${response.status}: ${response.statusText}` }
    const contentType = response.headers.get('content-type') || ''
    if (contentType.includes('application/pdf') || message.url.toLowerCase().endsWith('.pdf')) {
      return { success: false, error: 'PDF content is not supported.' }
    }
    const bytes = new Uint8Array(await response.arrayBuffer())
    if (message.responseType === 'arraybuffer') {
      return { success: true, content: Array.from(bytes), contentType }
    }
    if (bytes.subarray(0, 100).includes(0)) {
      return { success: false, error: 'Cannot process binary content as text.' }
    }
    const charset = contentType.match(/charset=["']?([^\s;"']+)/i)?.[1]
    const content = new TextDecoder(charset).decode(bytes)
    return { success: true, content, status: response.status, statusText: response.statusText }
  } catch (error) {
    return { success: false, error: String(error) }
  }
}
