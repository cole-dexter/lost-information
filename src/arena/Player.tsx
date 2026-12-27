import { useLayoutEffect, useRef } from 'preact/hooks'
import { Icon } from '../ui/common.tsx'
import { Choices } from '../wings/elements.tsx'
import { BINS, DURATION, FRAMES, type Tape, WINDOWS } from './audio.ts'
import { usePlayback } from './playback.ts'

function waveform(ctx: CanvasRenderingContext2D, tape: Tape, w: number, h: number) {
  const fade = ctx.createLinearGradient(0, 0, 0, h)
  fade.addColorStop(0, '#2d7db9')
  fade.addColorStop(0.5, '#d3f5ff')
  fade.addColorStop(1, '#2d7db9')
  ctx.fillStyle = fade
  for (let i = 0; i < w; i += 2) {
    const start = Math.floor((i * FRAMES) / w),
      end = Math.floor(((i + 2) * FRAMES) / w)
    let high = 0,
      low = 0
    for (const ear of tape.samples)
      for (let j = start; j < end; j++) {
        high = Math.max(high, ear[j])
        low = Math.min(low, ear[j])
      }
    ctx.fillRect(i, h * (0.5 - high * 0.5), 1.8, Math.max(1, (high - low) * h * 0.5))
  }
}

function spectrogram(ctx: CanvasRenderingContext2D, tape: Tape) {
  const height = 192
  const pixels = ctx.createImageData(WINDOWS, height)
  for (let i = 0; i < WINDOWS; i++)
    for (let j = 0; j < height; j++) {
      const k = Math.round(2 ** (9 * (1 - j / (height - 1))))
      const index = i * BINS * 2 + k
      const db = (tape.spectrum[index] + tape.spectrum[index + BINS]) / 2
      const t = Math.min(1, Math.max(0, (db + 90) / 90))
      const offset = (j * WINDOWS + i) * 4
      pixels.data[offset] = 8 + t ** 2.45 * 330
      pixels.data[offset + 1] = 14 + t ** 1.45 * 300
      pixels.data[offset + 2] = 21 + Math.sin((Math.PI * t) / 1.25) * 160
      pixels.data[offset + 3] = 255
    }
  ctx.putImageData(pixels, 0, 0)
}
function Scope({ tape, name, time }: { tape: Tape; name: string; time: number }) {
  const wave = useRef<HTMLCanvasElement>(null),
    map = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const a = wave.current?.getContext('2d')
    if (a) {
      a.clearRect(0, 0, 1200, 200)
      waveform(a, tape, 1200, 200)
    }
    const b = map.current?.getContext('2d')
    if (b) spectrogram(b, tape)
  }, [tape])
  return (
    <div class="scope">
      <canvas
        width={1200}
        height={200}
        class="waveform"
        role="img"
        aria-label={`${name} stereo peak waveform`}
        ref={wave}
      />
      <div class="spectral">
        <canvas
          width={WINDOWS}
          height={192}
          role="img"
          aria-label={`${name} spectrogram from 47 hertz to 24 kilohertz`}
          ref={map}
        />
        <span>24 kHz</span>
        <span>1 kHz</span>
        <span>47 Hz</span>
      </div>
      <div class="play-head" style={{ left: `${(100 * time) / DURATION}%` }} />
    </div>
  )
}

export function Player({
  tracks,
  labels,
  initial,
}: {
  tracks: Tape[]
  labels: string[]
  initial: number
}) {
  const { active, time, error, playing, switchTo, toggle, seek } = usePlayback(tracks, initial)
  return (
    <div class="listening">
      {labels.length > 1 ? (
        <Choices
          label="Playback source"
          value={active}
          options={labels.map((n, i) => [i, n] as const)}
          onChange={switchTo}
        />
      ) : (
        <span class="verified">
          <Icon id="check" />
          FLAC matched the original PCM
        </span>
      )}
      <Scope tape={tracks[active]} name={labels[active]} time={time} />
      <div class="transport">
        <button
          type="button"
          class="round"
          onClick={toggle}
          aria-label={playing ? 'Pause recording' : 'Play recording'}
        >
          <Icon id={playing ? 'pause' : 'play'} size={21} />
        </button>
        <input
          type="range"
          class="quality"
          min={0}
          max={DURATION}
          step={0.01}
          value={time}
          aria-label="Playback position"
          aria-valuetext={`${time.toFixed(2)} seconds`}
          style={{ '--level': `${(100 * time) / DURATION}%` }}
          onInput={(e) => seek(e.currentTarget.valueAsNumber)}
        />
        <span class="mono">
          {time.toFixed(2)} / {DURATION.toFixed(2)} s
        </span>
        <button type="button" class="round" onClick={() => seek(0)} aria-label="Return to start">
          <Icon id="reset" />
        </button>
      </div>
      {error && (
        <p role="alert">
          Playback needs Web Audio and sound permission. The waveforms, transcript and files are
          still available.
        </p>
      )}
      <p class="muted">
        Peak envelope across both ears, above. The spectrum below averages left and right in dB,
        from dark (−90 dB) to bright (0 dB) on a log frequency axis. Time runs left to right.
      </p>
    </div>
  )
}
