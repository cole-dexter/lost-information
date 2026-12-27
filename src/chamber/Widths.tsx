import { useMemo, useState } from 'preact/hooks'
import type { Raster } from '../codec/pixels.ts'
import { bytes, saveJSON } from '../ui/common.tsx'
import { Photo } from '../ui/Inspect.tsx'
import { Actions, Choices, Download, Fold, Select, Waiting } from '../wings/elements.tsx'
import { useResource } from '../wings/resource.ts'
import { cropError, inspectCrop, SIDE } from './crop.ts'
import { provenance, type Records, type Subject, seeds, type Vault } from './records.ts'

const options = seeds.map((seed) => [seed, `Seed ${seed}`] as const)
const scopes = [
  ['pixel', 'Center pixel'],
  ['square', 'Crop'],
  ['whole', 'Whole image'],
] as const
type Scope = (typeof scopes)[number][0]
type Props = {
  records: Records
  vault: Vault
  specimen: Subject
  reference: Raster
  initial: number
  detail: { name: string; x: number; y: number }
}

function Results({ records, vault, specimen, reference, initial, detail }: Props) {
  const [seed, choose] = useState(initial)
  const [scope, select] = useState<Scope>('pixel')
  const { name, x, y } = detail
  const task = useMemo(() => () => vault.byWidth(seed), [vault, seed])
  const { data, error, retry } = useResource(task)
  const original = useMemo(() => inspectCrop(reference, x, y), [reference, x, y])
  const rows = useMemo(
    () =>
      data?.map(({ frame, ...record }) => {
        const view = inspectCrop(frame, x, y)
        return { ...view, ...record, ...cropError(original, view) }
      }),
    [data, original, x, y],
  )
  const best = (area: Scope) => {
    if (!rows) return []
    const min = Math.min(...rows.map((row) => row[area]))
    return rows.filter((row) => row[area] === min).map((row) => row.width)
  }
  const closest = best(scope)
  const overall = best('whole')
  const label = (widths: number[]) => widths.map((w) => `${w} px`).join(' and ')
  return (
    <div class="width-study">
      <div class="spread">
        <h3>Do more bytes help every pixel?</h3>
        <Select label="Fixed seed" options={options} value={seed} onChange={choose} />
      </div>
      <p class="explain">
        This time the model starts from the same noise. The evidence changes. Each crop shows the
        same {SIDE} × {SIDE} square at the original location. Every packet includes four seed bytes.
      </p>
      <div class="spread">
        <span class="exhibit-label">
          {name} · X {x}, Y {y}
        </span>
        <Choices label="Measure error over" value={scope} options={scopes} onChange={select} />
      </div>
      {rows ? (
        <>
          <div class={`crop-study width-strip ${scope === 'pixel' ? 'spotlight' : ''}`}>
            <figure>
              <div class="width-detail">
                <Photo frame={original.crop} label={`Reference ${name}, ${SIDE} × ${SIDE}`} />
              </div>
              <figcaption>
                <strong>Original</strong>
                <span>Center RGB</span>
                <span>{original.rgb.join(' ')}</span>
              </figcaption>
            </figure>
            {rows.map((row) => (
              <figure key={row.width}>
                <div class="width-detail">
                  <Photo frame={row.crop} label={`${name} from ${row.width} px, seed ${seed}`} />
                </div>
                <figcaption>
                  <strong>
                    {row.width} px · {bytes(row.bytes)}
                  </strong>
                  <span>RGB {row.rgb.join(' ')}</span>
                  <span class={closest.includes(row.width) ? 'amber best-error' : ''}>
                    MAE {row[scope].toFixed(3)}
                  </span>
                </figcaption>
              </figure>
            ))}
          </div>
          <p role="status" class="explain">
            <strong class="amber">{label(closest)}</strong> {closest.length === 1 ? 'is' : 'are'}{' '}
            closest on{' '}
            {scope === 'pixel'
              ? 'this pixel'
              : scope === 'square'
                ? 'this crop'
                : 'the whole image'}
            .{' '}
            {scope !== 'whole' && label(closest) !== label(overall)
              ? `Across the entire photograph the lowest mean error comes from ${label(overall)}. A local match can happen by chance.`
              : 'Try a different detail, seed or measurement area. A lower average can still hide individual mistakes.'}
          </p>
          <Actions>
            <Download
              onClick={() =>
                saveJSON(
                  {
                    ...provenance(records, specimen),
                    seed,
                    scope,
                    closest,
                    crop: { ...detail, side: SIDE, rgb: original.rgb },
                    widths: rows.map(({ crop: _, ...entry }) => entry),
                    units:
                      'Exact packet bytes. RGB8 mean absolute error over the center pixel, square and whole photograph. Widths in pixels. All digests SHA-256.',
                  },
                  `${specimen.id}-widths-${seed}.json`,
                )
              }
            >
              Save width comparison
            </Download>
          </Actions>
        </>
      ) : (
        <Waiting
          label="Verifying the three conditions and reconstructions…"
          error={error}
          retry={retry}
        />
      )}
    </div>
  )
}

// Keep the optional extra image downloads behind the visitor's decision.
export function Widths(props: Props) {
  const [open, setOpen] = useState(false)
  return (
    <Fold label="Compare one seed across three widths" onToggle={setOpen}>
      {open && <Results {...props} />}
    </Fold>
  )
}
