import { useMemo, useState } from 'preact/hooks'
import { Icon } from '../ui/common.tsx'
import { Actions, DataTable, Fold, Section, Waiting } from '../wings/elements.tsx'
import { printable } from './Bytes.tsx'
import { CODERS, NAMES } from './coding.ts'
import { useEngine } from './engine.ts'
import { PERMUTATION_SEED, type Study, stats } from './limits.ts'
import { Dump } from './Trials.tsx'

type Props = { study: Study; index: number }
const preview = (study: Study, index: number) =>
  printable(study.trials[index].input.subarray(0, 64))

function Result({ study, index }: Props) {
  const control = useMemo(
    () => ({
      plan: study.plan,
      rows: study.trials.map(({ input, seed, replaced }) => ({ input, seed, replaced })),
    }),
    [study],
  )
  const { output, error, retry, done } = useEngine('shuffle', control)
  if (!output)
    return (
      <Waiting
        label={`Reordering and encoding · ${done} of 8 samples`}
        error={error}
        retry={retry}
      />
    )
  const original = study.trials[index]
  const reordered = output.trials[index]
  const h = original.entropy.toFixed(3)
  const name = original.seed === null ? `Draw ${index + 1}` : `Seed ${original.seed}`
  return (
    <>
      <div class="explanation-pair order-lines">
        <div>
          <span class="exhibit-label">
            {name} · Before · H₀ {h}
          </span>
          <p class="mono">{preview(study, index)}</p>
        </div>
        <div>
          <span class="exhibit-label">After · H₀ {reordered.entropy.toFixed(3)}</span>
          <p class="mono">{preview(output, index)}</p>
        </div>
      </div>
      <p class="muted">First 64 bytes. Dots include nonprinting bytes. H₀ in bits per byte.</p>
      <DataTable caption={<>Paired whole packets in bytes, averaged over eight samples</>}>
        <thead>
          <tr>
            <th scope="col">Mean B</th>
            <th scope="col">Before</th>
            <th scope="col">After</th>
            <th scope="col">Change ± SD</th>
          </tr>
        </thead>
        <tbody>
          {CODERS.map((id) => {
            const before = study.trials.map((t) => t.packets[id].wire.length)
            const after = output.trials.map((t) => t.packets[id].wire.length)
            const delta = stats(after.map((n, i) => n - before[i]))
            return (
              <tr key={id}>
                <th scope="row">{NAMES[id]}</th>
                <td>{stats(before).mean.toFixed(2)}</td>
                <td>{stats(after).mean.toFixed(2)}</td>
                <td>
                  {delta.mean > 0 ? '+' : ''}
                  {delta.mean.toFixed(2)} ± {delta.sd.toFixed(2)}
                </td>
              </tr>
            )
          })}
        </tbody>
      </DataTable>
      <p class="explain">
        A positive change means the shuffled messages took more bytes on average. The histogram
        stays identical for every pair, yet a model that depends on the preceding bytes can assign
        very different costs.
      </p>
      <Actions>
        <span class="verified">
          <Icon id="check" size={17} />
          32 shuffled packets verified
        </span>
        <Dump study={output} />
      </Actions>
      <Fold label="What stayed fixed?">
        <p>
          Each row keeps exactly its original bytes, counts, length and coders. The predictor state
          is reset between packets. We apply the same Fisher–Yates permutation to all eight rows
          using xorshift32 with seed {PERMUTATION_SEED}. For secure draws this only reorders bytes
          already drawn by the browser.
        </p>
        <p>
          Changes use full packets, after minus before. We report the mean and sample standard
          deviation of the eight paired differences. One permutation cannot prove which patterns a
          model learned. Some repeats can survive a shuffle.
        </p>
      </Fold>
    </>
  )
}
export function Shuffle(props: Props) {
  const [open, set] = useState(false)
  return (
    <Section
      tag="A controlled comparison"
      title={
        <>
          Same counts, <em>different order</em>
        </>
      }
    >
      <p class="explain">
        Keep every byte but move it to another position. The histogram can’t see the change. Which
        coders can?
      </p>
      <Actions>
        <button type="button" class="text-action" aria-expanded={open} onClick={() => set(!open)}>
          <Icon id="swap" size={17} />
          {open ? 'Close shuffle' : 'Shuffle the same eight samples'}
        </button>
      </Actions>
      {open && <Result {...props} />}
    </Section>
  )
}
