import { ThemeMode, setUserThemeMode } from '~services/theme'
import { applyThemeMode } from './utils/color-scheme'

let mockThemeChanged: () => void

jest.mock('~platform/app-events', () => ({
  onThemeChange: (callback: () => void) => {
    mockThemeChanged = callback
    return jest.fn()
  },
}), { virtual: true })
jest.mock('./utils/color-scheme', () => ({ applyThemeMode: jest.fn() }))

test('the shared theme entry applies initial and updated preferences for both app views', async () => {
  localStorage.clear()
  await import('./theme')
  expect(applyThemeMode).toHaveBeenLastCalledWith(ThemeMode.Auto)
  mockThemeChanged()
  expect(applyThemeMode).toHaveBeenCalledTimes(2)
  setUserThemeMode(ThemeMode.Light)
  mockThemeChanged()
  expect(applyThemeMode).toHaveBeenLastCalledWith(ThemeMode.Light)
})
