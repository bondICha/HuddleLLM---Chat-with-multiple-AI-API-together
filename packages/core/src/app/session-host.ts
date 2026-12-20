import { atom } from 'jotai'
import type { ComponentType } from 'react'

// A desktop session owns the bot instances as well as the messages. Other
// hosts keep their existing history, atom keys and restore behavior.
export const sessionPages = atom<Record<string, string>>({})
interface SessionHost {
  History: ComponentType
  Sidebar: ComponentType
  watch: (scope: string, page: string, index: number) => () => void
  start: (scope: string) => void
  bindTitle: () => ((title: string) => boolean) | undefined
  initialized: boolean
}
export let desktopSessions: SessionHost | undefined
export function registerSessions(host: SessionHost) {
  desktopSessions = host
}
