import type { Bytes } from '../codec/pixels.ts'
import type { Thought } from './coding.ts'
import { attentionRow, probability } from './transformer.ts'

/** Only substitute printable single-byte characters so that every UTF-8
 * boundary, position and reset in the original remains in the comparison. */
export const printableASCII = (value: number) =>
  Number.isInteger(value) && value >= 32 && value <= 126
export function editByte(data: Bytes, at: number, value: number) {
  if (!printableASCII(value) || !printableASCII(data[at]) || data[at] === value)
    throw new Error('Select a different printable ASCII byte')
  const changed = new Uint8Array(data)
  changed[at] = value
  return changed
}

export function intervention(
  base: Thought,
  edited: Thought,
  index: number,
  at: number,
  layer: number,
  head: number,
) {
  const bytes = base.data
  if (
    !Number.isInteger(at) ||
    at < 0 ||
    at >= index ||
    !Number.isInteger(index) ||
    index >= bytes.length ||
    bytes.length !== edited.data.length ||
    bytes.some((b, i) => (b !== edited.data[i]) !== (i === at)) ||
    !Number.isInteger(layer) ||
    layer < 0 ||
    layer > 3 ||
    !Number.isInteger(head) ||
    head < 0 ||
    head > 3
  )
    throw new Error('Expected a single changed byte before the coded target')
  const row = base.trace[index]
  const start = index - row.position
  const col = at + 1 - start
  const visible = at >= start
  const before = base.packet.probabilities[index]
  const after = edited.packet.probabilities[index]
  const changes = Array.from({ length: 256 }, (_, byte) => {
    const a = probability(row.cdf, byte)
    const b = probability(edited.trace[index].cdf, byte)
    return { byte, a, b, change: b - a }
  }).sort((a, b) => Math.abs(b.change) - Math.abs(a.change) || a.byte - b.byte)
  const distance = changes.reduce((sum, p) => sum + Math.abs(p.change), 0) / 2
  const attention = (run: Thought) =>
    visible && layer > 0 ? attentionRow(run.trace[index], layer - 1, head)[col] : null
  return {
    at,
    index,
    start,
    visible,
    layer,
    head,
    before,
    after,
    deltaBits: Math.log2(before / after),
    attentionBefore: attention(base),
    attentionAfter: attention(edited),
    distance,
    largestChanges: changes.slice(0, 4),
  }
}
