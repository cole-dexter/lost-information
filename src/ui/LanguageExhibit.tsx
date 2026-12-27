import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { HEADER, MAX_MESSAGE } from '../codec/arithmetic.ts'
import {
  byteName,
  codeMessage,
  NOISE_SEED,
  PASSAGE,
  predictionAt,
  scramble,
} from '../codec/language.ts'
import { loadLanguage } from '../collection.ts'
import { Alert, bytes, fmt, Icon, Modal, save, saveJSON } from './common.tsx'
import { useJob } from './jobs.ts'
import { Row } from './Record.tsx'
import { TourNav } from './Shell.tsx'
import './language.css'

const presets = ['Passage', 'Noise', 'Your text'] as const
type Preset = (typeof presets)[number]
type Model = Awaited<ReturnType<typeof loadLanguage>>
type Message = ReturnType<typeof codeMessage>
const noise = scramble(PASSAGE.length)
const probability = (n: number) => `${(n * 100).toFixed(n < 0.01 ? 3 : 1)}%`
const glyph = (b: number) => (b === 32 ? '·' : b === 10 ? '↵' : byteName(b))
const heat = (p: number) => Math.min(4, Math.floor(-Math.log2(p) / 2))

function StreamNotes({
  close,
  message,
  model,
  preset,
}: {
  close: () => void
  message: Message
  model: Model['model']
  preset: Preset
}) {
  const { wire, ideal, bits, gz, input, probabilities } = message
  function exportData() {
    saveJSON(
      {
        format: 'MLA1',
        modelFormat: model.format,
        modelSha256: model.sha256,
        modelBytes: model.bytes,
        predictor: model,
        gzip: { library: 'fflate 0.8.4', level: 6, mtime: 0 },
        tokenizer: 'One token per UTF-8 byte',
        preset,
        seed: preset === 'Noise' ? NOISE_SEED : undefined,
        utf8Bytes: input.length,
        gzipBytes: gz.length,
        idealBits: ideal,
        arithmeticBits: bits,
        paddingBits: 8 * (wire.length - HEADER) - bits,
        headerBytes: HEADER,
        wireBytes: wire.length,
        symbols: probabilities.map((p, i) => ({
          byte: input[i],
          probability: p,
          bits: -Math.log2(p),
        })),
      },
      'museum-language.json',
    )
  }
  return (
    <Modal title="The coded message" close={close}>
      <section class="note">
        <h3>What crossed the wire</h3>
        <p>
          Each token is one UTF-8 byte. Some characters take several bytes. The model assigns an
          integer count to every possible byte using up to six previous bytes.
        </p>
        <dl class="facts">
          <Row term="Original UTF-8">{bytes(input.length)}</Row>
          <Row term="Gzip including framing">{bytes(gz.length)}</Row>
          <Row term="Ideal surprise">{ideal.toFixed(3)} bits</Row>
          <Row term="Arithmetic code">{fmt(bits)} bits</Row>
          <Row term="Final zero padding">{8 * (wire.length - HEADER) - bits} bits</Row>
          <Row term="Format and length">{HEADER} B</Row>
          <Row term="Actual stream">
            {bytes(wire.length)} · {fmt(wire.length * 8)} bits
          </Row>
        </dl>
        <p>
          An arithmetic coder narrows a numerical interval for each byte. More likely bytes get
          wider intervals. The decoder uses the same predictor and reads enough bits to tell which
          interval was chosen.
        </p>
        <p>
          The ideal total adds −log₂ p for the actual bytes. Finite precision, ending the stream,
          padding and the header affect the real size. There is no separate vocabulary or tokenizer
          file.
        </p>
      </section>
      <section class="note">
        <h3>Shared knowledge</h3>
        <p>
          Both ends start with the same frozen {fmt(model.parameters)}-parameter neural network. Its
          quantized weights, tables and format marker total {bytes(model.bytes)}, counted
          separately. It learned from the public-domain texts of{' '}
          <em>Alice’s Adventures in Wonderland</em> and <em>The Time Machine</em>.
        </p>
        <p>
          {preset === 'Noise'
            ? 'Noise uses xorshift32 with seed 2026 and a 64-character alphabet. The seed generates the test input only. The decoder gets no such shortcut.'
            : 'The encoder receives the actual bytes, even when the predictor gives them a tiny probability.'}{' '}
          The model alone cannot be counted on to return its training books word for word.
        </p>
      </section>
      {preset === 'Your text' && (
        <p>Each download contains your message or enough information to read it.</p>
      )}
      <div class="download-row">
        <button type="button" class="text-action" onClick={() => save(wire, 'message.mla')}>
          <Icon id="save" />
          Arithmetic stream
        </button>
        <button
          type="button"
          class="text-action"
          onClick={() => save(gz, 'message.txt.gz', 'application/gzip')}
        >
          <Icon id="save" />
          Gzip
        </button>
        <button type="button" class="text-action" onClick={exportData}>
          <Icon id="save" />
          Byte data · JSON
        </button>
      </div>
    </Modal>
  )
}

function ByteReader({ message, predict }: { message: Message; predict: Model['predict'] }) {
  const [offset, select] = useState(15)
  const { input, probabilities } = message
  const pos = Math.min(offset, input.length - 1)
  const selected = useRef<HTMLButtonElement>(null)
  const viewport = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const btn = selected.current,
      container = viewport.current
    if (!btn || !container) return
    const y =
      btn.getBoundingClientRect().top - container.getBoundingClientRect().top + container.scrollTop
    if (
      y < container.scrollTop ||
      y + btn.offsetHeight > container.scrollTop + container.clientHeight
    ) {
      container.scrollTop = y - container.clientHeight * 0.4
    }
  }, [pos, input])
  if (!input.length) return <p class="empty">Type a message to explore its bytes.</p>
  const p = probabilities[pos]
  const most = predictionAt(input, pos, predict)
  function advance(index: number, focus = false) {
    select(Math.max(0, Math.min(input.length - 1, index)))
    if (focus) requestAnimationFrame(() => selected.current?.focus({ preventScroll: true }))
  }
  const groups: number[][] = []
  input.forEach((_, i) => {
    if (!i || input[i - 1] === 32 || input[i - 1] === 10) groups.push([])
    groups[groups.length - 1].push(i)
  })
  return (
    <section class="reader" aria-label="Byte probabilities">
      <div class="legend">
        <span>Expected</span>
        <span class="gradient" />
        <span>Surprising</span>
      </div>
      <div class="byte-text" ref={viewport}>
        {groups.map((word) => (
          <span key={word[0]} class="word">
            {word.map((i) => (
              <button
                key={i}
                type="button"
                class={`letter heat-${heat(probabilities[i])} ${input[i] > 126 || input[i] < 10 ? 'hex' : ''}`}
                tabIndex={pos === i ? 0 : -1}
                aria-pressed={pos === i}
                ref={pos === i ? selected : undefined}
                aria-label={`Byte ${i + 1}, ${byteName(input[i])}, ${(-Math.log2(probabilities[i])).toFixed(2)} bits of surprise`}
                onClick={() => advance(i)}
                onKeyDown={(e) => {
                  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return
                  e.preventDefault()
                  advance(
                    e.key === 'Home'
                      ? 0
                      : e.key === 'End'
                        ? input.length - 1
                        : i + (e.key === 'ArrowRight' ? 1 : -1),
                    true,
                  )
                }}
              >
                {glyph(input[i])}
              </button>
            ))}
          </span>
        ))}
      </div>
      <p class="caption">Select a byte or use the arrow keys. A dot marks a space.</p>
      <div class="byte-nav">
        <button
          type="button"
          class="round"
          aria-label="Previous byte"
          disabled={pos === 0}
          onClick={() => advance(pos - 1)}
        >
          <Icon id="back" />
        </button>
        <span class="number">
          Byte {pos + 1} / {input.length}
        </span>
        <button
          type="button"
          class="round"
          aria-label="Next byte"
          disabled={pos === input.length - 1}
          onClick={() => advance(pos + 1)}
        >
          <Icon id="arrow" />
        </button>
      </div>
      <div class="prediction" aria-live="polite" aria-atomic="true">
        <strong class={`heat-${heat(p)}`}>{byteName(input[pos])}</strong>
        <div>
          <b>{probability(p)}</b>
          <span>Probability</span>
        </div>
        <div>
          <b>{(-Math.log2(p)).toFixed(2)} bits</b>
          <span>Ideal surprise</span>
        </div>
      </div>
      <p class="predictions">
        Top predictions{' '}
        {most.map((s) => (
          <span key={s.byte}>
            <b>{byteName(s.byte)}</b> {probability(s.p)}
          </span>
        ))}
      </p>
    </section>
  )
}

function Language({ predict, model }: Model) {
  const [preset, choose] = useState<Preset>('Passage')
  const [custom, setCustom] = useState('What would you save?')
  const [details, open] = useState(false)
  const text = preset === 'Passage' ? PASSAGE : preset === 'Noise' ? noise : custom
  const message = useMemo(() => codeMessage(text, predict), [text, predict])
  const limit = useRef<HTMLTextAreaElement>(null)
  const [warning, warn] = useState('')
  const change = (raw: string) => {
    const enc = new TextEncoder()
    if (enc.encode(raw).length <= MAX_MESSAGE) {
      setCustom(raw)
      warn('')
    } else {
      let truncated = ''
      for (const codepoint of raw) {
        if (enc.encode(truncated + codepoint).length > MAX_MESSAGE) break
        truncated += codepoint
      }
      if (limit.current) limit.current.value = truncated
      setCustom(truncated)
      warn('The message was shortened to fit the 512-byte limit.')
    }
  }
  return (
    <main id="main" class="station language-station">
      <div class="station-intro">
        <div class="eyebrow">
          05 / 09
          <span class="line" />
          Language
        </div>
        <h1 tabIndex={-1}>The next letter</h1>
        <p>
          When a model predicts a byte well, it takes fewer bits to say which byte came next.
          Compare two equally long messages.
        </p>
      </div>
      <div class="station-controls">
        <fieldset class="choice" aria-label="Message">
          {presets.map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={preset === option}
              onClick={() => choose(option)}
            >
              {option}
            </button>
          ))}
        </fieldset>
        {preset === 'Your text' ? (
          <>
            <textarea
              ref={limit}
              aria-label="Your message"
              maxLength={1024}
              rows={3}
              value={custom}
              autoComplete="off"
              spellcheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              onInput={(e) => change(e.currentTarget.value)}
            />
            <span class="hint">{message.input.length} / 512 UTF-8 bytes · Local only</span>
            {warning && (
              <p role="alert" class="hint">
                {warning}
              </p>
            )}
          </>
        ) : (
          <p class="hint">
            {preset === 'Passage'
              ? 'Original prose · One token per UTF-8 byte'
              : 'Pseudorandom ASCII · Seed 2026 · 64 symbols'}
          </p>
        )}
      </div>
      <ByteReader key={preset} message={message} predict={predict} />
      <div class="station-stats">
        <div class="kicker">Live · Neural predictor + arithmetic coding</div>
        <div class="packet-size">
          <strong>
            {message.wire.length} <small>B</small>
          </strong>
          <span>
            from {bytes(message.input.length)} · gzip {bytes(message.gz.length)}
          </span>
        </div>
        <p class="success">
          <Icon id="check" />
          Both decoders matched every byte
        </p>
        <p class="hint">
          Ideal total · {message.ideal.toFixed(2)} bits. The real stream includes framing and
          padding. Both ends share a {bytes(model.bytes)} predictor.
        </p>
        <p class="takeaway">
          Sampling makes a guess. The stream records what was actually written.
        </p>
        <div class="tools-row">
          <button type="button" class="text-action" onClick={() => open(true)}>
            <Icon id="info" size={16} />
            Measurements
          </button>
        </div>
      </div>
      <TourNav route="language" />
      {details && (
        <StreamNotes close={() => open(false)} message={message} model={model} preset={preset} />
      )}
    </main>
  )
}

export function LanguageExhibit() {
  const [retry, bump] = useState(0)
  const language = useJob(loadLanguage, retry)
  if (language.error) return <Alert message={language.error} retry={() => bump((n) => n + 1)} />
  if (!language.value)
    return (
      <span role="status" class="loading">
        Reading the shared predictor…
      </span>
    )
  return <Language {...language.value} />
}
