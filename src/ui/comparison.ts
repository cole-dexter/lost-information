import { useMemo } from 'preact/hooks'
import { measure, type Raster, raster } from '../codec/pixels.ts'
import { loadCollection, loadReconstruction, readImage } from '../collection.ts'
import { useCodec, useJob } from './jobs.ts'
import type { ImageMode } from './Record.tsx'

export type Peer = 'reference' | 'jpeg' | 'learned' | 'condition' | number
type Controls = {
  mode: ImageMode
  source: Raster
  quality: number
  target: number
  useTarget: boolean
  index: number
  peer: Peer
  retry: number
}

function nearest(small: Raster) {
  const w = small.width * 4,
    h = small.height * 4
  const rgb = new Uint8Array(w * h * 3)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (Math.floor(y / 4) * small.width + Math.floor(x / 4)) * 3
      const j = 3 * (y * w + x)
      rgb[j] = small.rgb[i]
      rgb[j + 1] = small.rgb[i + 1]
      rgb[j + 2] = small.rgb[i + 2]
    }
  }
  return raster(w, h, rgb)
}

export function useComparison({
  mode,
  source,
  quality,
  target,
  useTarget,
  index,
  peer,
  retry,
}: Controls) {
  const generative = mode === 'generative'
  const neural = mode === 'learned' || generative
  const collection = useJob(neural ? loadCollection : undefined, retry)
  const data = collection.value
  const level = data?.learned.levels[index]
  const codec = useCodec(
    source,
    mode === 'lossless' ? 'gzip' : mode === 'lossy' || peer === 'jpeg' ? 'jpeg' : undefined,
    neural
      ? {
          target:
            generative && data
              ? data.diffusion.condition.bytes + data.diffusion.seedBytes
              : (level?.wire.bytes ?? target),
        }
      : useTarget
        ? { target }
        : { quality },
    retry,
  )
  const selected = useJob(
    useMemo(
      () =>
        data && neural
          ? async () => ({ ...(await loadReconstruction(data, source, mode, index)), index })
          : undefined,
      [mode, source, neural, index, data],
    ),
    retry,
  )
  const condition = useJob(
    useMemo(() => {
      if (!generative || !data) return
      return () => readImage(data.diffusion.condition, data.diffusion.width, data.diffusion.height)
    }, [data, generative]),
    retry,
  )
  const thumbnail = useMemo(
    () => (condition.value && peer === 'condition' ? nearest(condition.value) : undefined),
    [condition.value, peer],
  )
  const alternate = useJob(
    useMemo(() => {
      if (!data) return
      // The third learned level is the nearest of the three packets to this
      // specific 51,199-byte condition plus seed. Show its actual byte count.
      if (peer === 'learned')
        return async () => ({
          ...(await loadReconstruction(data, source, 'learned', 2)),
          label: `Learned · ${data.learned.levels[2].quality}`,
        })
      if (typeof peer !== 'number') return
      return async () => ({
        ...(await loadReconstruction(data, source, 'generative', peer)),
        label: `Seed ${data.diffusion.samples[peer].seed}`,
      })
    }, [data, peer, source]),
    retry,
  )
  // Labels follow the finished request, even during rapid seed and level changes.
  const readyIndex = selected.value?.index ?? index
  const shownLevel = data?.learned.levels[readyIndex]
  const sample = data?.diffusion.samples[readyIndex]
  const job = neural ? selected : codec
  const value = job.value
  const error = collection.error ?? job.error ?? condition.error
  const sideError = alternate.error ?? (peer === 'jpeg' ? codec.error : undefined)
  const left =
    peer === 'reference'
      ? source
      : peer === 'jpeg'
        ? codec.value?.decoded
        : peer === 'condition'
          ? thumbnail
          : alternate.value?.decoded
  const leftLabel =
    peer === 'reference'
      ? 'Source'
      : peer === 'jpeg'
        ? `JPEG · Q${codec.value?.quality ?? '…'}`
        : peer === 'condition'
          ? 'Thumbnail · nearest'
          : (alternate.value?.label ?? 'Comparing…')
  const rightLabel =
    mode === 'lossless'
      ? 'Decoded'
      : mode === 'lossy'
        ? `JPEG · Q${value?.quality}`
        : mode === 'learned'
          ? `Learned · ${shownLevel?.quality}`
          : `Seed ${sample?.seed}`
  const alternatePacket =
    peer === 'jpeg' ? codec.value : peer === 'learned' ? alternate.value : undefined
  const alternateLabel = peer === 'jpeg' ? 'JPEG achieved' : 'Learned packet'
  const peerBytes =
    peer === 'condition'
      ? data?.diffusion.condition.bytes
      : peer === 'reference'
        ? undefined
        : peer === 'jpeg'
          ? codec.value?.wire.length
          : alternate.value?.wire.length
  const peerMetrics = useMemo(
    () => (value && left && left !== source ? measure(left, value.decoded) : undefined),
    [value, left, source],
  )
  const busy =
    job.pending ||
    collection.pending ||
    alternate.pending ||
    condition.pending ||
    (peer === 'jpeg' && codec.pending)
  const total = value?.wire.length
  const pending = error
    ? 'Unavailable'
    : mode === 'lossy' || (peer === 'jpeg' && codec.pending)
      ? 'Encoding JPEG…'
      : neural
        ? 'Checking model output…'
        : 'Checking every pixel…'

  return {
    data,
    condition,
    shownLevel,
    alternatePacket,
    alternateLabel,
    peerMetrics,
    peerBytes,
    left,
    leftLabel,
    rightLabel,
    value,
    total,
    busy,
    pending,
    error,
    sideError,
  }
}
