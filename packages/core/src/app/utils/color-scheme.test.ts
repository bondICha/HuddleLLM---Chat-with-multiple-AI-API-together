import { ThemeMode } from '~services/theme'
import { applyThemeMode } from './color-scheme'

let mockPlatformDark: boolean | undefined

jest.mock('~platform/color-scheme', () => ({
  detectPlatformDarkPreference: () => mockPlatformDark,
}), { virtual: true })

let mediaQuery: {
  matches: boolean
  addEventListener: jest.Mock
  removeEventListener: jest.Mock
}

beforeEach(() => {
  document.documentElement.className = ''
  mockPlatformDark = undefined
  mediaQuery = {
    matches: false,
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
  }
  window.matchMedia = jest.fn().mockReturnValue(mediaQuery)
})

test.each([true, false])('Auto uses the platform preference (%s) instead of the OS', (dark) => {
  mockPlatformDark = dark
  mediaQuery.matches = !dark
  applyThemeMode(ThemeMode.Auto)
  expect(document.documentElement.dataset.theme).toBe(dark ? 'dark' : 'light')
})

test('OS changes do not override the platform theme', () => {
  mockPlatformDark = true
  applyThemeMode(ThemeMode.Auto)
  const listener = mediaQuery.addEventListener.mock.calls[0][1]
  listener({ matches: false })
  expect(document.documentElement.dataset.theme).toBe('dark')
})

test('Auto follows OS changes when there is no platform preference', () => {
  applyThemeMode(ThemeMode.Auto)
  expect(document.documentElement.dataset.theme).toBe('light')
  mediaQuery.matches = true
  const listener = mediaQuery.addEventListener.mock.calls[0][1]
  listener({ matches: true })
  expect(document.documentElement.dataset.theme).toBe('dark')
})

test.each([ThemeMode.Light, ThemeMode.Dark])('explicit %s mode ignores the platform preference', (mode) => {
  mockPlatformDark = mode === ThemeMode.Light
  applyThemeMode(mode)
  expect(document.documentElement.dataset.theme).toBe(mode)
  expect(mediaQuery.addEventListener).not.toHaveBeenCalled()
  expect(mediaQuery.removeEventListener).toHaveBeenCalledWith('change', expect.any(Function))
})
