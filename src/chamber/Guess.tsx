import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import { Photo } from '../ui/Inspect.tsx'
import { Section, Select } from '../wings/elements.tsx'
import { comparePatch, patch, SIDE } from './crop.ts'
import { details } from './Guide.tsx'
import type { Proof, Records, Subject, Vault } from './records.ts'
import { Widths } from './Widths.tsx'

type Props = {
  specimen: Subject
  records: Records
  vault: Vault
  detail: number
  change: (i: number) => void
  proof?: Proof
  reveal: () => void
  revealed: boolean
  trial: string
}

export function Guess({
  specimen,
  records,
  vault,
  detail,
  change,
  proof,
  reveal,
  revealed,
  trial,
}: Props) {
  const [picked, set] = useState<{ seed: number; trial: string }>()
  const [name, x, y] = details[specimen.id][detail]
  const selection = useMemo(() => {
    if (!proof) return null
    const pair = [proof.one, proof.two].map(({ draw, frame }) => ({
      seed: draw.seed,
      crop: patch(frame, x, y),
    }))
    const source = proof.ref && patch(proof.ref, x, y)
    const score = source && comparePatch(source, pair[0].crop, pair[1].crop)
    return { pair, source, score }
  }, [proof, x, y])
  const result = useRef<HTMLParagraphElement>(null)
  const first = useRef<HTMLButtonElement>(null)
  const repeat = useRef(false)
  const pending = useRef(false)
  const choice = picked?.trial === trial && revealed ? picked.seed : undefined
  useLayoutEffect(() => {
    if (!revealed) {
      pending.current = false
      set(undefined)
      if (repeat.current && selection) {
        repeat.current = false
        first.current?.focus({ preventScroll: true })
        first.current?.scrollIntoView({ block: 'nearest' })
      }
    }
    if (pending.current && selection?.score && choice !== undefined) {
      pending.current = false
      result.current?.focus({ preventScroll: true })
      result.current?.scrollIntoView({ block: 'nearest' })
    }
  }, [choice, selection, revealed])
  const score = selection?.score
  const best = selection && score && score.best !== null ? selection.pair[score.best].seed : null
  return (
    <Section
      tag={`A closer look · ${SIDE} × ${SIDE} pixels`}
      title={
        revealed ? (
          <>
            What did you <em>see?</em>
          </>
        ) : (
          <>
            Which crop looks <em>closer?</em>
          </>
        )
      }
      aside={
        <Select
          label="Detail"
          value={detail}
          options={details[specimen.id].map(([label], i) => [i, label] as const)}
          onChange={change}
        />
      }
    >
      <div class="crop-question">
        <div class={`crop-study ${selection?.source ? 'with-reference' : ''}`}>
          {selection?.pair.map(({ seed, crop }, i) => (
            <figure key={seed}>
              <Photo frame={crop} label={`${name} crop, seed ${seed}`} />
              <figcaption>
                {score ? (
                  <>
                    <strong class={choice === seed ? 'amber' : ''}>Seed {seed}</strong>
                    <span>MAE {(i === 0 ? score.first : score.second).toFixed(3)}</span>
                  </>
                ) : (
                  <button
                    class="underlined"
                    ref={i === 0 ? first : undefined}
                    type="button"
                    onClick={() => {
                      pending.current = true
                      set({ seed, trial })
                      reveal()
                    }}
                  >
                    Pick {seed}
                  </button>
                )}
              </figcaption>
            </figure>
          ))}
          {selection?.source && (
            <figure>
              <Photo frame={selection.source} label={`${name} crop, original`} />
              <figcaption>
                <strong>Original</strong>
                <span>
                  X {x}, Y {y}
                </span>
              </figcaption>
            </figure>
          )}
        </div>
        <div>
          <h3>{name}</h3>
          <p class="explain" ref={result} tabIndex={-1} role="status">
            {score ? (
              <>
                {choice !== undefined && (
                  <>
                    You picked <strong class="amber">seed {choice}</strong>.{' '}
                  </>
                )}
                {best === null ? (
                  'The two crops have equal average error.'
                ) : (
                  <>Seed {best} is closer on average in this square.</>
                )}
              </>
            ) : revealed ? (
              'Checking the original…'
            ) : (
              'Which version do you think will be closer to the photograph? Pick one to reveal the original.'
            )}
          </p>
          <p class="muted">
            We measure mean absolute error (MAE) across the red, green and blue values in this crop.
            A lower error here needn’t mean a more convincing picture, or a closer match elsewhere.
          </p>
          {score && (
            <button
              class="text-action"
              type="button"
              onClick={() => {
                repeat.current = true
                reveal()
              }}
            >
              Hide reference and compare again
            </button>
          )}
        </div>
      </div>
      {proof?.ref && (
        <Widths
          records={records}
          vault={vault}
          specimen={specimen}
          initial={choice ?? proof.one.draw.seed}
          reference={proof.ref}
          detail={{ name, x, y }}
        />
      )}
    </Section>
  )
}
