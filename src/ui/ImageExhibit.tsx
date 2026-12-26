import { useMemo, useRef, useState } from 'preact/hooks'
import { importPhoto } from '../codec/import.ts'
import { measure, type Raster, raster } from '../codec/pixels.ts'
import { loadCollection, loadReconstruction, readImage } from '../collection.ts'
import { Alert, bytes, chapters, fmt, Icon, num, pct, type SymbolName } from './common.tsx'
import { Inspect } from './Inspect.tsx'
import { useCodec, useJob } from './jobs.ts'
import { fidelity, type ImageMode, RecordModal } from './Record.tsx'
import { Sculpture } from './Sculpture.tsx'
import { TourNav } from './Shell.tsx'
import './image.css'

const text = {
  lossless:
    'Gzip replaces repeated patterns with shorter instructions. Pack this photograph, then decode it and check every pixel.',
  lossy:
    'JPEG rounds away fine detail. Lower the quality and look at the veins or the white spots along the wing.',
  learned:
    'A neural encoder learned which patterns to keep. A shared decoder turns the stored numbers back into pixels, aiming for low squared error.',
  generative:
    'One thumbnail, three possible butterflies. Change the seed and watch where the model invents new spots and edges.',
}

const views = [
  ['sculpture', 'Sculpture', 'cube'],
  ['compare', 'Compare', 'split'],
  ['difference', 'Difference', 'sliders'],
] as const
type View = (typeof views)[number][0]
type Peer = 'reference' | 'jpeg' | 'condition' | number
export type LocalPhoto = { image: Raster; size: number }
type Props = {
  mode: ImageMode
  original: Raster
  local?: LocalPhoto
  onLocal: (value?: LocalPhoto) => void
  motion: boolean
}
const viewNames = ['Source', 'Packed', 'Decoded']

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

function StageButton({
  id,
  active,
  onClick,
  label,
}: {
  id: SymbolName
  active: boolean
  onClick: () => void
  label: string
}) {
  return (
    <button type="button" aria-pressed={active} onClick={onClick}>
      <Icon id={id} size={17} />
      {label}
    </button>
  )
}

function ImportButton({
  local,
  onLocal,
}: {
  local?: LocalPhoto
  onLocal: (value?: LocalPhoto) => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const upload = async (file: File) => {
    setError('')
    setBusy(true)
    try {
      const image = await importPhoto(file)
      onLocal({ image, size: file.size })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read the photo.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div class="import-box">
      <input
        type="file"
        ref={input}
        hidden
        accept="image/jpeg,image/png"
        aria-label="Choose local photo"
        onChange={(e) => {
          const file = e.currentTarget.files?.[0]
          e.currentTarget.value = ''
          if (file) void upload(file)
        }}
      />
      <button
        type="button"
        class="text-action"
        disabled={busy}
        onClick={() => {
          if (local) onLocal(undefined)
          else input.current?.click()
        }}
      >
        <Icon id={local ? 'reset' : 'upload'} size={16} />
        {busy ? 'Opening…' : local ? 'Restore butterfly' : 'Try a photo'}
      </button>
      {error && <Alert message={error} />}
    </div>
  )
}

export function ImageExhibit({ mode, original, local, onLocal, motion }: Props) {
  const neural = mode === 'learned' || mode === 'generative'
  const generative = mode === 'generative'
  const imported = neural ? undefined : local
  const source = imported?.image ?? original
  const number = chapters.findIndex((c) => c.id === mode)
  const chapter = chapters[number]
  const [view, setView] = useState<View>(mode === 'lossless' ? 'sculpture' : 'compare')
  const [phase, setPhase] = useState(mode === 'lossless' ? 0 : 2)
  const [paired, setPaired] = useState(generative)
  const [record, setRecord] = useState(false)
  const [quality, setQuality] = useState(8)
  const [target, setTarget] = useState(18000)
  const [useTarget, setUseTarget] = useState(false)
  const [index, setIndex] = useState(generative ? 0 : 1)
  const [peer, setPeer] = useState<Peer>('reference')
  const [retry, bump] = useState(0)
  const collection = useJob(neural ? loadCollection : undefined, retry)
  const data = collection.value
  const level = data?.learned.levels[index]
  const sample = data?.diffusion.samples[index]
  const codec = useCodec(
    source,
    mode === 'lossless' ? 'gzip' : mode === 'lossy' || peer === 'jpeg' ? 'jpeg' : undefined,
    mode === 'learned'
      ? { target: level?.wire.bytes ?? target }
      : useTarget
        ? { target }
        : { quality },
    retry,
  )
  const selected = useJob(
    useMemo(
      () => (data && neural ? () => loadReconstruction(data, source, mode, index) : undefined),
      [mode, source, neural, index, data],
    ),
    retry,
  )
  const alternate = useJob(
    useMemo(() => {
      if (!data) return
      if (typeof peer === 'number')
        return async () => (await loadReconstruction(data, source, 'generative', peer)).decoded
      if (peer === 'condition')
        return async () => nearest(await readImage(data.diffusion.condition, 192, 144))
      return undefined
    }, [data, peer, source]),
    retry,
  )
  const job = neural ? selected : codec
  const value = job.value
  const error = collection.error ?? job.error
  const sideError = alternate.error ?? (peer === 'jpeg' ? codec.error : undefined)
  const left =
    peer === 'reference' ? source : peer === 'jpeg' ? codec.value?.decoded : alternate.value
  const leftLabel =
    peer === 'reference'
      ? 'Source'
      : peer === 'jpeg'
        ? `JPEG · Q${codec.value?.quality ?? '…'}`
        : peer === 'condition'
          ? 'Thumbnail · nearest'
          : `Seed ${data?.diffusion.samples[peer].seed}`
  const rightLabel =
    mode === 'lossless'
      ? 'Decoded'
      : mode === 'lossy'
        ? `JPEG · Q${value?.quality}`
        : mode === 'learned'
          ? `Learned · ${level?.quality}`
          : `Seed ${sample?.seed}`
  const peerMetrics = useMemo(
    () => (value && left && left !== source ? measure(left, value.decoded) : undefined),
    [value, left, source],
  )
  const busy =
    job.pending || collection.pending || alternate.pending || (peer === 'jpeg' && codec.pending)
  const total = value?.wire.length
  const pending = error
    ? 'Unavailable'
    : mode === 'lossy'
      ? 'Encoding JPEG…'
      : neural
        ? 'Checking model output…'
        : 'Checking every pixel…'

  function chooseLevel(next: number) {
    if (next === peer) setPeer(index)
    setIndex(next)
    if (view === 'sculpture' && phase === 0) setPhase(2)
  }
  function chooseView(next: View) {
    setView(next)
    if (next === 'sculpture' && peer !== 'reference') setPeer('reference')
  }
  const current = phase === 0 || !value ? source : value.decoded

  return (
    <main id="main" class="station image-station">
      <div class="station-intro">
        <div class="eyebrow">
          <span>{num(number + 1)} / 05</span>
          <span class="line" />
          {chapter.name}
        </div>
        <h1 tabIndex={-1}>{chapter.title}</h1>
        <p>
          {imported && mode === 'lossy'
            ? 'Lower the JPEG quality and look for changes in fine textures, letters or edges in your photo.'
            : text[mode]}
        </p>
      </div>

      <div class="station-controls">
        {mode === 'lossless' && (
          <p class="raw-label">
            <span>
              Raw RGB · {source.width} × {source.height}
            </span>
            <strong>{bytes(source.rgb.length)}</strong>
          </p>
        )}
        {mode === 'lossy' && (
          <>
            <div class="control-line">
              <fieldset class="choice" aria-label="JPEG control">
                <button type="button" aria-pressed={!useTarget} onClick={() => setUseTarget(false)}>
                  Quality
                </button>
                <button type="button" aria-pressed={useTarget} onClick={() => setUseTarget(true)}>
                  Byte target
                </button>
              </fieldset>
              <span class="value">{useTarget ? bytes(target) : `${quality} / 100`}</span>
            </div>
            <input
              class="quality"
              type="range"
              min={useTarget ? 1000 : 1}
              max={useTarget ? 300000 : 100}
              step={useTarget ? 1000 : 1}
              aria-label={useTarget ? 'JPEG target in bytes' : 'JPEG quality'}
              value={useTarget ? target : quality}
              style={{
                '--level': `${useTarget ? (target - 1000) / 2990 : (quality - 1) / 0.99}%`,
              }}
              onInput={(e) => {
                if (useTarget) setTarget(e.currentTarget.valueAsNumber)
                else setQuality(e.currentTarget.valueAsNumber)
                if (view === 'sculpture') setPhase(1)
              }}
            />
            <p class="hint">
              {useTarget
                ? 'Nearest tested size. Some targets are out of reach.'
                : 'Higher settings usually preserve more detail.'}
            </p>
          </>
        )}
        {neural && (
          <>
            <div class="control-line">
              <span class="control-label">{generative ? 'Seed' : 'Codec level'}</span>
              <fieldset
                class="choice wide"
                aria-label={generative ? 'Generation seed' : 'Learned codec quality'}
              >
                {(generative ? [17, 83, 241] : [1, 4, 7]).map((q, i) => (
                  <button
                    type="button"
                    key={q}
                    aria-pressed={i === index}
                    onClick={() => chooseLevel(i)}
                  >
                    {q}
                  </button>
                ))}
              </fieldset>
            </div>
            {view !== 'sculpture' && data && (
              <label class="control-line compare-select">
                Compare with
                <select
                  aria-label="Compare with"
                  value={String(peer)}
                  onChange={(e) => {
                    const next = e.currentTarget.value
                    setPeer(
                      next === 'reference' || next === 'jpeg' || next === 'condition'
                        ? next
                        : Number(next),
                    )
                  }}
                >
                  <option value="reference">Source photograph</option>
                  {generative ? (
                    <>
                      <option value="condition">Thumbnail · 4×</option>
                      {data.diffusion.samples.map((s, i) =>
                        i === index ? null : (
                          <option key={s.seed} value={String(i)}>
                            Seed {s.seed}
                          </option>
                        ),
                      )}
                    </>
                  ) : (
                    <option value="jpeg">JPEG near this size</option>
                  )}
                </select>
              </label>
            )}
          </>
        )}
      </div>

      <section class="visual" aria-label="Image viewer" aria-busy={busy}>
        <fieldset class="view-tabs choice" aria-label="View">
          {views.map(([id, label, icon]) => (
            <StageButton
              key={id}
              id={icon}
              label={label}
              active={view === id}
              onClick={() => chooseView(id)}
            />
          ))}
        </fieldset>
        {error || sideError ? (
          <Alert message={error ?? sideError ?? 'Unavailable'} retry={() => bump((n) => n + 1)} />
        ) : view === 'sculpture' ? (
          <div class="object-view">
            <Sculpture
              image={current}
              hero={false}
              butterfly={!imported}
              motion={motion && !record}
              packed={phase === 1}
              payload={total}
            />
            <fieldset class="phase-line choice" aria-label="Compression stage">
              {viewNames.map((label, i) => (
                <button
                  type="button"
                  key={label}
                  aria-pressed={phase === i}
                  disabled={i > 0 && !value}
                  onClick={() => setPhase(i)}
                >
                  {i === 2 && generative ? 'Generated' : label}
                </button>
              ))}
            </fieldset>
            <p class="caption">
              {phase === 0
                ? 'Art view of the saved reference. Select Packed to collapse it.'
                : phase === 1
                  ? `Core scaled by the ${total ? bytes(total) : 'measured'} packet. Select ${generative ? 'Generated' : 'Decoded'} to expand.`
                  : 'Art view of the output. Compare shows the actual pixels.'}
            </p>
          </div>
        ) : left && value ? (
          <Inspect
            left={left}
            right={value.decoded}
            leftLabel={leftLabel}
            rightLabel={rightLabel}
            differenceMode={view === 'difference'}
            paired={paired}
            setPaired={setPaired}
          />
        ) : (
          <span class="loading" role="status">
            {pending}
          </span>
        )}
      </section>

      <div class="station-stats">
        <div class="packet-summary" aria-live="polite" aria-atomic="true" aria-busy={busy}>
          <div class="kicker">
            {neural ? 'Precomputed' : 'Live'} · {chapter.tag}
            {mode === 'lossy' && useTarget && value ? ` · Q${value.quality}` : ''}
          </div>
          <div class="packet-size">
            {value && total && !busy ? (
              <>
                <strong>
                  {fmt(total)} <small>B</small>
                </strong>
                <span>{pct(total, source.rgb.length)} of raw RGB</span>
              </>
            ) : (
              <span>{pending}</span>
            )}
          </div>
        </div>
        {value && (
          <>
            {mode === 'lossless' ? (
              <p class="success">
                <Icon id="check" size={17} />
                All {fmt(source.rgb.length)} RGB bytes match
              </p>
            ) : (
              <p class="fidelity">
                <span>
                  MAE <b>{value.metrics.mae.toFixed(2)}</b>
                </span>
                <span>
                  PSNR <b>{fidelity(value.metrics.psnr)}</b>
                </span>
              </p>
            )}
            {mode === 'learned' && level && (
              <p class="hint">
                Shared decoder tensors · {bytes(level.decoderTensorBytes)}
                <br />
                {peer === 'jpeg' && codec.value
                  ? `JPEG achieved ${bytes(codec.value.wire.length)} · MAE ${codec.value.metrics.mae.toFixed(2)}`
                  : 'The packet includes a 9-byte header.'}
              </p>
            )}
            {generative && data && (
              <p class="hint">
                192 × 144 PNG + 4-byte seed. Shared weights · {bytes(data.diffusion.weightsBytes)}.
                This is conditional generation, not an end-to-end codec.
              </p>
            )}
            {peerMetrics && (
              <p class="peer">
                {leftLabel} vs {rightLabel} · {fmt(peerMetrics.changed)} pixels differ.
              </p>
            )}
            <div class="tools-row">
              <button
                type="button"
                disabled={busy || !!sideError}
                class="text-action"
                onClick={() => setRecord(true)}
              >
                <Icon id="info" size={16} />
                Measurements
              </button>
              {!neural && <ImportButton local={local} onLocal={onLocal} />}
            </div>
          </>
        )}
        {!neural && (
          <p class="privacy">
            {imported
              ? 'Local photo · ' +
                source.width +
                ' × ' +
                source.height +
                '. The model exhibits use the butterfly.'
              : 'Photos stay on this device · JPEG or PNG up to 12 MiB.'}
          </p>
        )}
      </div>
      <TourNav route={mode} />
      {record && value && left && (
        <RecordModal
          source={source}
          result={value}
          index={index}
          mode={mode}
          collection={data}
          left={left}
          leftLabel={leftLabel}
          rightLabel={rightLabel}
          localSize={imported?.size}
          target={useTarget ? target : undefined}
          close={() => setRecord(false)}
        />
      )}
    </main>
  )
}
