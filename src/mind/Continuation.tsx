import { useMemo, useState } from 'preact/hooks'
import { Icon, saveJSON } from '../ui/common.tsx'
import { Actions, DataTable, Download, Fold, Waiting } from '../wings/elements.tsx'
import { hex, named, prob } from './Bytes.tsx'
import type { Thought } from './coding.ts'
import { STEPS } from './continue.ts'
import { useEngine } from './engine.ts'
import { MODEL_NAME, TRANSFORMER_HASH } from './identity.ts'

type Props = { result: Thought; index: number }
function line(bytes: ArrayLike<number>) {
  return Array.from(bytes, (b) =>
    b >= 33 && b <= 126 ? String.fromCharCode(b) : b === 32 ? '·' : `[${hex(b)}]`,
  ).join('')
}

function Compare({ result, index }: Props) {
  const prefix = useMemo(() => result.data.slice(0, index), [result, index])
  const { output, error, retry } = useEngine('continuation', prefix)
  if (!output)
    return <Waiting label="Predicting from the prefix alone…" retry={retry} error={error} />
  const actual = result.decoded.subarray(index, index + STEPS)
  const first = actual.findIndex((b, i) => b !== output[i].byte)
  const generated = output.map((row) => row.byte)
  const start = prefix.length > 24 ? '…' : ''
  const stem = start + line(prefix.subarray(-24))
  return (
    <div class="branch">
      <div class="explanation-pair">
        <div>
          <span class="exhibit-label">Packet · verified</span>
          <p class="passage">
            {stem}
            <mark>{actual.length ? line(actual) : '∅'}</mark>
          </p>
        </div>
        <div>
          <span class="exhibit-label">Model · prefix alone</span>
          <p class="passage">
            {stem}
            <mark>{line(generated)}</mark>
          </p>
        </div>
      </div>
      <p class="explain" role="status">
        {!actual.length ? (
          'The packet ends here. Every highlighted guess extends the message.'
        ) : first < 0 ? (
          `All ${actual.length} comparable bytes matched by prediction. A different ending could have followed this same prefix.`
        ) : (
          <>
            At byte {index + first + 1} the model chose <strong>{named(generated[first])}</strong>.
            The packet specifies <strong class="amber">{named(actual[first])}</strong>. Each later
            guess uses the model’s own continuation until the next reset.
          </>
        )}
      </p>
      <p class="muted">
        Gold starts at position {index + 1}. The view shows up to 24 preceding bytes. A dot marks
        space, ∅ marks the end and brackets show nonprinting or non-ASCII bytes in hex.
      </p>
      <Fold label="Read the twelve guesses">
        <DataTable caption="Most probable byte after feeding back earlier guesses">
          <thead>
            <tr>
              <th scope="col">Position</th>
              <th scope="col">Guess</th>
              <th scope="col">Chance</th>
              <th scope="col">From packet</th>
            </tr>
          </thead>
          <tbody>
            {output.map(({ byte, count, total }, i) => (
              <tr key={i} class={i === first ? 'chosen' : ''}>
                <th scope="row">
                  {index + i + 1}
                  {(index + i) % 48 === 0 && ' · reset'}
                </th>
                <td>{named(byte)}</td>
                <td>{prob(count / total)}</td>
                <td>{i >= actual.length ? '—' : named(actual[i])}</td>
              </tr>
            ))}
          </tbody>
        </DataTable>
        <p>
          Ties favor the lowest byte. Once the paths split, their next-byte distributions may
          differ. The model restarts at each 48-byte boundary. There is no stop symbol in this
          predictor, so the guess runs for exactly {STEPS} bytes and can even form invalid UTF-8.
        </p>
        <Actions>
          <Download
            onClick={() =>
              saveJSON(
                {
                  version: 1,
                  model: MODEL_NAME,
                  sha256: TRANSFORMER_HASH,
                  wire: Array.from(result.packet.wire),
                  continuation: { offset: index, choices: output },
                },
                'continuation.json',
              )
            }
          >
            Save continuation &amp; packet
          </Download>
          <span class="muted">This includes your entire reversible message.</span>
        </Actions>
      </Fold>
    </div>
  )
}
export function Continuation(props: Props) {
  const [open, show] = useState(false)
  return (
    <div class="experiment-panel continuation">
      <h3>What if the packet never arrived?</h3>
      <p class="explain">
        Give the model only the bytes before your target. Let it choose the most likely next byte,
        feed that choice back and repeat. Compare its twelve guesses with the actual decode.
      </p>
      <button type="button" class="text-action" aria-expanded={open} onClick={() => show(!open)}>
        <Icon id={open ? 'cross' : 'arrow'} size={17} />
        {open ? 'Close continuation' : 'Let the model continue'}
      </button>
      {open && <Compare {...props} />}
    </div>
  )
}
