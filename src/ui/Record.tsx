import { defaultDecodeOptions, defaultEncodeOptions } from '@jsquash/jpeg/meta.js'
import type { ComponentChildren } from 'preact'
import { measure, type Raster, type Result } from '../codec/pixels.ts'
import { type Collection, ORIGINAL, REFERENCE } from '../collection.ts'
import { bytes, type Chapter, fmt, Icon, Modal, pct, save, saveJSON } from './common.tsx'

export type ImageMode = Exclude<Chapter, 'language'>
const extensions = { lossless: 'rgb.gz', lossy: 'jpg', learned: 'mif', generative: 'seed-png' }
const formats = {
  lossless: 'Gzip with RGB8 dimensions',
  lossy: 'MozJPEG',
  learned: 'MIF1 · CompressAI',
  generative: 'PNG condition and seed',
}
export const fidelity = (psnr: number | null) => (psnr === null ? '∞' : `${psnr.toFixed(2)} dB`)

export function Row({ term, children }: { term: string; children: ComponentChildren }) {
  return (
    <div>
      <dt>{term}</dt>
      <dd>{children}</dd>
    </div>
  )
}

type Props = {
  close: () => void
  source: Raster
  result: Result
  mode: ImageMode
  collection?: Collection
  index: number
  target?: number
  localSize?: number
  left: Raster
  peerBytes?: number
  leftLabel: string
  rightLabel: string
}
export function RecordModal({
  source,
  result,
  mode,
  collection,
  index,
  target,
  localSize,
  close,
  left,
  peerBytes,
  leftLabel,
  rightLabel,
}: Props) {
  const { metrics, wire } = result
  const pixels = source.width * source.height
  const learned = mode === 'learned' ? collection?.learned.levels[index] : undefined
  const diffusion = mode === 'generative' ? collection?.diffusion : undefined
  const peer = source !== left ? measure(left, result.decoded) : undefined
  const leftVsSource = peer ? measure(source, left) : undefined
  const sample = diffusion?.samples[index]
  const display = learned?.output ?? sample?.output
  const base =
    'museum-' +
    mode +
    (sample
      ? `-${sample.seed}`
      : learned
        ? `-q${learned.quality}`
        : result.quality
          ? `-q${result.quality}`
          : '')
  const exportData = () => {
    saveJSON(
      {
        mode,
        format: formats[mode],
        source: localSize ? 'Local file' : 'Morpho helenor',
        sourceFileBytes: localSize ?? ORIGINAL.bytes,
        runtime: collection?.runtime,
        original: localSize ? undefined : ORIGINAL,
        reference: localSize ? undefined : REFERENCE,
        width: source.width,
        height: source.height,
        rawRGBBytes: source.rgb.length,
        payloadBytes: wire.length,
        bitsPerPixel: (8 * wire.length) / pixels,
        targetBytes: target,
        quality: result.quality,
        encoding:
          mode === 'lossless'
            ? {
                library: 'fflate 0.8.4',
                gzip: { level: 6, mtime: 0 },
                input: 'uint16be width, uint16be height, then row-major RGB8',
              }
            : mode === 'lossy'
              ? {
                  library: '@jsquash/jpeg 1.6.0',
                  encode: { ...defaultEncodeOptions, quality: result.quality },
                  decode: defaultDecodeOptions,
                }
              : undefined,
        sourceComparison: metrics,
        psnrConvention: 'null means zero squared error (+infinity)',
        additionalComparison: peer
          ? { left: leftLabel, leftBytes: peerBytes, leftVsSource, right: rightLabel, ...peer }
          : undefined,
        codec: learned
          ? {
              model: collection?.learned.model,
              version: collection?.learned.version,
              objective: collection?.learned.objective,
              headerBytes: collection?.learned.headerBytes,
              level: learned,
            }
          : undefined,
        generation: diffusion
          ? {
              model: diffusion.model,
              revision: diffusion.revision,
              version: diffusion.version,
              output: sample?.output,
              seed: sample?.seed,
              condition: diffusion.condition,
              width: diffusion.width,
              height: diffusion.height,
              weightsBytes: diffusion.weightsBytes,
              steps: diffusion.steps,
              eta: diffusion.eta,
              scheduler: diffusion.scheduler,
              seedBytes: diffusion.seedBytes,
              dependencies: diffusion.files,
            }
          : undefined,
      },
      `${base}.json`,
    )
  }
  return (
    <Modal title="Measurement record" close={close}>
      <section class="note">
        <h3>Reference</h3>
        <p>
          {localSize
            ? 'Your local photo. The browser applies orientation, composites transparency over white and fits it within 768 × 768 without enlarging.'
            : 'Common morpho, photographed by Nosferattus. We resized the CC0 JPEG once and stored that reference as a lossless PNG.'}
        </p>
        <dl class="facts">
          <Row term="Input file">{bytes(localSize ?? ORIGINAL.bytes)}</Row>
          {!localSize && <Row term="Reference PNG">{bytes(REFERENCE.bytes)}</Row>}
          <Row term="Reference pixels">
            {source.width} × {source.height}
          </Row>
          <Row term="RGB8 · 3 bytes/pixel">{bytes(source.rgb.length)}</Row>
        </dl>
        <p>
          All comparisons start at this RGB raster. Camera metadata, original file formatting and
          alpha are outside it.
        </p>
      </section>
      <section class="note">
        <h3>{formats[mode]}</h3>
        {mode === 'lossless' && (
          <p>
            One gzip member wraps two big-endian 16-bit dimensions followed by row-major RGB. We
            decompress and compare every channel locally. The size is determined by this image.
          </p>
        )}
        {mode === 'lossy' && (
          <p>
            MozJPEG via jSquash 1.6.0, progressive, with its tables and headers. A byte target runs
            a bounded search and picks the nearest size tested. Quality is an encoder setting. Even
            at 100, a JPEG can differ from the reference.
          </p>
        )}
        {learned && (
          <p>
            Precomputed with CompressAI {collection?.learned.version}, Ballé factorized prior, MSE
            training, level {learned.quality}. A 9-byte header carries the format, level and
            dimensions. The rest is an actual entropy-coded latent.
          </p>
        )}
        {diffusion && (
          <p>
            Conditional generation with CompVis latent diffusion, precomputed on CPU with Diffusers{' '}
            {diffusion.version}. A bicubic RGB thumbnail is stored as PNG. Our packet prefixes the
            PNG with a 4-byte seed for the specified draw. The model runs 50 DDIM steps at η = 0.
          </p>
        )}
        <dl class="facts">
          {target !== undefined && <Row term="Target">{bytes(target)}</Row>}
          {result.quality !== undefined && <Row term="Quality">{result.quality} / 100</Row>}
          {learned && <Row term="Latent stream">{bytes(wire.length - 9)}</Row>}
          {diffusion && (
            <>
              <Row term="192 × 144 PNG">{bytes(diffusion.condition.bytes)}</Row>
              <Row term="Seed (uint32)">{sample?.seed} · 4 B</Row>
            </>
          )}
          <Row term="Actual packet">{bytes(wire.length)}</Row>
          <Row term="Packet / raw">{pct(wire.length, source.rgb.length)}</Row>
          <Row term="Bits / reference pixel">{((8 * wire.length) / pixels).toFixed(4)}</Row>
          {learned && (
            <>
              <Row term="Shared checkpoint">{bytes(learned.checkpoint.bytes)}</Row>
              <Row term="Decoder tensors">{bytes(learned.decoderTensorBytes)}</Row>
            </>
          )}
          {diffusion && (
            <>
              <Row term="Shared weights">{bytes(diffusion.weightsBytes)}</Row>
              <Row term="Shared configuration">
                {bytes(
                  Object.entries(diffusion.files).reduce(
                    (n, [path, digest]) => n + (path.endsWith('.json') ? digest.bytes : 0),
                    0,
                  ),
                )}
              </Row>
            </>
          )}
          {display && <Row term="Display PNG">{bytes(display.bytes)}</Row>}
        </dl>
        {(learned || diffusion) && (
          <p>
            {learned
              ? 'The checkpoint includes both encoder and decoder. Decoder tensor storage counts the synthesis transform and entropy bottleneck, including buffers.'
              : 'File sizes include the two fp16 weight files, loaded in float32 for inference. Model configuration and inference software are also assumed shared.'}{' '}
            The browser displays a cached output PNG. Neither that file nor shared weights count
            toward the packet.
          </p>
        )}
      </section>
      <section class="note">
        <h3>{rightLabel} against the reference</h3>
        <dl class="facts">
          <Row term="Changed pixels">
            {fmt(metrics.changed)} / {fmt(pixels)}
          </Row>
          <Row term="Mean absolute error">{metrics.mae.toFixed(4)}</Row>
          <Row term="PSNR">{fidelity(metrics.psnr)}</Row>
        </dl>
        <p>
          A pixel changes if any RGB channel differs. MAE averages absolute channel differences on a
          0–255 scale. PSNR uses 10 log₁₀(255² / mean squared error). Zero error gives infinite
          PSNR. Neither score judges plausibility.
        </p>
        {leftVsSource && (
          <>
            <h3>{leftLabel} against the reference</h3>
            <dl class="facts">
              {peerBytes && <Row term="Comparison input">{bytes(peerBytes)}</Row>}
              <Row term="Mean absolute error">{leftVsSource.mae.toFixed(4)}</Row>
              <Row term="PSNR">{fidelity(leftVsSource.psnr)}</Row>
            </dl>
          </>
        )}
        {peer && (
          <p class="peer">
            {leftLabel} vs {rightLabel} differ at {fmt(peer.changed)} pixels. Their MAE is{' '}
            {peer.mae.toFixed(3)}.
          </p>
        )}
      </section>
      <div class="download-row">
        <button
          type="button"
          class="text-action"
          onClick={() =>
            save(
              wire,
              `${base}.${extensions[mode]}`,
              mode === 'lossy' ? 'image/jpeg' : 'application/octet-stream',
            )
          }
        >
          <Icon id="save" />
          Save packet
        </button>
        <button type="button" class="text-action" onClick={exportData}>
          <Icon id="save" />
          Save data · JSON
        </button>
        {!localSize && (
          <a
            class="text-action"
            href={`/collection/${REFERENCE.file}`}
            download="museum-reference.png"
          >
            <Icon id="save" />
            Reference PNG
          </a>
        )}
        {display && (
          <a class="text-action" href={`/collection/${display.file}`} download={`${base}.png`}>
            <Icon id="save" />
            Output PNG
          </a>
        )}
      </div>
    </Modal>
  )
}
