import { save } from '@tauri-apps/plugin-dialog'
import { writeFile } from '@tauri-apps/plugin-fs'

export async function saveBlobViaHost(blob: Blob, fileName: string) {
  const path = await save({ defaultPath: fileName })
  if (path === null) return
  await writeFile(path, blob.stream())
}
