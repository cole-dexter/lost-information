import { useMemo, useState } from 'preact/hooks'
import { Receipt, Shared, Writer } from '../mind/Bytes.tsx'
import { NAMES, PHRASES } from '../mind/coding.ts'
import { useEngine } from '../mind/engine.ts'
import { bytes, Icon } from '../ui/common.tsx'
import { Actions, Section, Select, Waiting } from '../wings/elements.tsx'
import { type ArenaProps, Board } from './Board.tsx'
import { textMatch } from './frontier.ts'
import { matched } from './metrics.ts'

const examples = [
  PHRASES[3],
  'The wing is blue. '.repeat(10).trim(),
  PHRASES[2],
  'The picture is gone. What did you keep?',
]
const labels = ['The museum', 'Repeated phrase', 'Unicode', 'Spoken words'].map(
  (name, i) => [i, name] as const,
)

export function TextMatch(props: ArenaProps) {
  const [index, pick] = useState(3)
  const [draft, edit] = useState(false)
  const [message, set] = useState({ text: examples[0], id: 0 })
  const data = useMemo(() => new TextEncoder().encode(message.text), [message])
  const { output, error, retry } = useEngine('text', data)
  const match = useMemo(() => (output ? textMatch(output, data.length) : undefined), [data, output])
  if (!output || !match)
    return (
      <Waiting label="Coding and verifying four messages locally…" error={error} retry={retry} />
    )
  const transformer = output[3]
  const close = output.slice(0, 3).filter((p) => matched(p.wire.length, transformer.wire.length))
  return (
    <Board
      {...props}
      motion={props.motion && !draft}
      medium="text"
      index={index}
      pick={pick}
      match={match}
      source={message.id === -1 ? 'Private local text' : labels[message.id][1]}
    >
      <Section
        tag="UTF-8 · live"
        title={
          <>
            A sentence, <em>four ways</em>
          </>
        }
        aside={
          <Actions>
            <Select
              label="Message"
              options={message.id < 0 ? [...labels, [-1, 'Your text'] as const] : labels}
              value={message.id}
              onChange={(id) => {
                if (id >= 0) set({ id, text: examples[id] })
              }}
            />
            <button type="button" class="text-action" onClick={() => edit(true)}>
              Try your own
              <Icon id="sliders" size={16} />
            </button>
          </Actions>
        }
      >
        <div class="explanation-pair">
          <div>
            <p class="arena-message" dir="auto">
              {message.text}
            </p>
            <p class="explain">
              {bytes(data.length)} of UTF-8. The four packets restore exactly the same bytes.
              Fidelity is fixed, so we compare actual lengths without tuning the rate.
            </p>
            <p class="explain">
              {close.length ? (
                <>
                  Within ±5% of the transformer wire ·{' '}
                  <strong>{close.map((p) => NAMES[p.coder]).join(' and ')}</strong>.
                </>
              ) : (
                'No other result is within ±5% of the transformer’s wire size.'
              )}{' '}
              Matching a size does not imply that the receiver has the model.
            </p>
            <p class="explain">
              Adaptive pairs use the previous byte, the network uses six, and the transformer starts
              afresh every 48 predictions. All three use the same arithmetic coder. Gzip uses
              DEFLATE.
            </p>
            <Actions>
              <a href="#thought" class="text-action">
                Inspect the transformer <Icon id="upRight" size={16} />
              </a>
            </Actions>
          </div>
          <div>
            <Select
              label="Packet"
              value={index}
              options={output.map((p, i) => [i, NAMES[p.coder]] as const)}
              onChange={pick}
            />
            <Receipt packet={output[index]} source={data} slug="arena" custom={message.id < 0} />
          </div>
        </div>
        <Shared extra />
      </Section>
      {draft && (
        <Writer
          text={message.text}
          limit={384}
          submit={(text) => set({ text, id: -1 })}
          close={() => edit(false)}
        />
      )}
    </Board>
  )
}
