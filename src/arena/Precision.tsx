import runs from '../../docs/xeon-8370c.json' with { type: 'json' }
import { bytes, fmt, saveJSON } from '../ui/common.tsx'
import { Actions, Download, Facts, Fold } from '../wings/elements.tsx'
import type { Gallery } from './records.ts'

type Item = Gallery['pairs'][number]
type Point = { x: number; y: number }

export function Precision({ item, inspect }: { item: Item; inspect: (point: Point) => void }) {
  const row = Object.values(runs).find((v) => v.packetSha256 === item.model.wire.sha256)
  if (!row?.example) return null
  const { difference, example } = row
  return (
    <Fold label="Can two computers disagree?">
      <div class="explanation-pair">
        <div>
          <p>
            We encoded level {item.level} on two Xeon processors. The packets matched, all{' '}
            {bytes(item.model.wire.bytes)}. When we decoded them, {fmt(difference.channels)} of the
            1,327,104 color values differed by one level each.
          </p>
          <p class="explain">
            The same weights and software can still round a floating-point result differently. These
            two runs show the size of the difference here. They do not pinpoint its cause. Scores
            and pictures use the first run.
          </p>
        </div>
        <div>
          <Facts
            pairs={[
              ['Changed pixel nearest center', `X ${example.x} · Y ${example.y}`],
              ['Exhibit · 8573C', `RGB ${example.display.join(' ')}`],
              ['Second run · 8370C', `RGB ${example.measured.join(' ')}`],
            ]}
          />
          <Actions>
            <button type="button" class="text-action" onClick={() => inspect(example)}>
              Find this pixel
            </button>
            <Download onClick={() => saveJSON(runs, 'xeon-8370c.json')}>
              Save CPU comparison
            </Download>
          </Actions>
        </div>
      </div>
    </Fold>
  )
}
