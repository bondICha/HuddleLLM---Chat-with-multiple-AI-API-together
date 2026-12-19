import { getUserThemeMode } from '~services/theme'
import { applyThemeMode } from './utils/color-scheme'
import { onThemeChange } from '~platform/app-events'

applyThemeMode(getUserThemeMode())

onThemeChange(() => applyThemeMode(getUserThemeMode()))

export {}
