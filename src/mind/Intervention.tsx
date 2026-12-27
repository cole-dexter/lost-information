import { useMemo, useState } from 'preact/hooks'
import { bytes, Icon, saveJSON } from '../ui/common.tsx'
import { Actions, DataTable, Download, Select, Waiting } from '../wings/elements.tsx'
import { named, prob } from './Bytes.tsx'
import type { Thought } from './coding.ts'
import { useEngine } from './engine.ts'
import { editByte, intervention, printableASCII } from './intervene.ts'
import { look, traceRecord } from './trace.ts'

type Inputs = { result: Thought; index: number; layer: number; head: number }
const replacements = [113, 97, 32, 46, 84]

function Probe({
  result,
  index,
  layer,
  head,
  options,
}: Inputs & { options: (readonly [number, string])[] }) {
  const [at, change] = useState(options[0][0])
  const choices = replacements
    .filter((v) => v !== result.data[at])
    .map((v) => [v, named(v)] as const)
  const [value, set] = useState(choices[0][0])
  const next = value === result.data[at] ? choices[0][0] : value
  const input = useMemo(() => editByte(result.data, at, next), [result, at, next])
  const { output, error, retry } = useEngine('thought', input)
  const effect = output && intervention(result, output, index, at, layer, head)
  const decoder = new TextDecoder('utf-8', { ignoreBOM: true })
  return (
    <div class="intervention">
      <div class="spread">
        <Select label="Earlier byte" value={at} onChange={change} options={options} />
        <Select label="Replace with" value={next} onChange={set} options={choices} />
      </div>
      <p class="passage" dir="auto">
        {decoder.decode(input.slice(0, at))}
        <mark>{next === 32 ? '·' : String.fromCharCode(next)}</mark>
        {decoder.decode(input.slice(at + 1))}
      </p>
      <p class="muted">
        Gold marks the edit. A highlighted dot means space. Only printable ASCII can change, keeping
        all UTF-8 boundaries intact. The target stays at byte {index + 1}.
      </p>
      {effect && output ? (
        <>
          <p class="explain" role="status">
            The probability of {named(result.data[index])} went from{' '}
            <strong>{prob(effect.before)}</strong> to{' '}
            <strong class="amber">{prob(effect.after)}</strong>.{' '}
            {effect.visible ? (
              <>
                That changes this byte’s surprise by {effect.deltaBits > 0 ? '+' : ''}
                {effect.deltaBits.toFixed(3)} bits.
              </>
            ) : (
              <>
                The edit fell before the last context reset. The forecast is identical, even though
                the earlier bytes may cost a different amount.
              </>
            )}
          </p>
          <div class="explanation-pair">
            <div>
              <DataTable caption="Cost of the original and changed messages">
                <thead>
                  <tr>
                    <th scope="col">Measure</th>
                    <th scope="col">Original</th>
                    <th scope="col">Edited</th>
                  </tr>
                </thead>
                <tbody>
                  {layer > 0 && effect.visible && (
                    <tr>
                      <th scope="row">Attention</th>
                      <td>{prob(effect.attentionBefore ?? 0)}</td>
                      <td>{prob(effect.attentionAfter ?? 0)}</td>
                    </tr>
                  )}
                  <tr>
                    <th scope="row">Ideal bits</th>
                    <td>{result.packet.ideal.toFixed(2)}</td>
                    <td>{output.packet.ideal.toFixed(2)}</td>
                  </tr>
                  <tr>
                    <th scope="row">Coded bits</th>
                    <td>{result.packet.bits}</td>
                    <td>{output.packet.bits}</td>
                  </tr>
                  <tr>
                    <th scope="row">Packet</th>
                    <td>{bytes(result.packet.wire.length)}</td>
                    <td>{bytes(output.packet.wire.length)}</td>
                  </tr>
                </tbody>
              </DataTable>
              <p class="muted">
                {layer > 0 && effect.visible && (
                  <>
                    Byte {at + 1} is input {at + 2 - effect.start} in this window because input 1 is
                    the start marker. Its attention weight in layer {layer}, head {head + 1}, cannot
                    by itself explain the change.{' '}
                  </>
                )}
                Costs include the whole sentence. Both packets were verified separately.
              </p>
            </div>
            <div>
              <h3>How far did the forecast move?</h3>
              <p class="explain">
                The two distributions differ by <strong>{prob(effect.distance)}</strong> in total
                variation. That’s half the sum of absolute changes in probability over all 256
                possible next bytes.
              </p>
              {effect.distance > 0 && (
                <DataTable caption="Four largest changes in next-byte probability">
                  <thead>
                    <tr>
                      <th scope="col">Biggest shifts</th>
                      <th scope="col">Before</th>
                      <th scope="col">After</th>
                    </tr>
                  </thead>
                  <tbody>
                    {effect.largestChanges.map(({ byte, a, b }) => (
                      <tr key={byte}>
                        <th scope="row">{named(byte)}</th>
                        <td>{prob(a)}</td>
                        <td>{prob(b)}</td>
                      </tr>
                    ))}
                  </tbody>
                </DataTable>
              )}
            </div>
          </div>
          <Actions>
            <span class="verified">
              <Icon id="check" size={16} />
              Both messages decoded
            </span>
            <Download
              onClick={() => {
                saveJSON(
                  {
                    ...traceRecord(output, index, look(output.trace, index)),
                    intervention: { originalInput: Array.from(result.data), ...effect },
                  },
                  'edited-trace.json',
                )
              }}
            >
              Save both inputs &amp; edited trace
            </Download>
          </Actions>
        </>
      ) : (
        <Waiting
          error={error}
          retry={retry}
          label="Recomputing the forecast and coding the edited bytes…"
        />
      )}
    </div>
  )
}

export function Intervention(props: Inputs) {
  const [open, show] = useState(false)
  const { result, index } = props
  const options = Array.from(result.data.slice(0, index), (byte, i) => [i, byte] as const)
    .filter(([, byte]) => printableASCII(byte))
    .map(([i, byte]) => [i, `${i + 1} · ${named(byte)}`] as const)
    .reverse()
  return (
    <div class="experiment-panel change-byte">
      <h3>Does an earlier letter matter?</h3>
      <p class="explain">
        Change one byte before the selected target. Keep the rest of the message, the model and all
        positions fixed. Try <em>Context reset</em> at byte 49 as a control.
      </p>
      {index >= result.data.length || !options.length ? (
        <p class="muted">
          Choose a coded target after a printable ASCII byte to run the experiment.
        </p>
      ) : (
        <>
          <button
            type="button"
            class="text-action"
            aria-expanded={open}
            onClick={() => show(!open)}
          >
            <Icon id="swap" size={17} />
            {open ? 'Close comparison' : 'Change an earlier byte'}
          </button>
          {open && <Probe {...props} key={index} options={options} />}
        </>
      )}
    </div>
  )
}
