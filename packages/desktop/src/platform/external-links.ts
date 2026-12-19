import { openUrl } from '@tauri-apps/plugin-opener'
import toast from 'react-hot-toast'
import i18n from '~app/i18n'

export function installExternalLinkInterceptor() {
  const openExternal = (event: MouseEvent) => {
    if (event.defaultPrevented || event.button > 1 || !(event.target instanceof Element)) return
    const link = event.target.closest<HTMLAnchorElement>('a[href]')
    if (!link || !/^https?:$/.test(link.protocol) || link.origin === location.origin) return
    event.preventDefault()
    void openUrl(link.href).catch(() => toast.error(i18n.t('Could not open link')))
  }
  document.addEventListener('click', openExternal)
  document.addEventListener('auxclick', openExternal)
}
