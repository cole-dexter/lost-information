import { useMemo, useState } from 'preact/hooks'
import { bytes, Icon } from '../ui/common.tsx'
import { Choices, Decision, Heading, Select, Waiting } from '../wings/elements.tsx'
import type { ExhibitProps } from '../wings/Room.tsx'
import { Spatial } from '../wings/Spatial.tsx'
import { hex, printable, Shared } from './Bytes.tsx'
import type { Coder } from './coding.ts'
import { useEngine } from './engine.ts'
import { LENGTHS, type Pattern, type Plan, type Study } from './limits.ts'
import { Recipe } from './Recipe.tsx'
import { type Axis, strands } from './ribbons.ts'
import { Shuffle } from './Shuffle.tsx'
import { TrialDetail, Trials, trialNames } from './Trials.tsx'
import './limits.css'

const sources = [
  ['pulse', 'Repeat'],
  ['grammar', 'Grammar'],
  ['mixed', 'Noisy grammar'],
  ['uniform', 'Seeded bytes'],
  ['fresh', 'Secure random'],
] as const
const descriptions: Record<Pattern, string> = {
  pulse:
    'Repeat “wing ” from eight seeded offsets. Some messages are identical. A short rule can explain every byte.',
  grammar: 'Choose nouns and verbs from small lists. The frame repeats while the words can change.',
  mixed:
    'Replace grammar bytes with seeded values. Raising the chance keeps earlier replacements and adds new ones.',
  uniform:
    'Read one byte per step from xorshift32. These samples are reproducible and unsuitable for security. Below, try giving the receiver the rule.',
  fresh:
    'Draw eight new messages using the browser’s cryptographically secure random generator. No fixed seed or network request.',
}
const dimensions = [
  ['bytes', 'Byte value'],
  ['context', 'Pair surprise'],
  ['mlp', 'Network surprise'],
  ['transformer', 'Transformer surprise'],
] as const
const sizes = LENGTHS.map((n) => [n, bytes(n)] as const)

function Sequence({
  study,
  axis,
  setAxis,
  index,
  cursor,
  motion,
  onPoint,
  seek,
  pick,
}: {
  study: Study
  axis: Axis
  setAxis: (value: Axis) => void
  index: number
  cursor: number
  motion: boolean
  onPoint: (i: number) => void
  seek: (i: number) => void
  pick: (i: number) => void
}) {
  const scene = useMemo(() => strands(study, index, axis, cursor), [study, index, axis, cursor])
  const { input, seed, replaced, packets } = study.trials[index]
  const { length, pattern } = study.plan
  const header =
    axis === 'bytes'
      ? `0x${hex(input[cursor])}`
      : `${(-Math.log2(packets[axis].probabilities[cursor])).toFixed(2)} bits`
  return (
    <figure class="strands">
      <div class="spread">
        <Select label="Radius" value={axis} onChange={setAxis} options={dimensions} />
        <Select label="Strand" value={index} onChange={pick} options={trialNames(study.trials)} />
      </div>
      <Spatial
        scene={scene}
        label="sample strands"
        motion={motion}
        onPick={onPoint}
        description={`Eight helical strands. Sample ${index + 1} is highlighted with ${length} positions. Radius encodes ${axis === 'bytes' ? 'byte value' : 'surprisal'}.`}
      />
      <Decision
        label={`Byte ${cursor + 1} of ${length}`}
        formatted={header}
        value={cursor + 1}
        min={1}
        max={length}
        onChange={(n) => seek(n - 1)}
      />
      <figcaption>
        One strand per sample. Position advances along a spiral. Radius increases with{' '}
        {axis === 'bytes' ? 'byte value (0–255)' : 'surprisal (0–16 bits)'}.{' '}
        <strong class="amber">{seed ? `Seed ${seed}` : `Draw ${index + 1}`}</strong> is gold.
        {pattern === 'mixed'
          ? ` ${replaced} positions were replaced, including any chance matches.`
          : ''}
      </figcaption>
    </figure>
  )
}

export default function Limits({ motion }: ExhibitProps) {
  const [plan, change] = useState<Plan>({ pattern: 'grammar', length: 192, noise: 50 })
  const { pattern, length, noise } = plan
  const [axis, setAxis] = useState<Axis>('bytes')
  const [index, pick] = useState(0)
  const [position, seek] = useState(16)
  const [coder, method] = useState<Coder>('transformer')
  const cursor = Math.min(position, length - 1)
  const { output: study, error, retry, done } = useEngine('limits', plan)
  const selected = study?.trials[index]
  function choose(next: Pattern) {
    if (next !== pattern) change({ ...plan, pattern: next })
  }
  function onPoint(key: number) {
    pick(Math.floor(key / length))
    seek(key % length)
  }
  return (
    <>
      <div class="room-stage split-stage">
        <div class="rail">
          <Heading
            route="limits"
            tag="Live experiment"
            title={
              <>
                The Limits of <br />
                <em>Intelligence</em>
              </>
            }
          >
            A pattern can save hundreds of bits. How much noise does it take before the model’s
            expectations work against it?
          </Heading>
          <Choices label="Data source" value={pattern} options={sources} onChange={choose} />
          <div class="pattern-note">
            <p class="explain">{descriptions[pattern]}</p>
            {pattern === 'fresh' && (
              <button type="button" class="text-action" onClick={() => change({ ...plan })}>
                <Icon id="reset" />
                Draw eight new samples
              </button>
            )}
            {(pattern === 'grammar' || pattern === 'mixed') && (
              <Decision
                label="Replacement chance"
                formatted={pattern === 'grammar' ? '0%' : `${noise}%`}
                onChange={(n) => change({ ...plan, pattern: 'mixed', noise: n })}
                max={100}
                step={5}
                value={pattern === 'grammar' ? 0 : noise}
              />
            )}
          </div>
        </div>
        {study ? (
          <Sequence
            axis={axis}
            setAxis={setAxis}
            study={study}
            index={index}
            cursor={cursor}
            motion={motion}
            onPoint={onPoint}
            seek={seek}
            pick={pick}
          />
        ) : (
          <Waiting
            label={`Encoding and checking locally · ${done} of 8 samples`}
            error={error}
            retry={retry}
          />
        )}
        <div class="rail">
          <div class="spread">
            <span class="explain">Sample size</span>
            <Choices
              label="Sample size"
              value={length}
              onChange={(n) => change({ ...plan, length: n })}
              options={sizes}
            />
          </div>
          {selected && (
            <div class="specimen-string">
              <div class="spread">
                <span class="exhibit-label">
                  {selected.seed ? `Seed ${selected.seed}` : `Secure draw ${index + 1}`}
                </span>
                <span class="muted">First 64 bytes · ASCII</span>
              </div>
              <p class="mono">{printable(selected.input.slice(0, 64))}</p>
              <p class="muted">Dots include nonprinting bytes. Inspect exact values below.</p>
            </div>
          )}
        </div>
      </div>
      {study && (
        <>
          <Trials
            study={study}
            index={index}
            pick={pick}
            coder={coder}
            method={method}
            inspect={(noise) => {
              change({ pattern: 'mixed', length, noise })
              const slider = document.querySelector<HTMLElement>('.pattern-note input')
              slider?.focus({ preventScroll: true })
              slider?.scrollIntoView({ block: 'center' })
            }}
          />
          {pattern === 'uniform' && selected && <Recipe trial={selected} />}
          <Shuffle study={study} index={index} />
          <TrialDetail
            study={study}
            index={index}
            pick={pick}
            coder={coder}
            method={method}
            cursor={cursor}
            seek={seek}
          />
          <Shared extra />
          <section class="coda">
            <span class="eyebrow">At the exit</span>
            <h2>
              What can a shorter message <em>prove?</em>
            </h2>
            <p>
              A short code shows that a particular predictor or rule fits a particular message. Even
              a random draw can happen to fit. A lossless code that shortens some fixed-length
              inputs has to leave less room for others.
            </p>
            <p>
              Prediction can be useful without understanding. And a beautiful reconstruction can
              still be wrong. Think back to the butterfly. Which of its spots would you trust as
              evidence?
            </p>
            <a class="text-action" href="#chamber">
              Revisit the chamber <Icon id="upRight" size={16} />
            </a>
          </section>
        </>
      )}
    </>
  )
}
