import type { CustomApiConfig, ProviderConfig } from '~services/user-config'

export async function requestHostPermissions(bots: CustomApiConfig[], providers: ProviderConfig[] = []) {
  for (const { host } of [...bots, ...providers]) {
    if (host && !['http:', 'https:'].includes(new URL(host).protocol)) {
      throw new Error('Expected an HTTP(S) API host')
    }
  }
  return true
}
