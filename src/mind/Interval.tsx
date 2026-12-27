import { HEADER } from '../codec/arithmetic.ts'
import { fmt } from '../ui/common.tsx'
import { Decision, Fold, Section } from '../wings/elements.tsx'
import { named, prob } from './Bytes.tsx'
import type { Thought } from './coding.ts'

function Strip({ title, lo, hi }: { title: string; lo: number; hi: number }) {
  return (
    <div class="interval-strip">
      <div class="spread">
        <span>{title}</span>
        <span class="mono">
          {fmt(lo)} – {fmt(hi)}
        </span>
      </div>
      <div aria-hidden="true">
        <span
          style={{ left: `${(100 * lo) / 2 ** 32}%`, width: `${(100 * (hi + 1 - lo)) / 2 ** 32}%` }}
        />
      </div>
    </div>
  )
}

/** Read emitted bits directly from the real packet. Header and byte alignment
 * are accounted separately. Selecting the uncoded row shows termination. */
export function Interval({
  result,
  index,
  select,
}: {
  result: Thought
  index: number
  select: (n: number) => void
}) {
  const { intervals, data, packet, trace } = result
  const last = intervals[intervals.length - 1]
  const step = intervals[index]
  const prev = intervals[index - 1]
  const start = prev?.written ?? 0
  const end = step?.written ?? packet.bits
  const first = Math.max(0, start - 24)
  const stop = Math.min(packet.bits, end + 24)
  const body = Array.from(packet.wire.subarray(HEADER), (byte) => byte.toString(2).padStart(8, '0'))
    .join('')
    .slice(0, packet.bits)
  const byte = data[index]
  const cdf = trace[index].cdf
  const p = packet.probabilities[index]
  const current = step ? `${index + 1} · ${named(byte)}` : 'Termination'
  const chosen = step ?? last
  return (
    <Section
      tag="Inside the arithmetic coder"
      title={
        <>
          When does a bit <em>leave?</em>
        </>
      }
    >
      <div class="explanation-pair coding-range">
        <div>
          <Decision
            label="Encoding step"
            min={1}
            max={intervals.length + 1}
            value={index + 1}
            onChange={(n) => select(n - 1)}
            formatted={current}
          />
          <p class="explain">
            {step ? (
              <>
                The model gave {named(byte)}{' '}
                <strong class="amber">
                  {fmt(cdf[byte + 1] - cdf[byte])} of {fmt(cdf[256])} counts
                </strong>{' '}
                ({prob(p)}). The encoder keeps that share of its current range, rounding to whole
                numbers.
              </>
            ) : (
              'The last byte has already narrowed the range. Now the encoder must choose a final bit pattern inside it.'
            )}
          </p>
          <figure class="intervals">
            <Strip title="Before" lo={chosen.low} hi={chosen.high} />
            <Strip title="Kept" lo={chosen.narrowLow} hi={chosen.narrowHigh} />
            <Strip title="Rescaled" lo={chosen.nextLow} hi={chosen.nextHigh} />
            <figcaption>
              {!step && 'Last coded byte. '}All three strips span 0 to 4,294,967,295. A hairline
              locates a range narrower than a screen pixel.
            </figcaption>
          </figure>
        </div>
        <div>
          <h3>
            {step
              ? `Byte ${index + 1} · ${(-Math.log2(p)).toFixed(2)} bits of surprise`
              : 'Finish the message'}
          </h3>
          <p class="explain" role="status">
            {step ? (
              <>
                This step wrote{' '}
                <strong class="amber">
                  {end - start} {end - start === 1 ? 'bit' : 'bits'}
                </strong>{' '}
                and left {step.deferred} pending.{' '}
                {prev?.deferred ? `It began with ${prev.deferred} pending. ` : ''}An ideal cost can
                be fractional. Physical bits can arrive in groups.
              </>
            ) : (
              <>
                Finishing wrote {end - start} bits, including {last.deferred} pending. The decoder
                stops at the byte count in the header. The model’s next guess stays out of the
                stream.
              </>
            )}
          </p>
          <p
            class="emitted-bits mono"
            role="img"
            aria-label={`Bits written this step, ${body.slice(start, end) || 'none'}`}
          >
            {first > 0 ? '…' : ''}
            {body.slice(first, start)}
            <mark>{body.slice(start, end) || '∅'}</mark>
            {body.slice(end, stop)}
            {stop < body.length ? '…' : ''}
          </p>
          <p class="muted">
            Gold marks the actual bits written at this step. ∅ means none. {end} of {packet.bits}{' '}
            coded bits written. Header and padding are separate.
          </p>
          <Fold label="Why can a bit wait?">
            <p>
              When the kept numbers all lie in the lower half, they share a leading 0. In the upper
              half they share a 1. Send it, drop it and double the range to work at full precision
              again.
            </p>
            <p>
              A range across the midpoint but inside the middle half needs another rule. The encoder
              zooms in on that middle half and defers a bit. Each pending bit becomes the opposite
              of the next definite bit, or is settled at termination. Both sides rescale in the same
              order.
            </p>
            <p>
              The picture tracks one continuous interval, even when the predictor resets at a
              48-byte boundary. The downloadable trace lists the inclusive integer endpoints after
              each step.
            </p>
          </Fold>
        </div>
      </div>
    </Section>
  )
}
