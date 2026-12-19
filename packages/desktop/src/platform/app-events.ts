import { routes } from './shortcuts'

export const supportsAddressBar = false

export async function getAppInitState(): Promise<{ initialRoute?: string; pendingQuery?: string }> {
  // Hash history already contains the route when opening a BTW window.
  return {}
}

export function onNavigate(callback: (path: string) => void) {
  const navigate = (event: KeyboardEvent) => {
    if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.shiftKey || event.metaKey || !event.altKey) return
    if (location.hash.startsWith('#/btw') || document.querySelector('[role="dialog"]')) return
    const route = routes.find(({ key }) => event.code === `Digit${key}`)
    if (route) {
      event.preventDefault()
      callback(route.path)
    }
  }
  window.addEventListener('keydown', navigate)
  return () => window.removeEventListener('keydown', navigate)
}

export function onThemeChange(callback: () => void) {
  const sync = (event: StorageEvent) => {
    if (event.key === 'themeMode' || event.key === null) callback()
  }
  window.addEventListener('storage', sync)
  return () => window.removeEventListener('storage', sync)
}

// There is no external quick-ask or route persistence host on desktop.
export function onQuickAsk(_callback: (query: string) => void) {
  return () => {}
}

export function reportRoute(_route: string) {}
