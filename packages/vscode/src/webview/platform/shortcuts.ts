import Browser from 'webextension-polyfill'
import { rpc } from './rpc-client'

// VS Code のキーボードショートカット設定を開く
export const openShortcutSettings: (() => void) | undefined = () => {
  rpc.post({ type: 'ui.openKeybindings' })
}

export async function getShortcuts() {
  const commands = await Browser.commands.getAll()
  return commands.filter((c) => c.name === 'open-app').map(({ shortcut }) => ({ title: '', shortcut }))
}
