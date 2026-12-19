export function detectPlatformDarkPreference() {
  return window.matchMedia('(prefers-color-scheme: dark)').matches
}
