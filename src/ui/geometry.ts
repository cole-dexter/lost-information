type Point = { x: number; y: number }

const bound = (x: number, low: number, high: number) => Math.min(high, Math.max(low, x))
export const fraction = (value: number) => bound(value, 0, 1)

// Keep the whole image at 1× and preserve square pixels on both axes. Allow
// extra vertical context for pairs. Pad very thin panoramas or narrow portraits
// so the labels, divider and handles remain usable even on a one-row image.
export function camera(aspect: number, host: number, paired: boolean, zoom: number, focus: Point) {
  const content = aspect * (paired ? 2 : 1)
  const ideal = paired ? bound(host, content / zoom, content) : content
  const frame = bound(ideal, Math.min(0.9, host), Math.max(8 / 3, host))
  const scaleX = zoom * Math.min(1, content / frame)
  const scaleY = zoom * Math.min(1, frame / content)
  const width = Math.min(1, 1 / scaleX)
  const height = Math.min(1, 1 / scaleY)
  const x = bound(focus.x, width / 2, 1 - width / 2)
  const y = bound(focus.y, height / 2, 1 - height / 2)
  return {
    frame,
    visible: { x, y, width, height },
    span: Math.min(1, scaleX),
    padded: scaleX < 1 || scaleY < 1,
    style: {
      width: `${100 * scaleX}%`,
      height: `${100 * scaleY}%`,
      left: `${(0.5 - x * scaleX) * 100}%`,
      top: `${(0.5 - y * scaleY) * 100}%`,
    },
  }
}
