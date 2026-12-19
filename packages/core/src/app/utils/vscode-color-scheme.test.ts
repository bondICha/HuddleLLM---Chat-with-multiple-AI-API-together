import { detectPlatformDarkPreference } from '../../../../vscode/src/webview/platform/color-scheme'
import { rpc } from '../../../../vscode/src/webview/platform/rpc-client'

jest.mock('../../../../vscode/src/webview/platform/vscode-api', () => ({
  getVsCodeApi: () => ({ postMessage: jest.fn() }),
}))

beforeEach(() => {
  rpc.themeChangeListeners.clear()
  window.dispatchEvent(new MessageEvent('message', {
    data: { type: 'init', payload: { colorThemeKind: 1 } },
  }))
})

test.each([[1, false], [2, true], [3, true], [4, false]])(
  'reads host theme kind %s even if body classes are stale', (colorThemeKind, dark) => {
    document.body.className = dark ? 'vscode-light' : 'vscode-dark'
    window.dispatchEvent(new MessageEvent('message', {
      data: { type: 'theme.changed', colorThemeKind },
    }))
    expect(detectPlatformDarkPreference()).toBe(dark)
  },
)

test('updates the theme before notifying listeners', () => {
  const listener = jest.fn(() => expect(detectPlatformDarkPreference()).toBe(true))
  rpc.themeChangeListeners.add(listener)
  window.dispatchEvent(new MessageEvent('message', {
    data: { type: 'theme.changed', colorThemeKind: 2 },
  }))
  expect(listener).toHaveBeenCalledWith(2)
})

test('rejects unsupported host theme kinds', () => {
  rpc.getInitPayload().colorThemeKind = 0
  expect(detectPlatformDarkPreference).toThrow('Unknown VS Code color theme kind: 0')
})
