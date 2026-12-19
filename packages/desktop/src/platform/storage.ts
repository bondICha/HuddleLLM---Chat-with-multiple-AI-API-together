import { invoke } from '@tauri-apps/api/core'

type Area = 'local' | 'sync'
// Chrome storage accepts arbitrary JSON and callers narrow the value for each key.
type Items = Record<string, any>
type Changes = Record<string, { oldValue?: unknown; newValue?: unknown }>
type Listener = (changes: Changes, area: Area) => void
const listeners = new Set<Listener>()

class StorageArea {
  constructor(private readonly area: Area) {}

  private run<T>(operation: object) {
    return invoke<T>('storage', { area: this.area, operation })
  }

  async get(keys?: string | string[] | Items | null): Promise<Items> {
    const defaults = keys && typeof keys === 'object' && !Array.isArray(keys) ? keys : undefined
    const wanted = defaults ? Object.keys(defaults) : typeof keys === 'string' ? [keys] : keys ?? null
    const stored = await this.run<Items>({ op: 'get', keys: wanted })
    return { ...defaults, ...stored }
  }

  getKeys() {
    return this.run<string[]>({ op: 'keys' })
  }

  getBytesInUse() {
    return this.run<number>({ op: 'size' })
  }

  async set(items: Items) {
    await this.run<void>({ op: 'set', items })
    this.notify(Object.fromEntries(Object.entries(items).map(([key, newValue]) => [key, { newValue }])))
  }

  async remove(keys: string | string[]) {
    const list = Array.isArray(keys) ? keys : [keys]
    await this.run<void>({ op: 'remove', keys: list })
    this.notify(Object.fromEntries(list.map((key) => [key, {}])))
  }

  clear() {
    return this.run<void>({ op: 'clear' })
  }

  // The migration progress view observes writes in this window. Avoid broadcasting
  // full chat records and credentials to every popup on each write.
  private notify(changes: Changes) {
    for (const listener of listeners) listener(changes, this.area)
  }
}

export const storage = {
  local: new StorageArea('local'),
  sync: new StorageArea('sync'),
  replaceBackup(local: Items, sync: Items) {
    return invoke<void>('replace_backup', { local, sync })
  },
  onChanged: {
    addListener: (listener: Listener) => listeners.add(listener),
    removeListener: (listener: Listener) => { listeners.delete(listener) },
  },
}
