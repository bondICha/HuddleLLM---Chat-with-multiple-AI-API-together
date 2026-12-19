import { invoke } from '@tauri-apps/api/core'
import type { BtwStorageContext } from '~app/pages/BtwPage'

export async function openAppPage(hashPath: string) {
  window.location.hash = hashPath
}

export function openBtwWindow(context: BtwStorageContext) {
  return invoke<void>('open_btw', { context })
}

export function getBtwContext() {
  return invoke<BtwStorageContext>('btw_context')
}
