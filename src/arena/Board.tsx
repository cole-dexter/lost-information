import type { ComponentChildren } from 'preact'
import { useMemo, useRef, useState } from 'preact/hooks'
import { MLP_HASH, TRANSFORMER_HASH } from '../mind/identity.ts'
import { bytes, fmt, Icon, saveJSON } from '../ui/common.tsx'
import {
  Actions,
  Choices,
  DataTable,
  Decision,
  Download,
  Fold,
  Section,
  Select,
} from '../wings/elements.tsx'
import { Spatial } from '../wings/Spatial.tsx'
import { COLLECTION_SHA } from '../wings/schema.ts'
import { colors } from '../wings/volume.ts'
import {
  arenaScene,
  batchComparisons,
  compare,
  type Match,
  type Medium,
  type Results,
} from './frontier.ts'
import { AUDIO_SHA, IMAGE_SHA } from './records.ts'

// Refer to the pinned collection by content. No private text or its digest is
// included in a cost report. Visitors can save reversible packets separately.
const dependencies = {
  image: { 'arena/images.json': IMAGE_SHA, 'collection/images.json': COLLECTION_SHA },
  audio: { 'sound/audio.json': AUDIO_SHA },
  text: { 'collection/predictor.bin': MLP_HASH, 'mind/transformer.bin': TRANSFORMER_HASH },
}

export type ArenaProps = { motion: boolean }
type Props = ArenaProps & {
  match: Match
  medium: Medium
  index: number
  pick: (i: number) => void
  children: ComponentChildren
  absolute?: boolean
  metric?: (v: boolean) => void
  source: string
}
const rounded = (n: number) =>
  n.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })
const buttons = { image: 'Inspect the pair', audio: 'Listen to the pair', text: 'Read the message' }
const axis = { image: 'Structure gap', audio: 'Spectral distance', text: 'Wrong bytes' }
const bills = [
  ['installed', 'Preinstalled'],
  ['include', 'Include weights'],
] as const

function Frontier({
  results,
  index,
  pick,
}: {
  results: Results
  index: number
  pick: (n: number) => void
}) {
  const { plotted, path, low, high, tallest } = results
  const x = (v: number) => 42 + v * 416,
    y = (v: number) => 196 - v * 161
  return (
    <div class="frontier-flat">
      <svg
        viewBox="0 0 500 248"
        role="img"
        aria-label="Two-dimensional rate and distortion projection. Exact measurements in the table."
      >
        {Array.from({ length: 5 }, (_, i) => (
          <g key={i}>
            <path d={`M42 ${y(i / 4)} H458`} stroke="#93c5e54f" strokeWidth={1} />
            <text x={36} y={y(i / 4) + 4} textAnchor="end">
              {rounded((i * tallest) / 4)}
            </text>
          </g>
        ))}
        {Array.from({ length: 5 }, (_, i) => (
          <g key={i}>
            <path d={`M${x(i / 4)} 35 V196`} stroke="#93c5e52a" strokeWidth={1} />
            <text x={x(i / 4)} y={224} textAnchor="middle">
              {fmt(Math.round(10 ** (low + (i * (high - low)) / 4)))}
            </text>
          </g>
        ))}
        <polyline
          points={path.map((i) => `${x(plotted[i].x)},${y(plotted[i].y)}`).join(' ')}
          stroke="#a4e5cf"
          strokeWidth={1.8}
          strokeDasharray="4 4"
          fill="none"
        />
        {plotted.map((p) => (
          <g key={p.index}>
            <circle
              cx={x(p.x)}
              cy={y(p.y)}
              r={p.index === index ? 6.5 : 4.5}
              fill={colors[p.color]}
            />
            {p.efficient && (
              <circle cx={x(p.x)} cy={y(p.y)} r="9" stroke={colors[p.color]} fill="none" />
            )}
          </g>
        ))}
        <text x={42} y={17}>
          Error
        </text>
        <text x={460} y={243} textAnchor="end">
          Bytes / item (log)
        </text>
      </svg>
      <fieldset aria-label="Select a point">
        {plotted.map((p) => (
          <button
            key={p.index}
            type="button"
            onClick={() => pick(p.index)}
            aria-pressed={p.index === index}
            style={{ color: colors[p.color] }}
          >
            {p.short}
          </button>
        ))}
      </fieldset>
    </div>
  )
}

export function Board({
  medium,
  match,
  motion,
  index,
  pick,
  children,
  absolute,
  metric,
  source,
}: Props) {
  const [budget, bill] = useState<'installed' | 'include'>('installed')
  const [log, setLog] = useState(3)
  const [view, show] = useState<'3d' | '2d'>('3d')
  const target = useRef<HTMLDivElement>(null)
  const count = budget === 'installed' ? null : 10 ** log
  const results = useMemo(() => compare(match, count), [match, count])
  const scene = useMemo(() => arenaScene(results, index), [results, index])
  const comparisons = batchComparisons(match, medium)
  const { plotted, path } = results,
    row = plotted[index]
  const units =
    count === null
      ? 'wire alone'
      : `one decoder per ${fmt(count)} ${count === 1 ? 'item' : 'items'}`
  function focusPair() {
    target.current?.focus({ preventScroll: true })
    target.current?.scrollIntoView({ block: 'start' })
  }
  return (
    <>
      <figure class="arena-figure">
        <div class="spread">
          {metric ? (
            <Select
              label="Error"
              value={absolute ? 'mae' : 'primary'}
              options={[
                ['primary', axis[medium]],
                ['mae', 'Mean absolute error'],
              ]}
              onChange={(s) => metric(s === 'mae')}
            />
          ) : (
            <span class="verified">
              <Icon id="check" />
              All four byte-exact
            </span>
          )}
          <Choices
            label="Frontier view"
            options={[
              ['3d', '3D'],
              ['2d', '2D'],
            ]}
            value={view}
            onChange={show}
          />
        </div>
        {view === '3d' ? (
          <Spatial
            scene={scene}
            motion={motion}
            label="compression arena"
            description="Cost rises to the right, error upward and shared model size toward the viewer at the starting angle. The table lists each point."
            onPick={pick}
          />
        ) : (
          <Frontier results={results} index={index} pick={pick} />
        )}
        <figcaption>
          {medium === 'text'
            ? 'Every decoder matched. The smallest total wins at zero error.'
            : 'Look for the lower left. The mint line connects the most efficient measured choices.'}{' '}
          Cost runs right on a log scale.{' '}
          {view === '3d' ? 'Larger shared models sit closer to you in the starting view. ' : ''}
          Error rises upward.
        </figcaption>
      </figure>
      <div class="rail">
        <div class="budget">
          <p class="exhibit-label">Shared decoder cost</p>
          <Choices label="Weight accounting" value={budget} options={bills} onChange={bill} />
          {count === null ? (
            <p class="muted">The receiver has every model. Only the packet travels.</p>
          ) : (
            <Decision
              label="Items per model"
              max={7}
              formatted={fmt(count)}
              value={log}
              onChange={setLog}
            />
          )}
        </div>
        <div class="entry-amount">
          <Select
            label="Selected point"
            options={plotted.map((p) => [p.index, p.name] as const)}
            value={index}
            onChange={pick}
          />
          <p class="lead-value">
            {rounded(row.amount)} <span>B/item</span>
          </p>
          <p class="muted">
            {bytes(row.wire)} wire · {bytes(row.weights)} shared.{' '}
            {row.efficient
              ? 'On the frontier.'
              : 'Another point needs no more data and has no greater error, improving at least one.'}
          </p>
          <button class="text-action" type="button" onClick={focusPair}>
            {row.pair < 0 ? 'Inspect lossless copy' : buttons[medium]}
            <Icon id="down" size={17} />
          </button>
        </div>
      </div>
      <div class="arena-pair" tabIndex={-1} ref={target}>
        {children}
      </div>
      <Section
        title={
          <>
            The <em>frontier</em>
          </>
        }
        tag="Every measured packet"
        aside={
          <span class="explain">
            {bytes(match.raw)} raw · {units}
          </span>
        }
      >
        <p class="explain">
          With this accounting, <strong>{path.map((i) => plotted[i].name).join(' · ')}</strong>{' '}
          {path.length === 1 ? 'is' : 'are'} on the frontier. To improve one of these points on
          either cost or error you must give something up. Only these measured settings compete.
        </p>
        <DataTable caption={<>Packet costs and distortion for {medium}</>}>
          <thead>
            <tr>
              <th scope="col">Select</th>
              <th scope="col">Wire B</th>
              <th scope="col">Frame B</th>
              <th scope="col">{match.unit}</th>
              <th scope="col">Shared B</th>
              <th scope="col">B/item</th>
              <th scope="col">{match.measure}</th>
              <th scope="col">Frontier</th>
            </tr>
          </thead>
          <tbody>
            {plotted.map((p) => (
              <tr key={p.name} class={index === p.index ? 'chosen' : ''}>
                <th scope="row">
                  <button
                    type="button"
                    aria-pressed={p.index === index}
                    style={{ color: colors[p.color] }}
                    onClick={() => pick(p.index)}
                  >
                    {p.name}
                  </button>
                </th>
                <td>{fmt(p.wire)}</td>
                <td>{fmt(p.header)}</td>
                <td>{p.rate.toFixed(3)}</td>
                <td>{fmt(p.weights)}</td>
                <td>{rounded(p.amount)}</td>
                <td>{p.error ? p.error.toFixed(4) : '0'}</td>
                <td>{p.efficient ? 'Yes' : '—'}</td>
              </tr>
            ))}
          </tbody>
        </DataTable>
        <small>
          Wire means the entire transmitted packet, including framing. Rate uses that actual size.
          B/item adds one shared model divided among the selected number of items when enabled.
          Display files and installed software are excluded.
        </small>
        <Actions>
          <Download
            onClick={() =>
              saveJSON(
                {
                  version: 1,
                  medium,
                  dependencies: dependencies[medium],
                  selected: index,
                  units:
                    'Wire, header, weights and amount in bytes. Rate uses wire alone. Amount includes a model share if enabled. Coordinates use log10 cost, linear error and linear weights, each normalized for this view.',
                  source,
                  raw: match.raw,
                  unit: match.unit,
                  error: match.measure,
                  itemsPerModel: count,
                  accounting: units,
                  points: plotted,
                  decoderComparisons: comparisons,
                },
                `arena-${medium}.json`,
              )
            }
          >
            Save measurements
          </Download>
          <button type="button" class="text-action" onClick={focusPair}>
            Show {row.name}
            <Icon id="upRight" size={16} />
          </button>
        </Actions>
        <Fold label="When do smaller packets pay for the decoder?">
          <p>
            Imagine sending different items with these same packet lengths each time. Send the model
            once. The first smaller batch is the first time the total packet savings strictly exceed
            the decoder bytes.{' '}
            {medium === 'text'
              ? 'Both methods reproduce every input byte.'
              : 'Quality may differ between the two methods.'}
          </p>
          <DataTable caption="Packet savings and the first batch that saves bytes including one model">
            <thead>
              <tr>
                <th scope="col">Model</th>
                <th scope="col">Against</th>
                <th scope="col">Saved B/item</th>
                <th scope="col">Decoder B</th>
                <th scope="col">First smaller batch</th>
                {count && <th scope="col">Net B saved at {fmt(count)}</th>}
              </tr>
            </thead>
            <tbody>
              {comparisons.map((p) => (
                <tr key={p.model}>
                  <th scope="row">{p.model}</th>
                  <td>{p.baseline}</td>
                  <td>{fmt(p.saving)}</td>
                  <td>{fmt(p.weights)}</td>
                  <td>{p.firstSmallerAt ? fmt(p.firstSmallerAt) : 'Never'}</td>
                  {count && <td>{fmt(p.saving * count - p.weights)}</td>}
                </tr>
              ))}
            </tbody>
          </DataTable>
          <p>
            Negative savings mean extra bytes. If the packet is already as large or larger, sharing
            the weights more widely cannot make the total smaller.{' '}
            {count
              ? 'Net savings subtract one decoder from the batch savings.'
              : 'Select Include weights above to see the net savings for a batch.'}
          </p>
        </Fold>
        <Fold label="Why charge for a shared decoder?">
          <p>
            Imagine two museums exchanging{' '}
            {medium === 'image' ? 'photographs' : medium === 'audio' ? 'recordings' : 'messages'}.
            Both know how to run each decoder. If the second already has the right weights, it only
            needs each new packet. Otherwise the first must send the weights once.
          </p>
          <p>
            Here the receiver uses one fixed model at one setting for every item in a batch. Average
            cost equals packet bytes plus shared bytes divided by batch size. Changing model
            families or installing several image qualities would require additional weights. These
            totals describe a hypothetical transfer.
          </p>
          <p>
            Conventional codecs use no separately distributed learned model here. All decoder
            implementations, tables built into software and hardware costs are outside this
            comparison. Display PNGs and WAVs let you inspect precomputed results without installing
            large third-party models.
          </p>
        </Fold>
      </Section>
    </>
  )
}
