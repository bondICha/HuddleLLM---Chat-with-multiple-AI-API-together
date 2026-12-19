import { rpc } from './rpc-client'

export function detectPlatformDarkPreference(): boolean | undefined {
  const { colorThemeKind } = rpc.getInitPayload()
  switch (colorThemeKind) {
    case 1:
    case 4:
      return false
    case 2:
    case 3:
      return true
    default:
      throw new Error(`Unknown VS Code color theme kind: ${colorThemeKind}`)
  }
}
