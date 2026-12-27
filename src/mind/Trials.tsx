import { useState } from 'preact/hooks'
import { Alert, bytes, fmt, Icon, saveJSON } from '../ui/common.tsx'
import { Actions, DataTable, Download, Fold, Section, Select } from '../wings/elements.tsx'
import { hex, hexText, named, printable, prob, Receipt, Tokens } from './Bytes.tsx'
import { CODERS, type Coder, cost, NAMES } from './coding.ts'
import { type Study, stats, type Trial } from './limits.ts'
import { Noise } from './Noise.tsx'
import { exportStudy, observations } from './ribbons.ts'

type Detail = {
  study: Study
  index: number
  pick: (i: number) => void
  coder: Coder
  method: (id: Coder) => void
}
const methods = CODERS.map((id) => [id, NAMES[id]] as const)
export function trialNames(trials: Trial[]) {
  return trials.map(({ seed }, i) => [i, seed === null ? `Draw ${i + 1}` : `Seed ${seed}`] as const)
}
export function Dump({ study }: { study: Study }) {
  const [failed, set] = useState(false)
  async function download() {
    set(false)
    try {
      saveJSON(await exportStudy(study), study.order ? 'eight-shuffled.json' : 'eight-trials.json')
    } catch {
      set(true)
    }
  }
  return (
    <>
      <Download onClick={download}>
        {study.order ? 'Save shuffled results' : 'Save all inputs, packets & measurements'}
      </Download>
      {failed && <Alert message="The export requires Web Crypto. Open on HTTPS or localhost." />}
    </>
  )
}

export function Trials({
  study,
  index,
  pick,
  coder,
  method,
  inspect,
}: Detail & { inspect: (noise: number) => void }) {
  const series = observations(study)
  const entropy = stats(study.trials.map((t) => t.entropy))
  const { length, pattern } = study.plan
  const best = Math.min(...series.map((s) => s.mean))
  const max = Math.ceil(1.05 * Math.max(length, ...series.map((s) => s.max)))
  const fixed = pattern !== 'fresh'
  return (
    <Section
      tag="Eight samples · 32 exact decodes"
      title={
        <>
          Does the packet <em>shrink?</em>
        </>
      }
      aside={
        <Select
          label="Highlight"
          value={index}
          onChange={pick}
          options={trialNames(study.trials)}
        />
      }
    >
      <div class="sample-label">
        <span class="explain">Whole packet · mean ± sample SD</span>
        <span class="explain">Shared weights excluded</span>
      </div>
      <fieldset class="distribution-plot" aria-label="Choose a coder for the packet inspection">
        {series.map((s) => (
          <button
            key={s.coder}
            type="button"
            aria-pressed={coder === s.coder}
            onClick={() => method(s.coder)}
          >
            <span class="coder-name">
              {NAMES[s.coder]}
              {s.mean === best && <small>Smallest mean</small>}
            </span>
            <span class="sample-plot" aria-hidden="true">
              <span class="sample-line" style={{ width: `${(100 * s.mean) / max}%` }} />
              <span class="sample-original" style={{ left: `${(100 * length) / max}%` }} />
              {s.values.map((n, i) => (
                <span
                  key={i}
                  class={index === i ? 'sample-dot picked' : 'sample-dot'}
                  style={{ top: `${15 + i * 10}%`, left: `${(100 * n) / max}%` }}
                />
              ))}
            </span>
            <span class="coder-summary">
              {s.mean.toFixed(2)} ± {s.sd.toFixed(2)} B
              <small>{bytes(s.values[index])} selected</small>
            </span>
          </button>
        ))}
      </fieldset>
      <p class="muted sample-key">
        All rows span 0–{bytes(max)}. A vertical line marks {bytes(length)} raw. Each dot is a full
        packet. The gold dot follows the selected {fixed ? 'seed' : 'draw'}. Choose a row to inspect
        that coder.
      </p>
      <div class="explanation-pair trial-commentary">
        <div>
          <span class="exhibit-label">Histogram estimate · H₀</span>
          <p class="lead-value">
            {entropy.mean.toFixed(2)} ± {entropy.sd.toFixed(2)} <span>bits/byte</span>
          </p>
          <p class="explain">
            Count how often each byte occurs in each sample, then average −log₂ of those frequencies
            over its bytes. This estimate ignores order and learns from the very bytes being
            measured.
          </p>
          <p class="explain">
            With {length} observations it cannot exceed{' '}
            {Math.log2(Math.min(256, length)).toFixed(2)} bits/byte, even for uniform random input.
            It excludes the cost of describing the histogram.
          </p>
        </div>
        <div>
          <span class="exhibit-label">Smallest observed mean packet</span>
          <p class="lead-value">
            {((best * 8) / length).toFixed(2)} <span>bits/byte</span>
          </p>
          <p class="explain">
            {series
              .filter((s) => s.mean === best)
              .map((s) => NAMES[s.coder])
              .join(' and ')}{' '}
            {best > length
              ? 'still used more bytes than the raw message.'
              : best === length
                ? 'matched the raw length.'
                : 'saved space on average.'}{' '}
            The fixed framing costs weigh especially heavily on short messages.
          </p>
          <p class="explain">
            SD describes variation across eight{' '}
            {fixed ? 'fixed samples, which may repeat' : 'fresh draws'}. These are small
            demonstrations. They cannot establish a universal limit, algorithmic randomness or
            understanding.
          </p>
        </div>
      </div>
      <Fold label="Every measured length and shared cost">
        <DataTable caption={<>Actual wire bytes for each sample, plus shared cost in bytes</>}>
          <thead>
            <tr>
              <th scope="col">{fixed ? 'Seed' : 'Draw'}</th>
              <th scope="col">H₀</th>
              {CODERS.map((id) => (
                <th scope="col" key={id}>
                  {NAMES[id]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {study.trials.map((trial, i) => (
              <tr key={i} class={i === index ? 'chosen' : ''}>
                <th scope="row">{trial.seed ?? i + 1}</th>
                <td>{trial.entropy.toFixed(3)}</td>
                {CODERS.map((id) => (
                  <td key={id}>{bytes(trial.packets[id].wire.length)}</td>
                ))}
              </tr>
            ))}
            <tr>
              <th scope="row">Shared</th>
              <td>—</td>
              {CODERS.map((id) => (
                <td key={id}>{bytes(cost[id])}</td>
              ))}
            </tr>
          </tbody>
        </DataTable>
        <p>
          All four receive exactly the same {fmt(length)} bytes per row. Every method starts fresh
          without the seed, the grammar or a histogram. H₀ is in bits per input byte. Shared weights
          are charged once per installed model.
        </p>
      </Fold>
      <Actions>
        <span class="verified">
          <Icon id="check" size={17} />
          All 32 packets matched their inputs
        </span>
        <Dump study={study} />
      </Actions>
      {(pattern === 'grammar' || pattern === 'mixed') && (
        <Noise length={length} coder={coder} method={method} inspect={inspect} />
      )}
    </Section>
  )
}

export function TrialDetail({
  study,
  index,
  pick,
  coder,
  method,
  cursor,
  seek,
}: Detail & { cursor: number; seek: (n: number) => void }) {
  const trial = study.trials[index]
  const { input } = trial
  const packet = trial.packets[coder]
  const base = Math.floor(cursor / 32) * 32
  return (
    <Section
      tag="Examine one packet"
      title={
        <>
          Where did the <em>bits</em> go?
        </>
      }
      aside={
        <Actions>
          <Select label="Sample" value={index} onChange={pick} options={trialNames(study.trials)} />
          <Select label="Coder" value={coder} onChange={method} options={methods} />
        </Actions>
      }
    >
      <div class="explanation-pair">
        <div class="window-bytes">
          <div class="spread">
            <button
              type="button"
              class="round"
              aria-label="Previous 32 bytes"
              disabled={!base}
              onClick={() => seek(base - 32)}
            >
              <Icon id="back" />
            </button>
            <span class="exhibit-label">
              {base + 1}–{base + 32} / {input.length}
            </span>
            <button
              type="button"
              class="round"
              aria-label="Next 32 bytes"
              disabled={base + 32 === input.length}
              onClick={() => seek(base + 32)}
            >
              <Icon id="arrow" />
            </button>
          </div>
          <Tokens
            data={input.slice(base, base + 32)}
            base={base}
            current={cursor}
            select={seek}
            probabilities={packet.probabilities.slice(base, base + 32)}
          />
          <p class="explain">
            Byte {cursor + 1} · {named(input[cursor])} ·{' '}
            <span class="mono">0x{hex(input[cursor])}</span>. Spaces appear as dots, other
            nonprinting bytes as hex.{' '}
            {coder === 'gzip'
              ? 'Gzip packs sequences and literals into blocks. It offers no such per-byte prediction here.'
              : 'Taller fills mean more surprise under this predictor.'}
          </p>
          <DataTable caption={<>Predictions for byte {cursor + 1}</>}>
            <thead>
              <tr>
                <th scope="col">Predictor</th>
                <th scope="col">Chance</th>
                <th scope="col">Surprisal</th>
              </tr>
            </thead>
            <tbody>
              {(['context', 'mlp', 'transformer'] as const).map((id) => {
                const p = trial.packets[id].probabilities[cursor]
                return (
                  <tr key={id} class={coder === id ? 'chosen' : ''}>
                    <th scope="row">{NAMES[id]}</th>
                    <td>{prob(p)}</td>
                    <td>{(-Math.log2(p)).toFixed(2)} bits</td>
                  </tr>
                )
              })}
            </tbody>
          </DataTable>
          <Fold label="Raw input">
            <p>ASCII preview with nonprinting bytes as dots</p>
            <p class="mono">{printable(input)}</p>
            <p>Full bytes in hex</p>
            <p class="mono">{hexText(input)}</p>
          </Fold>
        </div>
        <Receipt packet={packet} source={input} slug={`trial-${trial.seed ?? index + 1}`} />
      </div>
    </Section>
  )
}
