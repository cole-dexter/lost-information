import { useRef, useState } from 'preact/hooks'
import type { Bytes } from '../codec/pixels.ts'
import { MODEL_BYTES } from '../codec/predictor.ts'
import { bytes, fmt, Icon, Modal, save } from '../ui/common.tsx'
import { Actions, Download, Facts, Fold } from '../wings/elements.tsx'
import { boundedText, type Coded, cost, EXT, NAMES } from './coding.ts'
import { MODEL_NAME, PARAMS, TRANSFORMER_HASH } from './identity.ts'
import { START, TRANSFORMER_BYTES } from './transformer.ts'
import './bytes.css'

export const hex = (b: number) => b.toString(16).padStart(2, '0').toUpperCase()
export const hexText = (data: Bytes) => Array.from(data, hex).join(' ')
export const prob = (x: number) => `${(100 * x).toFixed(x < 0.001 ? 4 : 2)}%`
export const glyph = (b: number) =>
  b === START
    ? 'BOS'
    : b === 32
      ? '·'
      : b === 10
        ? '↵'
        : b >= 33 && b <= 126
          ? String.fromCharCode(b)
          : hex(b)
export const named = (b: number) =>
  b === START
    ? 'Start'
    : b === 32
      ? 'Space'
      : b === 10
        ? 'Line break'
        : b >= 33 && b <= 126
          ? `“${String.fromCharCode(b)}”`
          : `0x${hex(b)}`
export const printable = (data: Bytes) =>
  Array.from(data, (b) => (b >= 32 && b < 127 ? String.fromCharCode(b) : '·')).join('')

type WriteProps = {
  text: string
  limit: number
  close: () => void
  submit: (value: string) => void
}
export function Writer({ text, limit, close, submit }: WriteProps) {
  const [draft, setDraft] = useState(text)
  const safe = boundedText(draft, limit)
  const length = new TextEncoder().encode(draft).length
  return (
    <Modal title="Try a sentence" close={close}>
      <p class="lede">The model runs in this tab. Your text stays here.</p>
      <label class="writing">
        Your sentence
        <textarea
          rows={5}
          value={draft}
          maxLength={2 * limit}
          autoComplete="off"
          spellcheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          onInput={(e) => setDraft(e.currentTarget.value)}
        />
      </label>
      <p role="status" class="draft-length">
        {length} / {limit} UTF-8 bytes
        {draft !== safe ? ' · Shorten the sentence or remove invalid characters.' : ''}
      </p>
      <button
        class="primary"
        type="button"
        disabled={!draft.length || draft !== safe}
        onClick={() => {
          submit(draft)
          close()
        }}
      >
        Use this text
        <Icon id="arrow" />
      </button>
    </Modal>
  )
}

/** Roving focus keeps a large byte alphabet out of the main tab order. */
export function Tokens({
  data,
  probabilities,
  current,
  select,
  after = false,
  base = 0,
}: {
  data: Bytes
  probabilities: number[]
  current: number
  select: (n: number) => void
  after?: boolean
  base?: number
}) {
  const rack = useRef<HTMLFieldSetElement>(null)
  const end = base + data.length - (after ? 0 : 1)
  const buttons = Array.from({ length: end - base + 1 }, (_, i) => i + base)
  function move(i: number) {
    if (i < base || i > end) return
    select(i)
    rack.current?.querySelectorAll('button')[i - base]?.focus()
  }
  return (
    <fieldset ref={rack} class="tokens" aria-label="Pick a byte">
      {buttons.map((i) => {
        const b = data[i - base]
        const tail = i === base + data.length
        const p = probabilities[i - base]
        const bits = p ? -Math.log2(p) : 0
        return (
          <button
            type="button"
            key={i}
            tabIndex={i === current ? 0 : -1}
            aria-label={
              tail
                ? 'Uncoded next prediction'
                : `Byte ${i + 1}, ${named(b)}, hex ${hex(b)}${p ? `, ${bits.toFixed(2)} bits` : ''}`
            }
            aria-pressed={current === i}
            class={tail ? 'end-token' : b < 32 || b >= 127 ? 'hex-token' : ''}
            style={{ '--surprise': `${100 * Math.min(1, bits / 16)}%` }}
            onClick={() => select(i)}
            onKeyDown={(e) => {
              if (!['Home', 'End', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return
              e.preventDefault()
              move(
                e.key === 'Home'
                  ? base
                  : e.key === 'End'
                    ? end
                    : i + (e.key === 'ArrowLeft' ? -1 : 1),
              )
            }}
          >
            {tail ? '?' : glyph(b)}
          </button>
        )
      })}
    </fieldset>
  )
}
export function Shared({ extra = false }: { extra?: boolean }) {
  return (
    <Fold label="What the receiver already has">
      <p>
        {MODEL_NAME} has {fmt(PARAMS)} parameters. The shared {bytes(TRANSFORMER_BYTES)} file
        includes its eight-byte header, integer embeddings, projections and lookup table. Both ends
        run the same frozen model. Its weights encode statistical patterns. They do not guarantee
        exact recovery of the training books.
      </p>
      {extra && (
        <p>
          The six-byte-context network in room 05 needs {bytes(MODEL_BYTES)}. Gzip and the adaptive
          pair predictor need no pretrained weights. The pair predictor starts each packet with half
          a count per possible next byte in each context, then learns from the preceding bytes in
          that packet.
        </p>
      )}
      <p>
        Both museum networks trained on the same 329,648 bytes from{' '}
        <em>Alice’s Adventures in Wonderland</em> and <em>The Time Machine</em>. Decoder software is
        assumed installed for all methods. A byte is one token. There is no vocabulary file or
        out-of-vocabulary symbol.
      </p>
      <p>
        <a href="/mind/transformer.json" download>
          Model record
        </a>{' '}
        ·{' '}
        <a href="/mind/transformer.bin" download>
          Download MTF1
        </a>{' '}
        · CC0 1.0
      </p>
      <p class="mono">SHA-256 · {TRANSFORMER_HASH}</p>
    </Fold>
  )
}

export function Receipt({
  packet,
  source,
  slug,
  custom = false,
}: {
  packet: Coded
  source: Bytes
  slug: string
  custom?: boolean
}) {
  const { coder, ideal, wire, header, bits, padding } = packet
  const name = `${slug}-${coder}.${EXT[coder]}`
  return (
    <div class="receipt">
      <div class="spread">
        <h3>{NAMES[coder]}</h3>
        <span class="verified">
          <Icon id="check" size={17} />
          {bytes(source.length)} verified
        </span>
      </div>
      <Facts
        pairs={[
          ['Input', `${bytes(source.length)} · ${fmt(source.length * 8)} bits`],
          ...(ideal === null
            ? []
            : ([
                ['Ideal total', `${ideal.toFixed(2)} bits`],
                ['Cross-entropy', `${(ideal / source.length).toFixed(3)} bits/byte`],
              ] as [string, string][])),
          [ideal === null ? 'DEFLATE member body' : 'Code incl. termination', `${fmt(bits)} bits`],
          [
            ideal === null ? 'Header + trailer' : 'Header + padding',
            ideal === null ? `${header} B` : `${header * 8} + ${padding} bits`,
          ],
          ['Whole packet', `${bytes(wire.length)} · ${fmt(8 * wire.length)} bits`],
          ...(ideal === null
            ? []
            : ([['Above ideal', `${(8 * wire.length - ideal).toFixed(2)} bits`]] as [
                string,
                string,
              ][])),
          ['Shared weights', bytes(cost[coder])],
        ]}
      />
      <p class="muted">
        {ideal === null
          ? 'The full DEFLATE stream includes block headers and alignment. Gzip adds a 10-byte header and an 8-byte trailer.'
          : 'The four-byte format tag selects the predictor. A four-byte count stops decoding. The arithmetic coder emits two final bits beyond its renormalizations, then pads with zeros to a whole byte.'}
      </p>
      <Actions>
        <Download onClick={() => save(wire, name)}>Save packet</Download>
        <Download onClick={() => save(source, `${slug}.bin`)}>Save input</Download>
      </Actions>
      {custom && <p class="muted">Downloads contain your text or a reversible encoding of it.</p>}
      <Fold label="Read the packet in hex">
        <p class="mono">{hexText(wire)}</p>
      </Fold>
    </div>
  )
}
