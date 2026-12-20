import { invoke } from '@tauri-apps/api/core'
import i18n from '~app/i18n'
import { MIGRATION_STATUS_KEY, SESSION_INDEX_KEY } from '~services/chat-history'
import { SYSTEM_PROMPT_VERSION, getSystemPrompt } from '~app/system-prompts'
import { version } from '../package.json'
import { applyZoom } from './platform/browser-shim'
import { installHttpClient } from './platform/http'
import { storage } from './platform/storage'

async function bootstrap() {
  installHttpClient()
  if (i18n.language === 'C' || i18n.language === 'POSIX') await i18n.changeLanguage('en')
  await invoke('init_storage')
  await applyZoom()

  // A fresh install already uses the current prompt and storage schema. First
  // show the import and provider settings, without upgrade dialogs for old data.
  if (!location.hash && !(await storage.sync.getBytesInUse()) && !(await storage.local.getBytesInUse())) {
    const now = Date.now()
    await storage.replaceBackup({
      [MIGRATION_STATUS_KEY]: {
        status: 'completed', startedAt: now, updatedAt: now, totalCount: 0, migratedCount: 0,
      },
      [SESSION_INDEX_KEY]: { version: 2, sessions: [], lastUpdated: now },
    }, {
      lastSystemPromptVersion: SYSTEM_PROMPT_VERSION,
      commonSystemMessage: getSystemPrompt(i18n.resolvedLanguage ?? i18n.language),
      lastCheckReleaseNotesVersion: version,
    })
    history.replaceState(null, '', '#/setting')
  }

  // Set the initial hash before TanStack Router reads it. Preserve reloads and popup routes.
  if (!location.hash) {
    const { startupPage } = await storage.sync.get({ startupPage: 'all' })
    if (startupPage.startsWith('pair_')) {
      history.replaceState(null, '', '#/?pair=' + encodeURIComponent(startupPage))
    } else if (/^custom-\d+$/.test(startupPage)) {
      history.replaceState(null, '', '#/chat/custom/' + startupPage.slice(7))
    } else if (startupPage !== 'all') {
      throw new Error(i18n.t('Invalid startup page'))
    }
  }
  const { installSessions } = await import('./sessions')
  await installSessions()
  await import('~app/main')
}

void bootstrap().catch((error) => {
  const message = document.createElement('p')
  message.textContent = i18n.t('Desktop startup failed')
  const detail = document.createElement('pre')
  detail.textContent = String(error)
  const retry = document.createElement('button')
  retry.textContent = i18n.t('Retry')
  retry.onclick = () => location.reload()
  document.getElementById('app')!.replaceChildren(message, detail, retry)
})
