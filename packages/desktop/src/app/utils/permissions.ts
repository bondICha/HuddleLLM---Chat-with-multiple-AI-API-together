// Matches the native HTTP capability. Only Chrome needs a per-origin prompt.
export async function requestHostPermissions(hosts: string[]) {
  return hosts.every((host) => /^https?:\/\//i.test(host))
}

export function requestHostPermission(host: string) {
  return requestHostPermissions([host])
}
