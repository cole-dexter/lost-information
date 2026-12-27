import { useState } from 'preact/hooks'
import { Alert, bytes, Icon, saveJSON } from '../ui/common.tsx'
import { Actions, DataTable, Download, Select, Waiting } from '../wings/elements.tsx'
import { CODERS, type Coder, NAMES } from './coding.ts'
import { useEngine } from './engine.ts'
import { CHANCES, SEEDS, type Size, stats } from './limits.ts'
import { exportStudy } from './ribbons.ts'

const options = CODERS.map((c) => [c, NAMES[c]] as const)
const count = SEEDS.length * CHANCES.length
type Props = {
  length: Size
  coder: Coder
  method: (id: Coder) => void
  inspect: (noise: number) => void
}

function Sweep({ length, coder, method, inspect }: Props) {
  const { output, done, error, retry } = useEngine('sweep', length)
  const [failed, set] = useState(false)
  const [saving, wait] = useState(false)
  if (!output)
    return (
      <Waiting
        label={`Running all four coders · ${done} of ${count} samples`}
        error={error}
        retry={retry}
      />
    )
  const rows = output.map(({ plan, trials }) => {
    const n = trials.map((t) => t.packets[coder].wire.length)
    return {
      chance: plan.noise,
      ...stats(n),
      shorter: n.filter((v) => v < length).length,
      replaced: stats(trials.map((t) => t.replaced)).mean,
    }
  })
  const first = rows.find((r) => r.mean >= length)
  async function save() {
    if (saving || !output) return
    set(false)
    wait(true)
    try {
      const sweep = []
      for (const run of output) sweep.push(await exportStudy(run))
      saveJSON({ version: 1, sweep }, 'noise-study.json')
    } catch {
      set(true)
    } finally {
      wait(false)
    }
  }
  return (
    <div class="noise-experiment">
      <Select label="Compare noise for" value={coder} options={options} onChange={method} />
      <DataTable caption="Lengths with nested replacements. Choose a probability to visit the samples.">
        <thead>
          <tr>
            <th scope="col">Chance</th>
            <th scope="col">Replaced</th>
            <th scope="col">Mean ± SD (B)</th>
            <th scope="col">Shorter</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.chance}>
              <th scope="row">
                <button
                  class="underlined"
                  type="button"
                  aria-label={`Inspect ${r.chance}% noise`}
                  onClick={() => inspect(r.chance)}
                >
                  {r.chance}%
                </button>
              </th>
              <td>{r.replaced.toFixed(1)}</td>
              <td>
                {r.mean.toFixed(2)} ± {r.sd.toFixed(2)}
              </td>
              <td>{r.shorter} / 8</td>
            </tr>
          ))}
        </tbody>
      </DataTable>
      <p class="explain" role="status">
        {first ? (
          <>
            At <strong class="amber">{first.chance}%</strong> the mean {NAMES[coder]} packet first
            meets or exceeds {bytes(length)} in these five tests.
          </>
        ) : (
          <>
            The mean {NAMES[coder]} packet stayed below {bytes(length)} at every tested chance.
          </>
        )}{' '}
        A new set of seeds, a different length or finer steps could give another result.
      </p>
      <p class="muted">
        Replaced is the average number of positions replaced, including chance matches. Shorter
        counts complete packets smaller than the raw input. Shared weights are excluded. Select a
        chance to inspect the same eight samples in the spiral.
      </p>
      <Actions>
        <span class="verified">
          <Icon id="check" size={17} />
          {count * CODERS.length} packets verified
        </span>
        {saving ? (
          <span role="status">Preparing the records…</span>
        ) : (
          <Download onClick={save}>Save all five trials</Download>
        )}
      </Actions>
      {failed && <Alert message="Could not prepare these records. Check Web Crypto support." />}
    </div>
  )
}

export function Noise(props: Props) {
  const [open, set] = useState(false)
  return (
    <div class="experiment-panel noise-test">
      <h3>How much noise is too much?</h3>
      <p class="explain">
        Start with the same eight grammar samples of {bytes(props.length)}. At each step, keep the
        existing replacements and add more. When does the selected coder lose its advantage over
        sending the bytes directly?
      </p>
      <button type="button" class="text-action" aria-expanded={open} onClick={() => set(!open)}>
        <Icon id={open ? 'cross' : 'arrow'} size={17} />
        {open ? 'Close noise study' : 'Run five noise levels'}
      </button>
      {open && <Sweep {...props} />}
    </div>
  )
}
