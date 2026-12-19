export const routes = [
  { key: '1', title: 'All-In-One', path: '/' },
  { key: '2', title: 'View history', path: '/history' },
  { key: '3', title: 'Settings', path: '/setting' },
]

export async function getShortcuts() {
  return routes.map(({ key, title }) => ({ title, shortcut: `Alt+${key}` }))
}

export const openShortcutSettings: (() => void) | undefined = undefined
