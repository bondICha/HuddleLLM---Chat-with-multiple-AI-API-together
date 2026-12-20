import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation } from '@tanstack/react-router'
import { useAtomValue } from 'jotai'
import toast from 'react-hot-toast'
import dayjs from 'dayjs'
import {
  ArchiveBoxIcon,
  ArrowDownTrayIcon,
  ArrowUturnLeftIcon,
  BookmarkIcon,
  CheckIcon,
  ChevronRightIcon,
  ViewColumnsIcon,
  ClipboardDocumentIcon,
  MagnifyingGlassIcon,
  PencilIcon,
  PencilSquareIcon,
  TrashIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline'
import { registerSessions, sessionPages } from '~app/session-host'
import { activeAllInOneAtom } from '~app/atoms/all-in-one'
import { getUserConfig } from '~services/user-config'
import ConfirmDialog from '~app/components/ConfirmDialog'
import { downloadBlob, formatConversationAsMarkdown } from '~app/pages/HistoryPage/format'
import {
  activeId,
  bindTitle,
  edit,
  findSessions,
  importHistory,
  observe,
  read,
  remove,
  resume,
  scopeFor,
  start,
  watch,
  type Session,
  type Summary,
} from './session-store'
import './sessions.scss'

function useResults(query = '', archived = false, limit = 16) {
  const [names, setNames] = useState<string[]>([])
  const [result, setResult] = useState<{ items: Summary[]; total: number }>({ items: [], total: 0 })
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState(false)
  const [revision, setRevision] = useState(0)
  const refresh = useCallback(() => setRevision((x) => x + 1), [])
  useEffect(() => observe(refresh), [refresh])
  useEffect(() => {
    let cancelled = false
    setBusy(true)
    const timer = setTimeout(
      async () => {
        try {
          const cfg = await getUserConfig()
          const labels = (cfg.customApiConfigs || []).map((bot, i) => bot.name || 'Bot ' + (i + 1))
          if (cancelled) return
          const data = await findSessions(query, archived, labels, limit)
          if (!cancelled) {
            setNames(labels)
            setResult(data)
            setError(false)
          }
        } catch {
          if (!cancelled) setError(true)
        } finally {
          if (!cancelled) setBusy(false)
        }
      },
      query ? 220 : 50,
    )
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [query, archived, limit, revision])
  return { ...result, names, busy, error, refresh, revision }
}

const fail = (error: unknown) => toast.error(String(error instanceof Error ? error.message : error))
const botName = (names: string[], i: number) => names[i] || 'Bot ' + (i + 1)
const search = () => {
  window.location.hash = '#/history'
  window.dispatchEvent(new Event('focus-chat-search'))
}

const railPreference = 'huddlellm.sessionsCollapsed'
function Sidebar() {
  const { t } = useTranslation()
  const [narrow] = useState(() => window.matchMedia('(max-width: 1099px)'))
  const [overlay, setOverlay] = useState(narrow.matches)
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(railPreference) === 'true')
  const [drawerOpen, setDrawerOpen] = useState(false)
  const compact = overlay ? !drawerOpen : collapsed
  const toggle = useRef<HTMLButtonElement>(null)
  const label = t(compact ? 'Show sessions' : 'Hide sessions')
  const close = () => setDrawerOpen(false)
  const toggleSessions = () => {
    if (overlay) setDrawerOpen(!drawerOpen)
    else {
      localStorage.setItem(railPreference, String(!collapsed))
      setCollapsed(!collapsed)
    }
  }
  useEffect(() => {
    const resize = () => {
      setOverlay(narrow.matches)
      setDrawerOpen(false)
    }
    narrow.addEventListener('change', resize)
    return () => narrow.removeEventListener('change', resize)
  }, [narrow])
  const path = useLocation().pathname
  useAtomValue(sessionPages)
  useAtomValue(activeAllInOneAtom)
  const [limit, setLimit] = useState(40)
  const { items, total, error, busy, names, refresh } = useResults('', false, limit)
  const scope = scopeFor(path)
  const current = activeId(scope)
  const openSearch = () => {
    close()
    search()
  }
  const create = () => {
    close()
    start(scope)
  }
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (drawerOpen && e.key === 'Escape' && !e.isComposing) {
        close()
        toggle.current?.focus()
        return
      }
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.isComposing) return
      if (e.key.toLowerCase() === 'k') {
        e.preventDefault()
        openSearch()
      }
      if (e.shiftKey && e.key.toLowerCase() === 'o') {
        e.preventDefault()
        create()
      }
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  })
  let previous = ''
  return (
    <aside className={'session-column text-primary-text' + (overlay ? ' overlay' : '')} aria-label={t('Sessions')}>
      {drawerOpen && <div className="rail-backdrop" onClick={close} />}
      <section className={'session-rail bg-primary-background' + (compact ? ' compact' : '')}>
        <header>
          {!compact && <h2>{t('Sessions')}</h2>}
          <button
            ref={toggle}
            className="rail-toggle"
            title={label}
            aria-label={label}
            aria-expanded={!compact}
            aria-controls="session-list"
            onClick={toggleSessions}
          >
            <ViewColumnsIcon />
          </button>
        </header>
        <button className="rail-action" onClick={create} title={t('New chat') + '  Ctrl+Shift+O'}>
          <PencilSquareIcon />
          {!compact && t('New chat')}
        </button>
        <button className="rail-action" onClick={openSearch} title={t('Search chats') + '  Ctrl+K'}>
          <MagnifyingGlassIcon />
          {!compact && (
            <>
              {t('Search chats')}
              <kbd>Ctrl K</kbd>
            </>
          )}
        </button>
        <div id="session-list" className="rail-list custom-scrollbar" hidden={compact}>
          {error && <button onClick={refresh}>{t('Retry')}</button>}
          {!busy && !error && !total && <p className="rail-empty">{t('Your chats will appear here')}</p>}
          {items.map((s) => {
            const when = dayjs(s.updated)
            const group = s.pinned
              ? 'Pinned chats'
              : when.isSame(dayjs(), 'day')
                ? 'Today'
                : when.isSame(dayjs().subtract(1, 'day'), 'day')
                  ? 'Yesterday'
                  : 'Earlier chats'
            const label = group !== previous
            previous = group
            return (
              <div key={s.id}>
                {label && <h3>{t(group)}</h3>}
                <button
                  title={s.title}
                  aria-current={current === s.id && (path === '/' || path.startsWith('/chat/')) ? 'page' : undefined}
                  onClick={() => {
                    close()
                    void resume(s.id).catch(fail)
                  }}
                >
                  <span>{s.title}</span>
                  <small>{s.bots.map((i) => botName(names, i)).join(' · ')}</small>
                </button>
              </div>
            )
          })}
          {total > items.length && (
            <button disabled={busy} onClick={() => setLimit((n) => n + 40)}>
              {t('Show more chats')} <ChevronRightIcon />
            </button>
          )}
        </div>
      </section>
    </aside>
  )
}

function Highlight({ text, query }: { text: string; query: string }) {
  const pos = query ? text.toLocaleLowerCase().indexOf(query.toLocaleLowerCase()) : -1
  return pos < 0 ? (
    <>{text}</>
  ) : (
    <>
      {text.slice(0, pos)}
      <mark>{text.slice(pos, pos + query.length)}</mark>
      {text.slice(pos + query.length)}
    </>
  )
}

function Detail({
  doc,
  names,
  query,
  onDelete,
}: {
  doc: Session
  names: string[]
  query: string
  onDelete: () => void
}) {
  const { t } = useTranslation()
  const [renaming, setRenaming] = useState(false)
  const [title, setTitle] = useState(doc.title)
  const [confirm, setConfirm] = useState(false)
  const body = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const target = body.current?.querySelector('mark')
    if (target) target.scrollIntoView({ block: 'center' })
    else if (body.current) body.current.scrollTop = 0
  }, [doc.id, query])
  function markdown() {
    return (
      '# ' +
      doc.title +
      '\n\n' +
      doc.bots.map((i) => formatConversationAsMarkdown(doc.messages[i] || [], botName(names, i))).join('\n\n---\n\n')
    )
  }
  async function download(kind: 'json' | 'md') {
    const data = kind === 'md' ? markdown() : JSON.stringify(doc, null, 2)
    await downloadBlob(
      new Blob([data], { type: kind === 'md' ? 'text/markdown' : 'application/json' }),
      (doc.title.replace(/[<>:"/\\|?*\x00-\x1F]/g, '_').slice(0, 80) || 'chat') + '.' + kind,
    )
  }
  const change = (fields: Parameters<typeof edit>[1]) => edit(doc.id, fields).catch(fail)
  return (
    <section className="session-detail">
      <div className="detail-heading">
        {renaming ? (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (title.trim())
                void edit(doc.id, { title: title.trim() })
                  .then(() => setRenaming(false))
                  .catch(fail)
            }}
          >
            <input
              autoFocus
              maxLength={160}
              aria-label={t('Rename chat')}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setRenaming(false)
              }}
            />
            <button title={t('Save')} disabled={!title.trim()}>
              <CheckIcon />
            </button>
            <button type="button" title={t('Cancel')} onClick={() => setRenaming(false)}>
              <XMarkIcon />
            </button>
          </form>
        ) : (
          <h2>{doc.title}</h2>
        )}
        <div className="session-actions">
          <button
            title={t('Rename chat')}
            onClick={() => {
              setTitle(doc.title)
              setRenaming(true)
            }}
          >
            <PencilIcon />
          </button>
          <button
            title={t(doc.pinned ? 'Unpin chat' : 'Pin chat')}
            aria-pressed={!!doc.pinned}
            onClick={() => change({ pinned: !doc.pinned })}
          >
            <BookmarkIcon />
          </button>
          <button
            title={t(doc.archived ? 'Unarchive chat' : 'Archive chat')}
            onClick={() => change({ archived: !doc.archived })}
          >
            {doc.archived ? <ArrowUturnLeftIcon /> : <ArchiveBoxIcon />}
          </button>
          <button
            title={t('Copy')}
            onClick={() =>
              void navigator.clipboard
                .writeText(markdown())
                .then(() => toast.success(t('Copied!')))
                .catch(fail)
            }
          >
            <ClipboardDocumentIcon />
          </button>
          <button title="Markdown" onClick={() => void download('md').catch(fail)}>
            <ArrowDownTrayIcon /> MD
          </button>
          <button title="JSON" onClick={() => void download('json').catch(fail)}>
            JSON
          </button>
          <button title={t('Delete chat')} onClick={() => setConfirm(true)}>
            <TrashIcon />
          </button>
        </div>
      </div>
      <div ref={body} className="message-list custom-scrollbar">
        {doc.bots.map((i) => (
          <div key={i}>
            {(doc.messages[i] || []).map((m, j) => (
              <div className={m.author === 'user' ? 'from-user' : 'from-bot'} key={m.id || j}>
                <strong>{m.author === 'user' ? t('You') : botName(names, i)}</strong>
                <p>
                  <Highlight text={m.text || ''} query={query} />
                </p>
              </div>
            ))}
          </div>
        ))}
      </div>
      <div className="session-footer">
        <button className="continue-chat" onClick={() => void resume(doc.id).catch(fail)}>
          {t('Continue chat')}
          <ChevronRightIcon />
        </button>
      </div>
      {confirm && (
        <ConfirmDialog
          open
          message={t('Confirm delete chat', { title: doc.title })}
          confirmText={t('Delete chat')}
          onCancel={() => setConfirm(false)}
          onConfirm={() => void remove(doc.id).then(onDelete).catch(fail)}
        />
      )}
    </section>
  )
}

function History() {
  const { t } = useTranslation()
  const [query, setQuery] = useState('')
  const [archive, setArchive] = useState(false)
  const [limit, setLimit] = useState(40)
  const [chosen, setChosen] = useState('')
  const [doc, setDoc] = useState<Session>()
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const { items, total, busy, error, names, refresh, revision } = useResults(query, archive, limit)
  const id = items.find((s) => s.id === chosen)?.id ?? items[0]?.id
  useEffect(() => {
    const focus = () => {
      input.current?.focus()
      input.current?.select()
    }
    focus()
    window.addEventListener('focus-chat-search', focus)
    return () => window.removeEventListener('focus-chat-search', focus)
  }, [])
  useEffect(() => {
    let cancelled = false
    if (!id) {
      setDoc(undefined)
      return
    }
    void read(id)
      .then((data) => {
        if (!cancelled) setDoc({ ...data })
      })
      .catch(fail)
    return () => {
      cancelled = true
    }
  }, [id, revision])
  useEffect(() => {
    list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' })
  }, [id])
  return (
    <main className="session-browser bg-primary-background text-primary-text">
      <div className="session-search">
        <MagnifyingGlassIcon />
        <input
          type="search"
          ref={input}
          value={query}
          placeholder={t('Search all messages')}
          aria-label={t('Search chats')}
          onChange={(e) => {
            setQuery(e.target.value)
            setLimit(40)
            setChosen('')
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || busy) return
            if (e.key === 'Enter' && id) void resume(id).catch(fail)
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              const n = items.findIndex((s) => s.id === id) + (e.key === 'ArrowUp' ? -1 : 1)
              if (items[n]) setChosen(items[n].id)
            }
          }}
        />
        <button
          aria-pressed={archive}
          onClick={() => {
            setChosen('')
            setArchive(!archive)
            setLimit(40)
          }}
        >
          <ArchiveBoxIcon />
          {t('Archived chats')}
        </button>
      </div>
      <div className="session-columns">
        <div className="session-results custom-scrollbar" ref={list}>
          <h3 aria-live="polite">
            {busy ? t('Loading sessions...') : t(archive ? 'Archived chats' : 'All chats') + ' · ' + total}
          </h3>
          {error ? (
            <button onClick={refresh}>{t('Retry')}</button>
          ) : (
            <>
              {!busy && !total && <p>{t('No sessions found.')}</p>}
              <div role="listbox" aria-label={t('Search chats')}>
                {items.map((s) => (
                  <button
                    key={s.id}
                    role="option"
                    aria-selected={s.id === id}
                    onClick={() => setChosen(s.id)}
                    onDoubleClick={() => void resume(s.id).catch(fail)}
                  >
                    <strong>
                      {s.pinned && <BookmarkIcon />}
                      <Highlight text={s.title} query={query.trim()} />
                    </strong>
                    <p>
                      <Highlight text={s.preview} query={query.trim()} />
                    </p>
                    <small>
                      <span>{s.bots.map((i) => botName(names, i)).join(' · ')}</span>
                      {s.updated ? dayjs(s.updated).format('YY/MM/DD HH:mm') : ''}
                    </small>
                  </button>
                ))}
              </div>
              {items.length < total && <button onClick={() => setLimit((n) => n + 40)}>{t('Show more chats')}</button>}
            </>
          )}
        </div>
        {doc && doc.id === id && !error ? (
          <Detail key={id} doc={doc} names={names} query={query.trim()} onDelete={() => setChosen('')} />
        ) : (
          <div className="empty-chat">
            {!busy && !error && (
              <button className="continue-chat" onClick={() => start(scopeFor('/'))}>
                <PencilSquareIcon />
                {t('New chat')}
              </button>
            )}
          </div>
        )}
      </div>
    </main>
  )
}

export async function installSessions() {
  if (!location.hash.startsWith('#/btw')) await importHistory()
  registerSessions({ Sidebar, History, watch, start, bindTitle, initialized: false })
}
