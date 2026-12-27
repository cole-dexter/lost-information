import { useMemo, useRef, useState } from 'preact/hooks'
import { type Raster, readMif } from '../codec/pixels.ts'
import { REFERENCE, readImage } from '../collection.ts'
import { Alert, bytes, fmt, save } from '../ui/common.tsx'
import { Inspect, useLens } from '../ui/Inspect.tsx'
import { useCodec, useJob } from '../ui/jobs.ts'
import {
  Actions,
  Choices,
  DataTable,
  Download,
  Facts,
  Fold,
  Section,
  Select,
  Waiting,
} from '../wings/elements.tsx'
import { hashBytes, readFile } from '../wings/files.ts'
import { useResource } from '../wings/resource.ts'
import { type ArenaProps, Board } from './Board.tsx'
import { imageMatch } from './frontier.ts'
import { imageScore, jpegFraming } from './metrics.ts'
import { Pair } from './Pair.tsx'
import { Precision } from './Precision.tsx'
import { type Gallery, imageRecords } from './records.ts'

type FramePair = Gallery['pairs'][number]
function matchScore(a: Raster, b: Raster, expected: FramePair['learned']) {
  const measured = imageScore(a, b)
  for (const field of ['mae', 'psnr', 'ssim', 'changed'] as const) {
    if (Math.abs((measured[field] ?? Infinity) - expected[field]) > 1e-7)
      throw new Error('Unverified score')
  }
}

async function pairData(item: FramePair, source: Raster) {
  const [jpeg, mif, learned] = await Promise.all([
    readFile('arena', item.jpeg),
    readFile('collection', item.model.wire),
    readImage(item.model.output),
  ])
  readMif(mif, item.level, 768, 576)
  if (jpegFraming(jpeg) !== item.jpeg.framing) throw new Error('Bad scan lengths')
  matchScore(source, learned, item.learned)
  let decoded: Raster | undefined
  if (typeof WebAssembly !== 'undefined') {
    const { decodePacket } = await import('./decode.ts')
    decoded = await decodePacket(jpeg)
    if ((await hashBytes(decoded.rgb)) !== item.jpeg.rgbSha256)
      throw new Error('Unexpected JPEG result')
    matchScore(source, decoded, item.jpeg.score)
  }
  return { jpeg, mif, learned, decoded }
}

function Exact({ source, record }: { source: Raster; record: Gallery }) {
  const [retry, again] = useState(0)
  const { value, error } = useCodec(source, 'gzip', { quality: 1 }, retry)
  const digest = useJob(useMemo(() => value && (() => hashBytes(value.wire)), [value]))
  if (!value || !digest.value)
    return (
      <Waiting
        label="Verifying RGB gzip…"
        error={error ?? digest.error}
        retry={() => again((i) => i + 1)}
      />
    )
  if (
    digest.value !== record.gzip.sha256 ||
    value.wire.length !== record.gzip.bytes ||
    value.metrics.changed !== 0
  )
    return <Alert message="Could not reproduce the lossless point." />
  return (
    <div class="receipt">
      <h3>Every RGB byte matches</h3>
      <Facts
        pairs={[
          ['Raw RGB', bytes(source.rgb.length)],
          ['Dimension fields', '4 B before compression'],
          ['Gzip wrapper', '18 B'],
          ['Whole packet', bytes(value.wire.length)],
          ['Changed pixels', 0],
        ]}
      />
      <p class="explain">
        Exactness costs more than any lossy point here. This live round trip is outside the
        size-matched pairs.
      </p>
      <Actions>
        <Download onClick={() => save(value.wire, 'morpho.rgb.gz')}>Save RGB gzip</Download>
        <a class="text-action" href="#lossless">
          Visit room 01
        </a>
      </Actions>
    </div>
  )
}

function PairInspection({ source, item }: { source: Raster; item: FramePair }) {
  const [against, compare] = useState<'both' | 'jpeg' | 'learned'>('both')
  const [paired, pair] = useState(true)
  const [diff, difference] = useState(false)
  const lens = useLens(false)
  const images = useRef<HTMLDivElement>(null)
  function inspect({ x, y }: { x: number; y: number }) {
    compare('learned')
    pair(true)
    difference(false)
    lens.setFocus({ x: (x + 0.5) / source.width, y: (y + 0.5) / source.height })
    lens.setZoom(8)
    lens.setReading(true)
    requestAnimationFrame(() => {
      images.current
        ?.querySelector<HTMLButtonElement>('.probe button')
        ?.focus({ preventScroll: true })
      images.current?.scrollIntoView({ block: 'center' })
    })
  }
  const task = useMemo(() => () => pairData(item, source), [item, source])
  const { data, error, retry } = useResource(task)
  const { quality, level, model, jpeg, learned } = item
  const j = `JPEG Q${quality}`,
    l = `Learned L${level}`
  const left = against === 'both' && data?.decoded ? data.decoded : source
  const useJPEG = against === 'jpeg' && data?.decoded
  return (
    <>
      <div class="pair-gallery">
        <div>
          <Pair left={j} right={l} classic={jpeg.bytes} neural={model.wire.bytes} />
          <DataTable caption={<>Distortion against reference pixels</>}>
            <thead>
              <tr>
                <th scope="col">Against RGB</th>
                <th scope="col">{j}</th>
                <th scope="col">{l}</th>
              </tr>
            </thead>
            <tbody>
              {(
                [
                  ['Frame B', jpeg.framing, 9],
                  ['MAE', jpeg.score.mae.toFixed(3), learned.mae.toFixed(3)],
                  ['PSNR dB', jpeg.score.psnr.toFixed(2), learned.psnr.toFixed(2)],
                  ['SSIM-8', jpeg.score.ssim.toFixed(4), learned.ssim.toFixed(4)],
                  ['Changed pixels', fmt(jpeg.score.changed), fmt(learned.changed)],
                ] as const
              ).map(([title, a, b]) => (
                <tr key={title}>
                  <th scope="row">{title}</th>
                  <td>{a}</td>
                  <td>{b}</td>
                </tr>
              ))}
            </tbody>
          </DataTable>
          <p class="explain">
            Find a white spot on the dark wing. At 4×, judge its outline against the reference and
            check whether the model moved its edge.
          </p>
          {data && (
            <Actions>
              <Download onClick={() => save(data.jpeg, jpeg.file, 'image/jpeg')}>
                Save JPEG
              </Download>
              <Download onClick={() => save(data.mif, model.wire.file)}>Save MIF1</Download>
            </Actions>
          )}
        </div>
        <div class="image-arena">
          {data ? (
            <>
              {data.decoded ? (
                <Select
                  label="Inspection"
                  value={against}
                  options={[
                    ['both', 'JPEG vs learned'],
                    ['jpeg', 'Original vs JPEG'],
                    ['learned', 'Original vs learned'],
                  ]}
                  onChange={compare}
                />
              ) : (
                <p role="status">
                  JPEG inspection requires WebAssembly. Showing original and learned.
                </p>
              )}
              <div class="arena-inspect" ref={images}>
                <Inspect
                  left={left}
                  right={useJPEG || data.learned}
                  leftLabel={left === source ? 'Original' : j}
                  rightLabel={useJPEG ? j : l}
                  paired={paired}
                  setPaired={pair}
                  differenceMode={diff}
                  lens={lens}
                />
              </div>
              <Choices
                label="Image overlay"
                options={[
                  ['frames', 'Pictures'],
                  ['diff', 'Difference'],
                ]}
                value={diff ? 'diff' : 'frames'}
                onChange={(v) => difference(v === 'diff')}
              />
            </>
          ) : (
            <Waiting
              label="Checking both packets and recomputing scores…"
              error={error}
              retry={retry}
            />
          )}
        </div>
      </div>
      <Fold label="Image measures, models and framing">
        <p>
          Both reconstructions use the same 768 × 576 morpho. The matched progressive MozJPEG 4:2:0
          file uses quality {quality}. JPEG framing includes all markers and segments outside the
          entropy scans. Byte stuffing stays with the scans. This configuration differs from room
          02.
        </p>
        <p>
          CompressAI 1.2.8 · bmshj2018-factorized · MSE level {level}. Its nine-byte MIF1 header
          precedes the entropy stream. The decoder uses {bytes(model.decoderTensorBytes)} of
          tensors. The full checkpoint, including the encoder, is {bytes(model.checkpoint.bytes)}.
        </p>
        <p>
          MAE averages absolute differences over all RGB values. PSNR uses peak 255 and mean squared
          channel error. Higher PSNR and higher SSIM-8 are better. SSIM-8 averages luminance,
          contrast and structure similarity over nonoverlapping 8 × 8 luma blocks using population
          moments. Our frontier plots one minus this score, so lower is better. This simplified
          proxy cannot predict what every viewer prefers.
        </p>
        <p>
          JPEG files were encoded ahead of time and decode locally with WebAssembly. Learned outputs
          are precomputed. We check the packets and recompute the scores for the displayed pair.
          Display PNG bytes do not count.{' '}
          <a href="/arena/images.json" download>
            Image measurements
          </a>{' '}
          ·{' '}
          <a href="/collection/images.json" download>
            Checkpoint hashes
          </a>
        </p>
      </Fold>
      {data && <Precision item={item} inspect={inspect} />}
    </>
  )
}

async function gallery() {
  const [data, source] = await Promise.all([imageRecords(), readImage(REFERENCE)])
  return { data, source }
}
export function Images(props: ArenaProps) {
  const { data: loaded, error, retry } = useResource(gallery)
  const [index, pick] = useState(3)
  const [absolute, metric] = useState(false)
  const match = useMemo(
    () => (loaded ? imageMatch(loaded.data, absolute) : undefined),
    [loaded, absolute],
  )
  if (!match || !loaded)
    return <Waiting label="Opening the image pairs…" error={error} retry={retry} />
  const { data, source } = loaded
  const pair = match.rows[index].pair
  return (
    <Board
      {...props}
      medium="image"
      index={index}
      pick={pick}
      match={match}
      absolute={absolute}
      metric={metric}
      source={REFERENCE.rgbSha256}
    >
      <Section
        tag="Common morpho · curated"
        title={
          pair === -1 ? (
            'Exact reproduction'
          ) : (
            <>
              One wing, <em>two codes</em>
            </>
          )
        }
        aside={
          <Select
            label="Packet pair"
            value={pair}
            options={[
              [0, '6–7 kB'],
              [1, '18–19 kB'],
              [2, '62–64 kB'],
              [-1, 'Lossless'],
            ]}
            onChange={(n) => pick(n === -1 ? 6 : n * 2 + (index % 2))}
          />
        }
      >
        {pair === -1 ? (
          <Exact source={source} record={data} />
        ) : (
          <PairInspection source={source} item={data.pairs[pair]} />
        )}
      </Section>
    </Board>
  )
}
