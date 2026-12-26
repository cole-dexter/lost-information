import { publicFile } from '../integrity.ts'

export { hashBytes } from '../integrity.ts'
export type Asset = { file: string; bytes: number; sha256: string }
export type Folder = 'collection' | 'chamber' | 'mind' | 'arena' | 'sound'
export async function checked(folder: Folder, file: string, expected: string, size?: number) {
  if (!/^[a-z\d][\w-]*\.[a-z\d]+$/.test(file)) throw new Error('Invalid collection record.')
  return publicFile(`/${folder}/${file}`, expected, size)
}
export function readFile(folder: Folder, item: Asset) {
  return checked(folder, item.file, item.sha256, item.bytes)
}
export async function indexFile(folder: Folder, file: string, digest: string): Promise<unknown> {
  return JSON.parse(new TextDecoder().decode(await checked(folder, file, digest)))
}
