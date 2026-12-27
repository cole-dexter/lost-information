import type { Bytes } from './pixels.ts'
import type { Predict } from './predictor.ts'

export const HEADER = 8
export const MAX_MESSAGE = 512
const HALF = 2 ** 31,
  QUARTER = 2 ** 30,
  TOP = 2 ** 32 - 1,
  MAGIC = { mlp: 0x4d4c4131, transformer: 0x4d545231, context: 0x4d4b5431 }
export type ArithmeticModel = keyof typeof MAGIC

/** Inclusive endpoints. Bit offsets omit the header and end before termination.
 * One middle-half decision can be deferred across several inputs. */
export type CodingStep = {
  low: number
  high: number
  narrowLow: number
  narrowHigh: number
  nextLow: number
  nextHigh: number
  written: number
  deferred: number
}

/** Integer inclusive interval. Encoders and decoders perform the very same
 * renormalizations, including the middle-half (underflow) case. */
class Interval {
  low = 0
  high = TOP
  narrowLow = 0
  narrowHigh = TOP
  update(cdf: Uint32Array, byte: number, shift: (offset: number) => void) {
    const width = this.high - this.low + 1
    this.high = this.low + Math.floor((width * cdf[byte + 1]) / cdf[256]) - 1
    this.low += Math.floor((width * cdf[byte]) / cdf[256])
    this.narrowLow = this.low
    this.narrowHigh = this.high
    while (true) {
      let offset: number
      if (this.high < HALF) offset = 0
      else if (this.low >= HALF) offset = HALF
      else if (this.low >= QUARTER && this.high < 3 * QUARTER) offset = QUARTER
      else break
      shift(offset)
      this.low = 2 * (this.low - offset)
      this.high = 2 * (this.high - offset) + 1
    }
  }
}

export function compressText(
  input: Bytes,
  predict: Predict,
  model: ArithmeticModel = 'mlp',
  steps?: CodingStep[],
) {
  if (input.length > MAX_MESSAGE) throw new Error('Message too long')
  const data: number[] = []
  let bits = 0,
    deferred = 0
  const interval = new Interval()
  function write(bit: number) {
    if (bits % 8 === 0) data.push(0)
    data[data.length - 1] |= bit << (7 - (bits % 8))
    bits++
  }
  function emit(bit: number) {
    write(bit)
    while (deferred > 0) {
      write(1 - bit)
      deferred--
    }
  }
  const shift = (offset: number) => {
    if (offset === QUARTER) deferred++
    else emit(offset === 0 ? 0 : 1)
  }
  const probabilities: number[] = []
  let ideal = 0
  for (let i = 0; i < input.length; i++) {
    const cdf = predict(input, i)
    const b = input[i]
    const p = (cdf[b + 1] - cdf[b]) / cdf[256]
    probabilities.push(p)
    ideal -= Math.log2(p)
    const { low, high } = interval
    interval.update(cdf, b, shift)
    steps?.push({
      low,
      high,
      narrowLow: interval.narrowLow,
      narrowHigh: interval.narrowHigh,
      nextLow: interval.low,
      nextHigh: interval.high,
      written: bits,
      deferred,
    })
  }
  deferred++
  emit(interval.low < QUARTER ? 0 : 1)
  const wire = new Uint8Array(HEADER + data.length)
  const header = new DataView(wire.buffer)
  header.setUint32(0, MAGIC[model])
  header.setUint32(4, input.length)
  wire.set(data, HEADER)
  return { wire, probabilities, ideal, bits }
}

export function expandText(wire: Bytes, predict: Predict, model: ArithmeticModel = 'mlp') {
  const header = new DataView(wire.buffer, wire.byteOffset, wire.byteLength)
  if (
    wire.length <= HEADER ||
    header.getUint32(0) !== MAGIC[model] ||
    header.getUint32(4) > MAX_MESSAGE
  )
    throw new Error('Invalid arithmetic stream')
  const output = new Uint8Array(header.getUint32(4))
  let bit = HEADER * 8,
    code = 0
  function read() {
    const value = (wire[Math.floor(bit / 8)] >>> (7 - (bit % 8))) & 1
    bit++
    return value
  }
  for (let i = 0; i < 32; i++) code = 2 * code + read()
  const interval = new Interval()
  const shift = (offset: number) => {
    code = 2 * (code - offset) + read()
  }
  for (let i = 0; i < output.length; i++) {
    // Only previously decoded symbols, the shared model and the packet are known.
    const cdf = predict(output, i)
    const width = interval.high - interval.low + 1
    const target = Math.floor(((code - interval.low + 1) * cdf[256] - 1) / width)
    let lo = 0,
      hi = 256
    while (hi - lo > 1) {
      const mid = (lo + hi) >>> 1
      if (cdf[mid] > target) hi = mid
      else lo = mid
    }
    output[i] = lo
    interval.update(cdf, lo, shift)
  }
  // The encoder emits two termination bits beyond the renormalization count.
  const expectedBits = bit - 32 + 2
  if (
    Math.ceil(expectedBits / 8) !== wire.length ||
    (wire[wire.length - 1] & ((1 << ((8 - (expectedBits % 8)) % 8)) - 1)) !== 0
  )
    throw new Error('Invalid arithmetic length or padding')
  return output
}
