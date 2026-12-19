import type { BtwStorageContext } from '~app/pages/BtwPage'
import Browser from 'webextension-polyfill'
/**
 * アプリ内ページ（"#/..." のハッシュパス）を開く。
 * VS Code版はシングルウィンドウ運用: 同一 webview 内でルート遷移する。
 */
export async function openAppPage(hashPath: string): Promise<void> {
  window.location.hash = hashPath
}

export async function openBtwWindow(context: BtwStorageContext) {
  await Browser.storage.session.set({ btwContext: context })
  await Browser.windows.create({
    url: Browser.runtime.getURL('app.html#/btw'),
    type: 'popup',
    width: 840,
    height: 680,
    focused: true,
  })
}

export async function getBtwContext(): Promise<BtwStorageContext | undefined> {
  return (await Browser.storage.session.get('btwContext')).btwContext
}
