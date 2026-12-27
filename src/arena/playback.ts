import { useLayoutEffect, useRef, useState } from 'preact/hooks'
import { CHANNELS, DURATION, FRAMES, RATE, type Tape } from './audio.ts'

type Deck = {
  context?: AudioContext
  node?: AudioBufferSourceNode
  offset: number
  started: number
  frame: number
  version: number
}
function position(deck: Deck) {
  if (!deck.node || !deck.context) return deck.offset
  return Math.min(DURATION, Math.max(0, deck.context.currentTime - deck.started + deck.offset))
}
function halt(deck: Deck) {
  deck.version++
  cancelAnimationFrame(deck.frame)
  deck.offset = position(deck)
  if (deck.node) {
    deck.node.onended = null
    deck.node.stop()
    deck.node.disconnect()
    deck.node = undefined
  }
  return deck.offset
}

/** No autoplay. Switch to a different verified replay at the same logical time.
 * Key the player by rate so leaving a pair releases the context and its buffers. */
export function usePlayback(tapes: Tape[], initial: number) {
  const [active, set] = useState(initial)
  const [time, update] = useState(0)
  const [playing, on] = useState(false)
  const [error, fail] = useState(false)
  const ref = useRef<Deck>({ offset: 0, started: 0, frame: 0, version: 0 })
  useLayoutEffect(() => {
    const deck = ref.current
    function check() {
      if (document.hidden || document.querySelector('dialog[open]')) {
        update(halt(deck))
        on(false)
      }
    }
    document.addEventListener('visibilitychange', check)
    document.addEventListener('focusin', check)
    return () => {
      document.removeEventListener('visibilitychange', check)
      document.removeEventListener('focusin', check)
      halt(deck)
      void deck.context?.close().catch(() => {})
    }
  }, [])
  async function play(i: number) {
    const d = ref.current
    halt(d)
    const ticket = d.version
    try {
      fail(false)
      d.context ??= new AudioContext()
      const context = d.context
      if (context.state !== 'running') await context.resume()
      if (d.version !== ticket) return
      const buffer = context.createBuffer(CHANNELS, FRAMES, RATE)
      for (const [c, ear] of tapes[i].samples.entries()) buffer.copyToChannel(ear, c)
      const source = context.createBufferSource()
      source.buffer = buffer
      source.connect(context.destination)
      if (d.offset >= DURATION - 0.001) d.offset = 0
      d.started = context.currentTime
      source.onended = () => {
        if (ticket !== d.version) return
        source.disconnect()
        cancelAnimationFrame(d.frame)
        d.node = undefined
        d.offset = 0
        on(false)
        update(0)
      }
      source.start(0, d.offset)
      d.node = source
      on(true)
      const tick = () => {
        if (ticket !== d.version) return
        update(position(d))
        d.frame = requestAnimationFrame(tick)
      }
      tick()
    } catch {
      if (ticket === d.version) {
        halt(d)
        on(false)
        fail(true)
      }
    }
  }
  function pause() {
    update(halt(ref.current))
    on(false)
  }
  function seek(t: number) {
    const d = ref.current
    halt(d)
    d.offset = t
    update(t)
    if (playing && t < DURATION) void play(active)
    else on(false)
  }
  function switchTo(i: number) {
    if (i === active) return
    set(i)
    if (playing) void play(i)
    else halt(ref.current)
  }
  return {
    active,
    time,
    playing,
    error,
    seek,
    switchTo,
    toggle: () => (playing ? pause() : void play(active)),
  }
}
