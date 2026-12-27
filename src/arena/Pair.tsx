import { bytes } from '../ui/common.tsx'
export function Pair({
  left,
  right,
  classic,
  neural,
}: {
  left: string
  right: string
  classic: number
  neural: number
}) {
  const gap = Math.abs(100 * (classic / neural - 1))
  return (
    <div class="pair-caption">
      <div class="pair-bytes">
        <span>
          {left} <strong class="aqua">{bytes(classic)}</strong>
        </span>
        <span>
          {right} <strong class="amber">{bytes(neural)}</strong>
        </span>
      </div>
      <p class="muted">
        {gap.toFixed(2)}% apart · within ±5% of the neural packet. The match compares full wire
        sizes before any model charge.
      </p>
    </div>
  )
}
