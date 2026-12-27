import { useMemo, useState } from 'preact/hooks'
import { bytes, Icon } from '../ui/common.tsx'
import { Inspect, Photo, useLens } from '../ui/Inspect.tsx'
import { Sculpture } from '../ui/Sculpture.tsx'
import { Choices, Decision, Heading, Select, Waiting } from '../wings/elements.tsx'
import type { ExhibitProps } from '../wings/Room.tsx'
import { useResource } from '../wings/resource.ts'
import { Guess } from './Guess.tsx'
import { details, Guide } from './Guide.tsx'
import { chamberRecords, openVault, type Records, seeds } from './records.ts'
import './chamber.css'

const modes = [
  ['compare', 'Compare'],
  ['difference', 'Difference'],
  ['object', 'Sculpture'],
] as const
const seedNames = seeds.map((seed, i) => [i, `Seed ${seed}`] as const)
const subjects = [
  [0, 'Orange tabby'],
  [1, 'Blue morpho'],
] as const

function ChamberTrial({ records, motion }: { records: Records; motion: boolean }) {
  const [subject, select] = useState(0)
  const item = records.items[subject]
  const vault = useMemo(() => openVault(item), [item])
  const [level, setLevel] = useState(0)
  const [[a, b], choose] = useState([0, 1])
  const [revealed, reveal] = useState(false)
  const [detail, mark] = useState(0)
  const [mode, setMode] = useState<(typeof modes)[number][0]>('compare')
  const [paired, pair] = useState(true)
  const [folded, fold] = useState(false)
  const lens = useLens(false)
  const stage = item.stages[level]
  const { condition, width } = stage
  const last = item.stages.length - 1
  const task = useMemo(
    () => () => vault.open(level, a, b, revealed),
    [level, a, b, revealed, vault],
  )
  const { data: proof, error, retry } = useResource(task)
  function selectStage(n: number) {
    if (n === level) return
    setLevel(n)
    reveal(false)
  }
  function switchTo(i: number) {
    if (i === subject) return
    // Preserve the photograph buttons themselves so keyboard focus stays put.
    select(i)
    setLevel(0)
    reveal(false)
    mark(0)
    choose([0, 1])
    setMode('compare')
    pair(true)
    fold(false)
    lens.setZoom(1)
    lens.setReading(false)
    lens.setSplit(50)
    lens.setGain(6)
    lens.setFocus({ x: 0.5, y: 0.5 })
  }
  function zoom(i: number) {
    const [, x, y] = details[item.id][i]
    mark(i)
    lens.setFocus({ x: (x + 0.5) / 768, y: (y + 0.5) / 576 })
    lens.setZoom(8)
    lens.setReading(true)
    if (mode === 'object') setMode('compare')
  }
  function changeReveal() {
    setMode('compare')
    reveal(!revealed)
    pair(true)
  }
  const left = proof?.ref ? 'Original' : seedNames[a][1]
  const right = seedNames[b][1]
  return (
    <>
      <div class={`room-stage split-stage chamber-stage ${item.id}`}>
        <div class="rail">
          <Heading
            route="chamber"
            tag="Precomputed diffusion"
            title={
              <>
                The Reconstruction <br />
                <em>Chamber</em>
              </>
            }
          >
            Take pixels away. Two reconstructions use the same surviving evidence. Which little
            details would you trust?
          </Heading>
          <Choices label="Photograph" value={subject} options={subjects} onChange={switchTo} />
          <div class="retained">
            <div class="relic">
              {proof && (
                <Photo
                  frame={proof.grid}
                  label={`Retained ${width} by ${(3 * width) / 4} thumbnail`}
                />
              )}
            </div>
            <div>
              <p class="exhibit-label">
                Same PNG · {width} × {(3 * width) / 4}
              </p>
              <p class="lead-value">{bytes(condition.bytes)}</p>
              <p class="muted">4 more bytes per seed</p>
            </div>
          </div>
          <div class="retention">
            <Decision
              label="Retained width"
              formatted={`${width} pixels`}
              min={0}
              max={last}
              value={last - level}
              onChange={(v) => selectStage(last - v)}
            />
            <div class="spread">
              {item.stages
                .slice()
                .reverse()
                .map((s, i) => (
                  <button
                    type="button"
                    key={s.width}
                    class="step-choice"
                    aria-pressed={level === last - i}
                    onClick={() => selectStage(last - i)}
                  >
                    {s.width} px
                  </button>
                ))}
            </div>
          </div>
        </div>
        <div class="chamber-show">
          <Choices label="Reconstruction view" options={modes} value={mode} onChange={setMode} />
          <div class="seed-row">
            {mode !== 'object' && (
              <>
                {revealed ? (
                  <span class={proof?.ref ? 'verified' : 'muted'}>
                    {proof?.ref && <Icon id="check" size={16} />}
                    Original
                  </span>
                ) : (
                  <Select
                    label="Left"
                    value={a}
                    options={seedNames}
                    onChange={(v) => choose([v, v === b ? a : b])}
                  />
                )}
                <button
                  class="round"
                  type="button"
                  aria-label={revealed ? 'Switch to other seed' : 'Swap seeds'}
                  onClick={() => choose([b, a])}
                >
                  <Icon id="swap" />
                </button>
              </>
            )}
            <Select
              label={mode === 'object' ? 'Object' : 'Right'}
              value={b}
              options={seedNames}
              onChange={(v) => choose([v === a ? b : a, v])}
            />
            {mode === 'object' && (
              <button
                type="button"
                class="underlined"
                aria-pressed={folded}
                onClick={() => fold(!folded)}
              >
                {folded ? 'Show reconstruction' : 'Fold to packet'}
              </button>
            )}
          </div>
          <div class={`chamber-pictures ${mode === 'compare' && paired ? 'two-up' : ''}`}>
            {proof ? (
              mode === 'object' ? (
                <div class="object-view">
                  <Sculpture
                    image={proof.two.frame}
                    butterfly={false}
                    subject={`The ${right} reconstruction of the ${subjects[subject][1].toLowerCase()} from a ${width}-pixel-wide thumbnail`}
                    motion={motion}
                    payload={proof.two.wire.length}
                    packed={folded}
                  />
                  <p class="caption">
                    {right} · {bytes(proof.two.wire.length)} sent ·{' '}
                    {folded ? 'size illustrates packet cost' : 'precomputed reconstruction'}
                  </p>
                </div>
              ) : (
                <Inspect
                  left={proof.ref ?? proof.one.frame}
                  right={proof.two.frame}
                  leftLabel={left}
                  rightLabel={right}
                  lens={lens}
                  paired={paired}
                  setPaired={pair}
                  differenceMode={mode === 'difference'}
                />
              )
            ) : (
              <Waiting label="Checking conditions and packets…" error={error} retry={retry} />
            )}
          </div>
          <div class="crop-list">
            <span class="exhibit-label">Find</span>
            {details[item.id].map(([name], i) => (
              <button type="button" class="text-action" key={name} onClick={() => zoom(i)}>
                <Icon id="loupe" size={14} />
                {name}
              </button>
            ))}
          </div>
          <p class="muted" role="status">
            {proof
              ? `${mode === 'object' ? right : `${left} and ${right}`} · condition ${condition.sha256.slice(0, 12)}…`
              : ''}
          </p>
        </div>
        <div class="rail">
          <div class="reveal-switch">
            <button class="primary" type="button" onClick={changeReveal}>
              <Icon id={revealed ? 'swap' : 'loupe'} size={18} />
              {revealed ? 'Hide original' : 'Reveal original'}
            </button>
            <p class="muted">
              {revealed
                ? 'The reference is a separate file. Select a seed on the right to test it.'
                : 'Pick a detail first. The model never sees the full photograph during this reconstruction.'}
            </p>
          </div>
        </div>
      </div>
      <Guess
        key={subject}
        specimen={item}
        records={records}
        vault={vault}
        detail={detail}
        change={zoom}
        proof={proof}
        reveal={changeReveal}
        revealed={revealed}
        trial={`${level}-${a}-${b}-${detail}`}
      />
      {proof && (
        <Guide proof={proof} records={records} specimen={item} stage={stage} detail={detail} />
      )}
    </>
  )
}
export default function Chamber({ motion }: ExhibitProps) {
  const { data, error, retry } = useResource(chamberRecords)
  if (!data)
    return <Waiting label="Opening the reconstruction chamber…" error={error} retry={retry} />
  return <ChamberTrial records={data} motion={motion} />
}
