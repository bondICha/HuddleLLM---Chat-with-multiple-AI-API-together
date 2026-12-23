import { defineManifest } from '@crxjs/vite-plugin'
import { existsSync } from 'node:fs'

// The local preset module is optional. Vite bundles this literal require when
// present. A broken private configuration must still fail the build.
function companyHostPermissions(): string[] {
  let presets: { checkUrl: string }[]
  try {
    presets = require('./config/company-profiles.ts').COMPANY_PROFILE_CONFIGS
  } catch (error) {
    if (!existsSync(new URL('./config/company-profiles.ts', import.meta.url))) return []
    throw error
  }

  const hosts = new Set<string>()
  for (const { checkUrl } of presets) {
    const url = new URL(checkUrl)
    if (!['https:', 'http:'].includes(url.protocol) || url.hostname.includes('*') || url.username || url.password) {
      throw new Error('Invalid company profile check URL')
    }
    // Chrome host permissions apply to the whole host. Keep paths and queries out.
    hosts.add(`${url.protocol}//${url.hostname}/*`)
  }
  return [...hosts]
}

export default defineManifest(async () => {
  const originRules = 'rules/remove-origin-header.json'
  const hasOriginRules = existsSync(new URL(originRules, import.meta.url))
  return {
    manifest_version: 3,
    name: '__MSG_appName__',
    description: '__MSG_appDesc__',
    default_locale: 'en',
    version: '2.18.1',
    icons: {
      '16': 'src/assets/icon.png',
      '32': 'src/assets/icon.png',
      '48': 'src/assets/icon.png',
      '128': 'src/assets/icon.png',
    },
    background: {
      service_worker: 'src/background/index.ts',
      type: 'module',
    },
    action: {},
    host_permissions: [
      "https://api.openai.com/*",
      "https://api.anthropic.com/*",
      "https://generativelanguage.googleapis.com/*",
      ...companyHostPermissions(),
    ],
    optional_host_permissions: ['https://*/*', 'http://*/*', 'wss://*/*'],
    permissions: ['storage', 'unlimitedStorage', 'sidePanel', 'declarativeNetRequestWithHostAccess', 'windows'],
    // content_scripts: [
    // ],
    commands: {
      'open-app': {
        suggested_key: {
          default: 'Alt+J',
          windows: 'Alt+J',
          linux: 'Alt+J',
          mac: 'Command+J',
        },
        description: 'Open HuddleLLM',
      },
    },
    side_panel: {
      default_path: 'sidepanel.html',
    },
    ...(hasOriginRules && {
      declarative_net_request: {
        rule_resources: [{ id: 'origin_removal', enabled: true, path: originRules }],
      },
    }),
    "omnibox": {
      "keyword": "hl"
    },
    web_accessible_resources: [
      {
        resources: ["config/*"],
        matches: ["<all_urls>"]
      }
    ]
  }
})
