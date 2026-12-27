import url from '@jsquash/jpeg/codec/dec/mozjpeg_dec.wasm?url'
import decode, { init } from '@jsquash/jpeg/decode.js'
import { type Bytes, fromImageData } from '../codec/pixels.ts'
import { JPEG_SHA, publicFile } from '../integrity.ts'

let pending: Promise<unknown> | undefined
async function initialize() {
  const codec = await publicFile(url, JPEG_SHA.dec)
  return init({ wasmBinary: codec.buffer })
}
export async function decodePacket(wire: Bytes) {
  pending ??= initialize().catch((e) => {
    pending = undefined
    throw e
  })
  await pending
  return fromImageData(await decode(wire.buffer))
}
