import { getDefaultStore } from 'jotai'
import { invoke } from '@tauri-apps/api/core'
import toast from 'react-hot-toast'
import i18n from '~app/i18n'
import { chatFamily, clearAllInOneInputAtom } from '~app/state'
import { selectDesktopBot } from '~app/bots'
import {
  activeAllInOneAtom,
  allInOnePairsAtom,
  currentSessionNameAtom,
  DEFAULT_PAIR_CONFIG,
  initializeAllInOneAtom,
} from '~app/atoms/all-in-one'
import { desktopSessions, sessionPages } from '~app/session-host'
import { getUserConfig } from '~services/user-config'
import type { ChatMessageModel } from '~types'
import type { Layout } from '~app/consts'
import { storage } from './platform/storage'

type Messages = Record<number, ChatMessageModel[]>
export type Session = {
  id: string
  kind: 'group' | 'single'
  title: string
  renamed?: boolean
  created: number
  updated: number
  bots: number[]
  layout: Layout
  pinned?: boolean
  archived?: boolean
  messages: Messages
}
export type Summary = Omit<Session, 'messages'> & { count: number; preview: string }
type Result = { items: Summary[]; total: number }
const store = getDefaultStore()
const key = (id: string) => 'desktop:chat:' + id
const pending = new Map<string, Promise<void>>()
const active = new Map<string, Session>()
const timers = new Map<string, ReturnType<typeof setTimeout>>()
const mounted = new Map<string, Set<number>>()
const background = new Map<string, () => void>()
const event = 'desktop-sessions-updated'
export function observe(listener: () => void) {
  window.addEventListener(event, listener)
  return () => window.removeEventListener(event, listener)
}
const notify = () => window.dispatchEvent(new Event(event))
export const draftPage = (scope: string) => 'desktop:draft:' + scope
export const pageFor = (scope: string) => store.get(sessionPages)[scope] || draftPage(scope)
export const activeId = (scope: string) => active.get(pageFor(scope))?.id
export function scopeFor(path: string) {
  const index = /^\/chat\/custom\/(\d+)/.exec(path)?.[1]
  return index ? 'single:' + index : 'group:' + store.get(activeAllInOneAtom)
}
export function findSessions(query: string, archived: boolean, names: string[], limit: number) {
  return invoke<Result>('storage', { area: 'local', operation: { op: 'sessions', query, archived, names, limit } })
}

function titleOf(messages: Messages) {
  for (const list of Object.values(messages)) {
    const text = list.find((m) => m.author === 'user' && m.text?.trim())?.text
    if (text) return Array.from(text.trim().replace(/\s+/g, ' ')).slice(0, 80).join('')
  }
  return i18n.t('New chat')
}

function persist(doc: Session) {
  clearTimeout(timers.get(doc.id))
  timers.delete(doc.id)
  const previous = pending.get(doc.id) ?? Promise.resolve()
  // The second write contains the latest complete document, even after a failed write.
  const snapshot = { ...doc, messages: { ...doc.messages }, bots: [...doc.bots] }
  const write = () => storage.local.set({ [key(doc.id)]: snapshot })
  const job = previous.then(write, write)
  pending.set(doc.id, job)
  const done = () => {
    if (pending.get(doc.id) === job) pending.delete(doc.id)
  }
  job.then(
    () => {
      done()
      notify()
    },
    () => {
      done()
      toast.error(i18n.t('Session save failed'))
    },
  )
  return job
}

function clean(list: ChatMessageModel[]) {
  return list.map(({ images, attachments, audioFiles, videoFiles, pdfFiles, ...message }) => message)
}

// Subscribe to the underlying atoms, including while a stream completes in the
// background. Opening a session never triggers a save or changes its timestamp.
export function watch(scope: string, page: string, index: number) {
  const subscription = page + ':' + index
  background.get(subscription)?.()
  background.delete(subscription)
  const atom = chatFamily({ index, page })
  let last = store.get(atom)
  selectDesktopBot(index, last.bot)
  const members = mounted.get(page) ?? new Set<number>()
  members.add(index)
  mounted.set(page, members)
  let detached = false
  const stop = store.sub(atom, () => {
    const state = store.get(atom)
    const finished = !!last.generatingMessageId && !state.generatingMessageId
    const changed = last.messages !== state.messages
    last = state
    if (finished && detached) {
      background.delete(subscription)
      stop()
    }
    if (!changed && !finished) return
    let doc = active.get(page)
    if (!state.messages.length) return
    const group = scope.startsWith('group:')
    const config = store.get(allInOnePairsAtom)[scope.slice(6)] || DEFAULT_PAIR_CONFIG
    const now = Date.now()
    const first = !doc
    if (!doc) {
      doc = {
        id: crypto.randomUUID(),
        kind: group ? 'group' : 'single',
        created: now,
        updated: now,
        title: '',
        layout: group ? config.layout : 'single',
        bots: group ? [...members] : [index],
        messages: {},
      }
      active.set(page, doc)
    }
    doc.updated = now
    if (!doc.bots.includes(index)) doc.bots.push(index)
    if (group && !detached) {
      doc.layout = config.layout
      doc.bots = Array.from(new Set([...members, ...doc.bots]))
    }
    doc.messages[index] = clean(state.messages)
    if (!doc.title) doc.title = titleOf(doc.messages)
    if (first || !state.generatingMessageId) void persist(doc)
    else if (!timers.has(doc.id))
      timers.set(
        doc.id,
        setTimeout(() => {
          void persist(doc)
        }, 750),
      )
    if (detached && finished && page !== pageFor(scope)) release(page)
  })
  return () => {
    members.delete(index)
    detached = true
    if (!store.get(atom).generatingMessageId) stop()
    else background.set(subscription, stop)
    const doc = active.get(page)
    if (doc && timers.has(doc.id)) void persist(doc)
  }
}

function release(page: string) {
  const doc = active.get(page)
  const bots = new Set([...(mounted.get(page) ?? []), ...(doc?.bots ?? [])])
  if ([...bots].some((index) => store.get(chatFamily({ index, page })).generatingMessageId)) return
  for (const index of bots) chatFamily.remove({ index, page })
  active.delete(page)
  mounted.delete(page)
}

function activate(scope: string, doc?: Session) {
  const old = pageFor(scope)
  const page = 'desktop:' + crypto.randomUUID()
  if (doc) {
    active.set(page, doc)
    for (const index of doc.bots) {
      const messages = doc.messages[index] || []
      if (!messages.length) continue
      const atom = chatFamily({ index, page })
      store.get(atom).bot.resumeSession({ messages })
      store.set(atom, (draft) => {
        draft.messages = messages
        draft.conversationId = doc.id
      })
    }
  }
  store.set(currentSessionNameAtom, doc?.title)
  store.set(clearAllInOneInputAtom)
  store.set(sessionPages, (prev) => ({ ...prev, [scope]: page }))
  release(old)
  window.location.hash = scope.startsWith('single:') ? '#/chat/custom/' + scope.slice(7) : '#/'
  notify()
}

export function start(scope: string) {
  activate(scope)
}

// An optional AI title may arrive after the user moved on or renamed the chat.
export function bindTitle() {
  const currentPage = () => pageFor(scopeFor(location.hash.slice(1)))
  const page = currentPage()
  const doc = active.get(page)
  if (!doc || doc.renamed) return
  return (name: string) => {
    if (!name.trim() || active.get(page) !== doc || doc.renamed || currentPage() !== page) return false
    doc.title = name.trim()
    void persist(doc)
    return true
  }
}

export async function read(id: string): Promise<Session> {
  const live = [...active.values()].find((s) => s.id === id)
  if (live) return live
  await pending.get(id)
  const record = (await storage.local.get(key(id)))[key(id)]
  if (!record) throw new Error(i18n.t('No sessions found.'))
  return record
}

export async function resume(id: string) {
  const doc = await read(id)
  const cfg = await getUserConfig()
  const unavailable = doc.bots.filter((i) => !cfg.customApiConfigs?.[i]?.enabled)
  if (unavailable.length) throw new Error(i18n.t('Enable the original bots to resume'))
  const live = [...active.entries()].find(([, s]) => s.id === id)
  const liveScope =
    live &&
    (live[0].startsWith('desktop:draft:')
      ? live[0].slice('desktop:draft:'.length)
      : Object.keys(store.get(sessionPages)).find((scope) => pageFor(scope) === live[0]))
  if (liveScope && pageFor(liveScope) === live?.[0]) {
    if (doc.kind === 'group') {
      if (store.get(activeAllInOneAtom) !== liveScope.slice(6)) store.set(clearAllInOneInputAtom)
      store.set(activeAllInOneAtom, liveScope.slice(6))
    }
    store.set(currentSessionNameAtom, doc.title)
    window.location.hash = doc.kind === 'single' ? '#/chat/custom/' + doc.bots[0] : '#/'
    return
  }
  if (live) throw new Error(i18n.t('Response in progress'))
  const scope = doc.kind === 'single' ? 'single:' + doc.bots[0] : 'group:default'
  if (doc.kind === 'group') {
    if (!desktopSessions?.initialized) {
      await store.set(initializeAllInOneAtom)
      if (desktopSessions) desktopSessions.initialized = true
    }
    store.set(activeAllInOneAtom, 'default')
    store.set(allInOnePairsAtom, (prev) => ({
      ...prev,
      default: { ...DEFAULT_PAIR_CONFIG, bots: doc.bots, layout: doc.layout },
    }))
  }
  activate(scope, doc)
}

export async function edit(id: string, changes: Partial<Pick<Session, 'title' | 'pinned' | 'archived'>>) {
  const doc = await read(id)
  const previous = { title: doc.title, renamed: doc.renamed, pinned: doc.pinned, archived: doc.archived }
  Object.assign(doc, changes)
  if (changes.title) doc.renamed = true
  try {
    await persist(doc)
  } catch (err) {
    Object.assign(doc, previous)
    throw err
  }
}

export async function remove(id: string) {
  for (const [page, doc] of active) {
    if (doc.id !== id) continue
    if (doc.bots.some((index) => store.get(chatFamily({ index, page })).generatingMessageId)) {
      throw new Error(i18n.t('Response in progress'))
    }
    clearTimeout(timers.get(id))
    timers.delete(id)
  }
  await pending.get(id)
  await storage.local.remove(key(id))
  for (const [page, doc] of active) {
    if (doc.id !== id) continue
    store.set(sessionPages, (pages) => {
      const next = { ...pages }
      for (const scope of Object.keys(next)) if (next[scope] === page) next[scope] = 'desktop:' + crypto.randomUUID()
      return next
    })
    if (page.startsWith('desktop:draft:')) {
      const scope = page.slice('desktop:draft:'.length)
      store.set(sessionPages, (prev) => ({ ...prev, [scope]: 'desktop:' + crypto.randomUUID() }))
    }
    release(page)
  }
  notify()
}

// Copy older history into stable desktop documents. Deterministic IDs make
// interrupted imports resumable. Keep source records for the old executable.
export async function importHistory() {
  const marker = 'desktop:history-imported:1'
  if ((await storage.local.get(marker))[marker]) return
  const keys = new Set(await storage.local.getKeys())
  const ids = new Set<string>()
  const covered = new Set<string>()
  const times = new Map<string, number>()
  const get = async (k: string) => (await storage.local.get(k))[k]
  const put = async (doc: Session) => {
    if (!doc.bots.length || !Object.values(doc.messages).some((m) => m.length)) return
    if (keys.has(key(doc.id)) || ids.has(doc.id)) return
    ids.add(doc.id)
    await storage.local.set({ [key(doc.id)]: doc })
  }
  function cover(index: number, list: ChatMessageModel[]) {
    if (list.length && list.every((m) => m.id)) covered.add(JSON.stringify([index, list.map((m) => m.id)]))
  }
  async function group(row: any) {
    if (!row || !(row.id || row.sessionUUID)) return
    const botIndices = row.botIndices ?? Object.keys(row.conversations || {}).map(Number)
    const messages: Messages = {}
    for (const index of botIndices) {
      const cid = row.conversationSnapshots?.[index]
      const items = cid
        ? ((await get('conv:msg:v2:' + index + ':' + cid)) ??
          (await get('conversation:' + index + ':' + cid + ':messages')))
        : row.conversations?.[index]
      if (Array.isArray(items)) {
        messages[index] = items
        cover(index, items)
      }
    }
    const layout = ['single', 'sixGrid', 'twoHorizon'].includes(row.layout)
      ? row.layout
      : [2, 3, 4].includes(Number(row.layout))
        ? Number(row.layout)
        : botIndices.length === 1
          ? 'single'
          : 2
    await put({
      id: 'group-' + (row.sessionUUID || row.id),
      kind: 'group',
      bots: botIndices,
      layout,
      created: row.createdAt || row.lastUpdated || 0,
      updated: row.lastUpdated || row.createdAt || 0,
      title: titleOf(messages),
      messages,
    })
  }
  for (const k of keys) {
    if (/^session:(snap|aio):v2:/.test(k)) await group(await get(k))
    const match = /^conversations:(\d+)$/.exec(k)
    if (match) for (const row of (await get(k)) || []) times.set(match[1] + ':' + row.id, row.createdAt)
  }
  for (const k of ['sessionSnapshots', 'allInOneSessions']) {
    if (keys.has(k)) for (const row of (await get(k)) || []) await group(row)
  }
  for (const k of keys) {
    const match = /^conversation:(\d+):(.+):messages$/.exec(k) || /^conv:msg:v2:(\d+):(.+)$/.exec(k)
    if (!match) continue
    const index = Number(match[1])
    const list = await get(k)
    if (!Array.isArray(list) || !list.length) continue
    if (covered.has(JSON.stringify([index, list.map((m) => m.id)]))) continue
    const id = index + ':' + match[2]
    const time = times.get(id) || 0
    const messages = { [index]: list }
    await put({
      id: 'single-' + id,
      kind: 'single',
      bots: [index],
      layout: 'single',
      created: time,
      updated: time,
      title: titleOf(messages),
      messages,
    })
  }
  await storage.local.set({ [marker]: true })
}
