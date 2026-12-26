import type { Bytes } from '../codec/pixels.ts'
export type Asset = { file: string; bytes: number; sha256: string }
export type Folder = 'collection' | 'chamber' | 'mind' | 'arena' | 'sound'
export async function hashBytes(data: Bytes) {
  if (!globalThis.crypto?.subtle) throw new Error('Integrity checks need HTTPS or localhost.')
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data)), (v) =>
    v.toString(16).padStart(2, '0'),
  ).join('')
}

export async function checked(folder: Folder, file: string, expected: string, size?: number) {
  if (!/^[a-z\d][\w-]*\.[a-z\d]+$/.test(file) || !/^[a-f\d]{64}$/.test(expected))
    throw new Error('Invalid collection record.')
  const response = await fetch(`/${folder}/${file}`)
  if (!response.ok) throw new Error('This collection file is unavailable.')
  const data = new Uint8Array(await response.arrayBuffer())
  if ((size !== undefined && size !== data.length) || (await hashBytes(data)) !== expected)
    throw new Error('The collection file did not pass its integrity check.')
  return data
}
export function readFile(folder: Folder, item: Asset) {
  return checked(folder, item.file, item.sha256, item.bytes)
}
export async function indexFile(folder: Folder, file: string, digest: string): Promise<unknown> {
  return JSON.parse(new TextDecoder().decode(await checked(folder, file, digest)))
}
