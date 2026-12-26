import decodeUrl from '@jsquash/jpeg/codec/dec/mozjpeg_dec.wasm?url'
import encodeUrl from '@jsquash/jpeg/codec/enc/mozjpeg_enc.wasm?url'
import { initJpeg, type JpegSetting, jpegEncoder } from './jpeg.ts'
import { lossless, type Raster, type Result } from './pixels.ts'

type Request =
  | { mode: 'source'; source: Raster }
  | { mode: 'gzip'; id: number }
  | { mode: 'jpeg'; id: number; setting: JpegSetting }
export type Reply = { id: number; result: Result } | { id: number; error: string }

let source: Raster
let encodeJpeg: ReturnType<typeof jpegEncoder>
let loaded: Promise<unknown> | undefined

async function wasm(url: string) {
  const response = await fetch(url)
  if (!response.ok) throw new Error('JPEG codec unavailable offline')
  return new Uint8Array(await response.arrayBuffer())
}

async function run(request: Exclude<Request, { mode: 'source' }>) {
  if (request.mode === 'gzip') return lossless(source)
  if (typeof WebAssembly === 'undefined')
    throw new Error('JPEG needs WebAssembly. The other exhibits are available.')
  loaded ??= Promise.all([wasm(encodeUrl), wasm(decodeUrl)]).then(([enc, dec]) =>
    initJpeg(enc, dec),
  )
  await loaded
  return encodeJpeg(request.setting)
}

// Keep only the newest queued slider position while a job is active.
let busy = false
let pending: Exclude<Request, { mode: 'source' }> | undefined
async function processLatest() {
  if (busy) return
  busy = true
  while (pending) {
    const current = pending
    pending = undefined
    try {
      const result = await run(current)
      self.postMessage({ id: current.id, result } satisfies Reply, {
        transfer: [result.wire.buffer, result.decoded.rgb.buffer],
      })
    } catch (failure) {
      loaded = undefined
      const error = failure instanceof Error ? failure.message : 'Image processing failed'
      self.postMessage({ id: current.id, error } satisfies Reply)
    }
  }
  busy = false
}

self.onmessage = ({ data }: MessageEvent<Request>) => {
  if (data.mode === 'source') {
    source = data.source
    encodeJpeg = jpegEncoder(source)
  } else {
    pending = data
    void processLatest()
  }
}
