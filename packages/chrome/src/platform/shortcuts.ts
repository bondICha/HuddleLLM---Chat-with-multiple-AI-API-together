import Browser from 'webextension-polyfill'

export const openShortcutSettings: (() => void) | undefined = () => {
  void Browser.tabs.create({ url: 'chrome://extensions/shortcuts' })
}

export async function getShortcuts() {
  const commands = await Browser.commands.getAll()
  return commands.filter((c) => c.name === 'open-app').map(({ shortcut }) => ({ title: '', shortcut }))
}
