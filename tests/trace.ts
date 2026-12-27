import { createHash } from 'node:crypto'

// Same byte order as the NumPy oracle. Attention is flattened in head order.
// Exclude plotting coordinates and floating-point annotations from this digest.
export type MeasuredRow = {
  states: ArrayLike<number>[]
  attention: ArrayLike<number>[]
  logits: ArrayLike<number>
  cdf: ArrayLike<number>
}

export function traceHash(rows: MeasuredRow[]) {
  const hash = createHash('sha256')
  for (const r of rows) {
    function add(v: ArrayLike<number>) {
      const data = Buffer.alloc(v.length * 4)
      for (let i = 0; i < v.length; i++) data.writeInt32LE(v[i], i * 4)
      hash.update(data)
    }
    add(r.states[0])
    r.attention.forEach((a, i) => {
      add(a)
      add(r.states[i + 1])
    })
    add(r.logits)
    add(r.cdf)
  }
  return hash.digest('hex')
}
