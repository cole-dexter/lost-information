import { D, type Trace } from './transformer.ts'

export type XYZ = [number, number, number]

/** A single PCA frame for all four depths of the current context. Center the
 * unit-length residuals, diagonalize the 32×32 scatter matrix by Jacobi sweeps,
 * order by eigenvalue and orient the largest absolute loading positive.
 * This visualization never feeds either entropy coder. */
export function projectStates(rows: Trace[]) {
  if (!rows.length) throw new Error('No states to project')
  const points = rows.flatMap((row) =>
    row.states.map((state) => {
      const norm = Math.hypot(...state) || 1
      return Float64Array.from(state, (x) => x / norm)
    }),
  )
  const mean = new Float64Array(D)
  for (const point of points) for (let j = 0; j < D; j++) mean[j] += point[j] / points.length
  const matrix = new Float64Array(D * D),
    axes = new Float64Array(D * D)
  for (let i = 0; i < D; i++) axes[i * D + i] = 1
  for (const point of points) {
    for (let j = 0; j < D; j++) point[j] -= mean[j]
    for (let i = 0; i < D; i++) for (let j = 0; j < D; j++) matrix[i * D + j] += point[i] * point[j]
  }
  for (let sweep = 0; sweep < 28; sweep++) {
    let rotated = false
    for (let p = 0; p < D; p++)
      for (let q = p + 1; q < D; q++) {
        const x = matrix[p * D + q]
        if (Math.abs(x) < 1e-12) continue
        rotated = true
        const a = matrix[p * D + p],
          b = matrix[q * D + q]
        const tau = (b - a) / (2 * x)
        const t = (tau < 0 ? -1 : 1) / (Math.abs(tau) + Math.sqrt(1 + tau * tau))
        const c = 1 / Math.sqrt(1 + t * t),
          s = t * c
        for (let k = 0; k < D; k++) {
          const kp = k * D + p,
            kq = k * D + q
          if (k !== p && k !== q) {
            const v = matrix[kp],
              w = matrix[kq]
            matrix[kp] = matrix[p * D + k] = c * v - s * w
            matrix[kq] = matrix[q * D + k] = s * v + c * w
          }
          const v = axes[kp],
            w = axes[kq]
          axes[kp] = c * v - s * w
          axes[kq] = s * v + c * w
        }
        matrix[p * D + p] = a - t * x
        matrix[q * D + q] = b + t * x
        matrix[p * D + q] = matrix[q * D + p] = 0
      }
    if (!rotated) break
  }
  const values = Array.from({ length: D }, (_, i) => Math.max(0, matrix[i * D + i]))
  const total = values.reduce((a, b) => a + b, 0)
  const columns = Array.from({ length: D }, (_, i) => i)
    .sort((a, b) => values[b] - values[a])
    .slice(0, 3)
  const basis = columns.map((col) => {
    const v = Array.from({ length: D }, (_, j) => axes[j * D + col])
    const main = v.reduce((best, x) => (Math.abs(x) > Math.abs(best) ? x : best), 0)
    return v.map((x) => (main < 0 ? -x : x))
  })
  const projected = points.map(
    (point) => basis.map((axis) => axis.reduce((sum, x, i) => sum + x * point[i], 0)) as XYZ,
  )
  return {
    positions: rows.map((row, i) =>
      row.states.map((_, depth) => projected[i * row.states.length + depth]),
    ),
    variance: columns.map((i) => values[i] / (total || 1)),
    basis,
    mean: Array.from(mean),
  }
}
