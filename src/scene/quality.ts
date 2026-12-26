// Keep the initial still at full resolution. Reduce both fill rate and vertex
// load on sustained slow frames. Require a long stable period before increasing.
const tiers = [
  { pixels: 1, points: 1 },
  { pixels: 0.8, points: 0.78 },
  { pixels: 0.65, points: 0.56 },
  { pixels: 0.49, points: 0.4 },
] as const

export function adaptiveQuality() {
  let tier = 0
  let slow = 0
  let fast = 0
  return {
    current(moving: boolean) {
      return tiers[moving ? tier : 0]
    },
    observe(ms: number) {
      slow = ms > 55 ? slow + (ms > 100 ? 2 : 1) : Math.max(0, slow - 1)
      fast = ms < 40 ? fast + 1 : 0
      if (slow >= 10 && tier < tiers.length - 1) tier++
      else if (fast >= 150 && tier > 0) tier--
      else return false
      slow = fast = 0
      return true
    },
  }
}
