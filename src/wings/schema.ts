import * as v from 'valibot'
import { parseCollection } from '../collection.ts'
import { indexFile } from './files.ts'
export const COLLECTION_SHA = '4bb7337b6cbadd82875873c6e0390a54da0654f6ae48e1a01ed985b45c962e05'
export const hash = v.pipe(v.string(), v.regex(/^[0-9a-f]{64}$/))
export const size = v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(512000000))
export const digest = v.strictObject({ bytes: size, sha256: hash })
export const asset = v.strictObject({
  ...digest.entries,
  file: v.pipe(v.string(), v.regex(/^[a-z\d][\w-]*\.[a-z\d]+$/)),
})
export const photo = v.strictObject({ ...asset.entries, rgbSha256: hash })
export const distortion = v.strictObject({
  changed: v.pipe(size, v.maxValue(768 * 576)),
  mae: v.pipe(v.number(), v.minValue(0), v.maxValue(255)),
  psnr: v.pipe(v.number(), v.minValue(0), v.maxValue(120)),
})
export async function modelRecords() {
  return parseCollection(await indexFile('collection', 'images.json', COLLECTION_SHA))
}
