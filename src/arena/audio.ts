import type { Bytes } from '../codec/pixels.ts'

export const RATE = 48000,
  FRAMES = 142560,
  CHANNELS = 2,
  N = 1024,
  BINS = N / 2 + 1,
  WINDOWS = 96
export const DURATION = FRAMES / RATE
export type PCM = [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>]
const invalid = () => new Error('Unexpected audio format')

// Read the canonical replay WAV, with no browser decoding, resampling or normalization.
// Integer multiples of 1/32768 are represented exactly by Float32.
export function pcm(data: Bytes): PCM {
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength)
  if (
    data.length !== 44 + FRAMES * 4 ||
    v.getUint32(0) !== 0x52494646 ||
    v.getUint32(8) !== 0x57415645 ||
    v.getUint32(4, true) !== data.length - 8 ||
    v.getUint32(12) !== 0x666d7420 ||
    v.getUint32(16, true) !== 16 ||
    v.getUint16(20, true) !== 1 ||
    v.getUint16(22, true) !== CHANNELS ||
    v.getUint32(24, true) !== RATE ||
    v.getUint32(28, true) !== 4 * RATE ||
    v.getUint16(32, true) !== 4 ||
    v.getUint16(34, true) !== 16 ||
    v.getUint32(36) !== 0x64617461 ||
    v.getUint32(40, true) !== FRAMES * 4
  )
    throw invalid()
  const ear = (c: number) =>
    Float32Array.from({ length: FRAMES }, (_, i) => v.getInt16(44 + 4 * i + c * 2, true) / 32768)
  return [ear(0), ear(1)]
}

export function packetHeader(data: Bytes, kind: 'encodec' | 'opus' | 'flac', pair?: number) {
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength)
  if (data.length < 26) throw invalid()
  if (kind === 'encodec') {
    const books = data[8]
    if (
      v.getUint32(0) !== 0x4d454331 ||
      v.getUint32(4) !== FRAMES ||
      ![2, 4, 8, 16].includes(books) ||
      books * 1.5 !== pair ||
      data[9] !== 3 ||
      v.getUint16(10) !== 150 ||
      v.getUint16(12) !== 1 ||
      data.length !== 26 + (books * 150 * 3 * 10) / 8
    )
      throw invalid()
    for (let i = 14; i < 26; i += 4)
      if (!(v.getFloat32(i) > 0 && v.getFloat32(i) <= 1.001)) throw invalid()
    // Each last-chunk codebook ends with one all-zero 10-bit pad step.
    for (let k = 0; k < books; k++) {
      const pos = 26 * 8 + ((2 * books + k + 1) * 150 - 1) * 10
      for (let bit = pos; bit < pos + 10; bit++)
        if (data[bit >> 3] & (128 >> (bit % 8))) throw invalid()
    }
    return 26
  }
  if (kind === 'flac') {
    if (v.getUint32(0) !== 0x664c6143) throw invalid()
    let pos = 4
    while (pos + 4 <= data.length) {
      const block = v.getUint32(pos)
      pos += 4 + (block & 0xffffff)
      if (block >>> 31 && pos < data.length) return pos
    }
    throw invalid()
  }
  let pos = 0,
    partial = 0,
    payload = 0,
    count = 0
  while (pos < data.length) {
    if (pos + 27 > data.length || v.getUint32(pos) !== 0x4f676753 || data[pos + 4] !== 0)
      throw invalid()
    const segments = data[pos + 26]
    pos += 27
    if (pos + segments > data.length) throw invalid()
    let body = pos + segments
    for (let i = 0; i < segments; i++) {
      const n = data[pos + i]
      partial += n
      body += n
      if (n < 255) {
        if (count > 1) payload += partial
        else if (
          partial < 8 ||
          body > data.length ||
          new TextDecoder().decode(data.subarray(body - partial, body - partial + 8)) !==
            (count ? 'OpusTags' : 'OpusHead')
        )
          throw invalid()
        partial = 0
        count++
      }
    }
    pos = body
  }
  if (count < 3 || partial || pos !== data.length || !payload) throw invalid()
  return data.length - payload
}

const hann = Float64Array.from(
  { length: N },
  (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1)),
)
const gain = 2 / hann.reduce((a, b) => a + b, 0)
const reverse = Uint16Array.from({ length: N }, (_, i) => {
  let v = 0
  for (let j = 1; j < N; j *= 2) {
    v = v * 2 + (i & 1)
    i >>= 1
  }
  return v
})
const cos = Float64Array.from({ length: N / 2 }, (_, i) => Math.cos((-2 * Math.PI * i) / N))
const sin = Float64Array.from({ length: N / 2 }, (_, i) => Math.sin((-2 * Math.PI * i) / N))

/** Radix-2 FFT of the exact same 96 stereo Hann windows as the NumPy reference.
 * Each slice stores left then right, in increasing frequency through Nyquist. */
export function spectrum(stereo: PCM) {
  const re = new Float64Array(N),
    im = new Float64Array(N)
  const levels = new Float64Array(WINDOWS * BINS * CHANNELS)
  let offset = 0
  for (let w = 0; w < WINDOWS; w++) {
    const start = Math.floor((w * (FRAMES - N)) / (WINDOWS - 1))
    for (const ear of stereo) {
      im.fill(0)
      for (let i = 0; i < N; i++) re[reverse[i]] = ear[start + i] * hann[i]
      for (let half = 1; half < N; half *= 2) {
        const step = N / (half * 2)
        for (let i = 0; i < N; i += half * 2)
          for (let j = 0; j < half; j++) {
            const a = i + j,
              b = a + half,
              k = j * step
            const x = cos[k] * re[b] - sin[k] * im[b],
              y = sin[k] * re[b] + cos[k] * im[b]
            re[b] = re[a] - x
            im[b] = im[a] - y
            re[a] += x
            im[a] += y
          }
      }
      for (let i = 0; i < BINS; i++)
        levels[offset++] = 20 * Math.log10(Math.max(10 ** -4.5, gain * Math.hypot(re[i], im[i])))
    }
  }
  return levels
}
export const analyze = (data: Bytes) => {
  const samples = pcm(data)
  return { samples, spectrum: spectrum(samples) }
}
export type Tape = ReturnType<typeof analyze>

export function scores(source: Tape, output: Tape) {
  let power = 0,
    error = 0,
    abs = 0,
    difference = 0
  for (let channel = 0; channel < CHANNELS; channel++)
    for (let i = 0; i < FRAMES; i++) {
      const v = source.samples[channel][i],
        d = v - output.samples[channel][i]
      power += v * v
      error += d * d
      abs += Math.abs(d)
    }
  for (let i = 0; i < source.spectrum.length; i++)
    difference += (source.spectrum[i] - output.spectrum[i]) ** 2
  return {
    mae: (32768 * abs) / (CHANNELS * FRAMES),
    snr: error ? 10 * Math.log10(power / error) : null,
    lsd: Math.sqrt(difference / source.spectrum.length),
    exact: error === 0,
  }
}
