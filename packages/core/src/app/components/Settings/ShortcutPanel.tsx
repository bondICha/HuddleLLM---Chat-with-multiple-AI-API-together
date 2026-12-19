import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import Button from '~app/components/Button'
import KDB from '~app/components/Settings/KDB'
import { getShortcuts, openShortcutSettings } from '~platform/shortcuts'

function ShortcutPanel() {
  const [shortcuts, setShortcuts] = useState<{ title: string; shortcut?: string }[]>([])
  const { t } = useTranslation()

  useEffect(() => {
    void getShortcuts().then(setShortcuts)
  }, [])

  return (
    <div className="flex flex-col gap-2">
      <p className="font-bold text-lg">{t(openShortcutSettings ? 'Shortcut to open this app' : 'Shortcuts')}</p>
      <div className="flex flex-wrap gap-4 items-center">
        {shortcuts.map(({ title, shortcut }) => (
          <div key={title} className="flex gap-2 items-center text-sm">
            {title && <span>{t(title)}</span>}
            {shortcut && <KDB text={shortcut} />}
          </div>
        ))}
        {openShortcutSettings && (
          <Button text={t('Change shortcut')} size="small" onClick={openShortcutSettings} />
        )}
      </div>
    </div>
  )
}

export default ShortcutPanel
