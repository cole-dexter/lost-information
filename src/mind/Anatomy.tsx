import { useMemo, useState } from 'preact/hooks'
import { bytes, Icon } from '../ui/common.tsx'
import { Actions, DataTable, Fold, Heading, Section, Select, Waiting } from '../wings/elements.tsx'
import type { ExhibitProps } from '../wings/Room.tsx'
import { hex, named, prob, Receipt, Shared, Tokens, Writer } from './Bytes.tsx'
import { Continuation } from './Continuation.tsx'
import { PHRASES, type Thought } from './coding.ts'
import { useEngine } from './engine.ts'
import { Interval } from './Interval.tsx'
import { Intervention } from './Intervention.tsx'
import { StateDetails, StateView } from './States.tsx'
import { look, ranking, span } from './trace.ts'
import { TRANSFORMER_BYTES, type Trace } from './transformer.ts'
import './anatomy.css'

const limit = 95
const examples = ['Blue', 'Quartz', 'Unicode', 'Context reset'].map((v, i) => [i, v] as const)
const initial = [25, 25, 13, 48]

function Forecast({ row, actual }: { row: Trace; actual?: number }) {
  const ranks = ranking(row)
  const position = ranks.findIndex((v) => v.byte === actual)
  const top = ranks.slice(0, 6)
  if (position >= 6) top.push(ranks[position])
  const total = row.cdf[256]
  const remaining = 1 - top.reduce((sum, item) => sum + item.p, 0)
  return (
    <div class="forecast">
      <h3>After layer 3</h3>
      <p class="explain">
        {position < 0 ? (
          'This is a new prediction beyond your sentence. There is no next byte to encode.'
        ) : (
          <>
            The actual byte, <strong class="amber">{named(ranks[position].byte)}</strong>, ranked{' '}
            {position + 1} of 256. The decoder can reconstruct even an unlikely byte because its
            probability stays above zero.
          </>
        )}
      </p>
      <ol aria-label="Most likely next bytes">
        {top.map(({ byte, p }) => (
          <li key={byte} class={byte === actual ? 'observed' : ''}>
            <span>{named(byte)}</span>
            <div aria-hidden="true">
              <span class="forecast-fill" style={{ width: `${(100 * p) / ranks[0].p}%` }} />
            </div>
            <span>{prob(p)}</span>
          </li>
        ))}
      </ol>
      <p class="muted">
        Lengths relative to the highest probability. The other {256 - top.length} possibilities
        share {prob(remaining)}. Ties follow byte order.
      </p>
      <Fold label="All 256 output probabilities">
        <p>
          Each integer logit is in units of 1/1,024. Rounded logit gaps index a shared exponential
          table. We allocate one count per byte plus its rounded-down share of 32,512 counts. The
          actual total is {total} on this row.
        </p>
        <DataTable distribution caption={<>Output distribution by decreasing probability</>}>
          <thead>
            <tr>
              <th scope="col">Byte</th>
              <th scope="col">Hex</th>
              <th scope="col">Logit</th>
              <th scope="col">Count</th>
              <th scope="col">Chance</th>
            </tr>
          </thead>
          <tbody>
            {ranks.map((item) => (
              <tr key={item.byte} class={item.byte === actual ? 'chosen' : ''}>
                <th scope="row">{named(item.byte)}</th>
                <td>{hex(item.byte)}</td>
                <td>{item.logit.toFixed(3)}</td>
                <td>{item.numerator}</td>
                <td>{prob(item.p)}</td>
              </tr>
            ))}
          </tbody>
        </DataTable>
      </Fold>
    </div>
  )
}

function Target({ data, index }: { data: Thought['data']; index: number }) {
  const decoder = new TextDecoder('utf-8', { ignoreBOM: true })
  const part = index < data.length ? span(data, index) : { start: index, end: index, char: '?' }
  return (
    <p class="passage" dir="auto">
      {decoder.decode(data.subarray(0, part.start))}
      <mark>{part.char}</mark>
      {decoder.decode(data.subarray(part.end))}
    </p>
  )
}

function GlyphInfo({ result, index }: { result: Thought; index: number }) {
  const { data, trace, packet } = result
  const selected = index < data.length
  const row = trace[index]
  const ch = selected ? span(data, index) : null
  const p = packet.probabilities[index]
  return (
    <div class="glyph-info" role="status">
      {ch ? (
        <>
          <div class="spread">
            <span class="exhibit-label">
              Byte {index + 1} of {data.length} · 0x{hex(data[index])}
            </span>
            <strong class="amber">
              {prob(p)} · {(-Math.log2(p)).toFixed(2)} bits
            </strong>
          </div>
          <p class="explain">
            {ch.end - ch.start > 1 ? (
              <>
                “{ch.char}” spans {ch.end - ch.start} UTF-8 bytes. This is byte{' '}
                {index - ch.start + 1}.
              </>
            ) : (
              <>{named(data[index])} takes one byte in UTF-8.</>
            )}{' '}
            {row.position === 0
              ? 'The model starts a fresh context here.'
              : 'Surprisal counts how unexpected this byte was.'}
          </p>
        </>
      ) : (
        <>
          <span class="exhibit-label">After the last byte · uncoded</span>
          <p class="explain">
            The next distribution is available below. Sampling it would extend the message with a
            guess.
          </p>
        </>
      )}
    </div>
  )
}

export default function Anatomy({ motion }: ExhibitProps) {
  const [sentence, set] = useState({ text: PHRASES[0], example: 0 })
  const [editing, edit] = useState(false)
  const [index, select] = useState(initial[0])
  const [layer, setLayer] = useState(2)
  const [head, setHead] = useState(0)
  const data = useMemo(() => new TextEncoder().encode(sentence.text), [sentence])
  const { output, error, retry } = useEngine('thought', data)
  const current = Math.min(output?.data.length ?? data.length, index)
  const context = useMemo(
    () => (output ? look(output.trace, current) : undefined),
    [output, current],
  )
  const props = context ? { context, layer, setLayer, head, setHead } : null
  function choose(text: string, example: number) {
    set({ text, example })
    select(initial[example] ?? Math.max(0, new TextEncoder().encode(text).length - 1))
  }
  return (
    <>
      <div class="room-stage split-stage">
        <div class="rail">
          <Heading
            route="thought"
            tag="Live transformer"
            title={
              <>
                The Anatomy <br />
                of a <em>Thought</em>
              </>
            }
          >
            Stop just before a byte arrives. Which letter does the model expect, and how much will
            the surprise cost?
          </Heading>
          <div class="spread sentence-options">
            <Select
              label="Sentence"
              value={sentence.example}
              options={sentence.example < 0 ? [...examples, [-1, 'Your text'] as const] : examples}
              onChange={(i) => {
                if (i >= 0) choose(PHRASES[i], i)
              }}
            />
            <button class="text-action" type="button" onClick={() => edit(true)}>
              <Icon id="sliders" size={16} />
              Try your own
            </button>
          </div>
          <Target data={data} index={current} />
        </div>
        {props ? (
          <StateView {...props} motion={motion && !editing} select={select} />
        ) : (
          <Waiting
            label={`Tracing with the local ${bytes(TRANSFORMER_BYTES)} model…`}
            error={error}
            retry={retry}
          />
        )}
        <div class="rail">
          <div class="byte-field">
            {output && (
              <Tokens
                data={output.data}
                probabilities={output.packet.probabilities}
                current={current}
                select={select}
                after
              />
            )}
            <p class="muted">
              Choose a target byte. Taller fills mean more surprise. A dot marks a space. Choose “?”
              for the next prediction.
            </p>
          </div>
          {output && <GlyphInfo result={output} index={current} />}
        </div>
      </div>
      {output && props && (
        <>
          <Section
            tag="The prediction"
            title={
              <>
                From a guess to <em>exact bytes</em>
              </>
            }
          >
            <div class="explanation-pair">
              <Forecast row={output.trace[current]} actual={output.data[current]} />
              <div>
                <Receipt
                  source={output.data}
                  packet={{
                    coder: 'transformer',
                    header: 8,
                    padding: (output.packet.wire.length - 8) * 8 - output.packet.bits,
                    ...output.packet,
                  }}
                  slug="thought"
                  custom={sentence.example < 0}
                />
                <Fold label="How can a guess give a perfect copy?">
                  <p>
                    Surprisal is −log₂ of the probability given to the true byte. Add it over the
                    sentence for the ideal cost. Divide by the number of bytes for this message’s
                    cross-entropy.
                  </p>
                  <p>
                    The arithmetic encoder successively narrows a 32-bit interval to the portion
                    assigned to each true byte. The decoder uses the stream and its own predictions
                    to locate the same intervals. No probability table travels with the packet.
                  </p>
                  <p>
                    At targets 1 and 49 the model starts over. A single arithmetic interval
                    continues across these resets. The extra question mark is never encoded. This
                    demonstration runs a second inference pass to verify all {output.decoded.length}{' '}
                    bytes.
                  </p>
                </Fold>
              </div>
            </div>
            <div class="discovery">
              <Icon id="loupe" size={20} />
              <p>
                Compare <em>Blue</em> and <em>Quartz</em> at byte 26. The same prefix yields the
                same distribution. What changes is which interval the encoder must choose.
              </p>
            </div>
          </Section>
          <StateDetails {...props} result={output} index={current} />
          <Intervention result={output} index={current} layer={layer} head={head} />
          <Interval result={output} index={current} select={select} />
          <Continuation result={output} index={current} />
          <Shared />
          <Actions>
            <span class="verified">
              <Icon id="check" size={17} />
              Decoded locally
            </span>
            <span class="muted">
              UTF-8 · {output.decoded.length} bytes · three blocks · four heads each
            </span>
          </Actions>
        </>
      )}
      {editing && (
        <Writer
          text={sentence.text}
          limit={limit}
          close={() => edit(false)}
          submit={(v) => choose(v, -1)}
        />
      )}
    </>
  )
}
