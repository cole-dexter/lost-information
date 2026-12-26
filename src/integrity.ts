import type { Bytes } from './codec/pixels.ts'

export const COLLECTION_SHA = '4bb7337b6cbadd82875873c6e0390a54da0654f6ae48e1a01ed985b45c962e05'
export const LANGUAGE_SHA = '8dfc3addb7067d923e614d2dc77124e6fc889b5826bfb3c8669f6b5cc0eaffe5'
export const JPEG_SHA = {
  enc: '24d4177f1c4963e2058b107189249651c61fdef125570e79b1dfb63c8bb49326',
  dec: 'a7c4b12169817e779ff4af137981393ae924944e167ad1bd95747c9199162d3e',
}

export async function hashBytes(data: Bytes) {
  if (!globalThis.crypto?.subtle) throw new Error('Integrity checks need HTTPS or localhost.')
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data)), (v) =>
    v.toString(16).padStart(2, '0'),
  ).join('')
}

// Preserve the first five rooms' local HTTP fallback for rendered RGB.
// All downloaded files, including those from that edition, require a digest.
export async function checkPixels(data: Bytes, expected: string) {
  if (!globalThis.isSecureContext && !globalThis.crypto?.subtle) return
  if ((await hashBytes(data)) !== expected) throw new Error('Unexpected RGB values.')
}

export async function publicFile(url: string, expected: string, size?: number) {
  if (!/^[a-f\d]{64}$/.test(expected)) throw new Error('Invalid digest.')
  // Outside a secure context SubtleCrypto may be absent. Request integrity
  // still checks the exact response body on browsers with fetch SRI support.
  const webCrypto = !!globalThis.crypto?.subtle
  if (!webCrypto && !('integrity' in Request.prototype))
    throw new Error('This browser cannot verify the collection.')
  const integrity = webCrypto
    ? undefined
    : 'sha256-' +
      btoa(expected.replace(/../g, (pair) => String.fromCharCode(Number.parseInt(pair, 16))))
  const response = await fetch(url, {
    credentials: 'omit',
    mode: 'same-origin',
    redirect: 'error',
    integrity,
  })
  if (!response.ok) throw new Error('This collection file is unavailable. Reconnect and try again.')
  const data = new Uint8Array(await response.arrayBuffer())
  if (
    (size !== undefined && size !== data.length) ||
    (webCrypto && (await hashBytes(data)) !== expected)
  )
    throw new Error('The collection file did not pass its integrity check.')
  return data
}
