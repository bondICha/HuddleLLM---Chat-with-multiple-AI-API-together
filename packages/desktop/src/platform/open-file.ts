import { open } from '@tauri-apps/plugin-dialog'
import { readFile } from '@tauri-apps/plugin-fs'
import mime from 'mime'

interface FileOptions {
  extensions?: string[]
}

async function pick(multiple: boolean, { extensions }: FileOptions = {}): Promise<File[]> {
  const selected = await open({
    multiple,
    filters: extensions?.length
      ? [{ name: extensions.join(', '), extensions: extensions.map((ext) => ext.replace(/^\./, '')) }]
      : undefined,
  })
  if (selected === null) return []
  const paths = Array.isArray(selected) ? selected : [selected]
  return Promise.all(paths.map(async (path) => {
    const bytes = await readFile(path)
    const name = path.split(/[\\/]/).pop()!
    return new File([bytes], name, { type: mime.getType(name) ?? '' })
  }))
}

export async function openFileViaHost(options?: FileOptions): Promise<File | null> {
  return (await pick(false, options))[0] ?? null
}

export function openFilesViaHost(options?: FileOptions) {
  return pick(true, options)
}
