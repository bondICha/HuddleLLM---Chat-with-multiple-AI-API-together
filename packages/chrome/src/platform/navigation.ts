import type { BtwStorageContext } from '~app/pages/BtwPage'
import Browser from 'webextension-polyfill'

/**
 * アプリ内ページ（"#/..." のハッシュパス）を新しいタブで開く。
 */
export async function openAppPage(hashPath: string): Promise<void> {
  const url = `${Browser.runtime.getURL('app.html')}${hashPath}`
  await Browser.tabs.create({ url })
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
