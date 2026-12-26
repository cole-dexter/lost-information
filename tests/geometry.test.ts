import assert from 'node:assert/strict'
import test from 'node:test'
import { camera } from '../src/ui/geometry.ts'

test('the camera keeps square pixels, the selected point and a usable frame at every zoom', () => {
  const epsilon = 1e-9
  for (const aspect of [1 / 768, 1 / 8, 3 / 4, 1, 4 / 3, 16 / 9, 8, 768]) {
    for (const host of [0.78, 1.23, 1.55, 3.1]) {
      for (const paired of [true, false]) {
        for (const zoom of [1, 4, 8]) {
          for (const focus of [
            { x: 0, y: 1 },
            { x: 1, y: 0 },
            { x: 0.83, y: 0.43 },
          ]) {
            const { frame, style, visible, span } = camera(aspect, host, paired, zoom, focus)
            const width = Number.parseFloat(style.width)
            const height = Number.parseFloat(style.height)
            const ratio = ((width / height) * frame) / (paired ? 2 : 1)
            assert.ok(Math.abs(ratio - aspect) < epsilon)
            assert.ok(frame >= Math.min(host, 0.9) && frame <= Math.max(host, 8 / 3))
            assert.ok(span > 0 && span <= 1)
            assert.ok(Math.abs(focus.x - visible.x) <= visible.width / 2 + epsilon)
            assert.ok(Math.abs(focus.y - visible.y) <= visible.height / 2 + epsilon)
            if (zoom === 1) {
              assert.equal(visible.width, 1)
              assert.equal(visible.height, 1)
            }
          }
        }
      }
    }
  }
})
