import { useMemo, useState } from 'preact/hooks'
import { bytes, save } from '../ui/common.tsx'
import {
  Actions,
  DataTable,
  Download,
  Facts,
  Fold,
  Section,
  Select,
  Waiting,
} from '../wings/elements.tsx'
import { readFile } from '../wings/files.ts'
import { useResource } from '../wings/resource.ts'
import { analyze, DURATION, packetHeader, scores, type Tape } from './audio.ts'
import { type ArenaProps, Board } from './Board.tsx'
import { audioMatch } from './frontier.ts'
import { Pair } from './Pair.tsx'
import { Player } from './Player.tsx'
import { type Clip, type Sound, soundRecords } from './records.ts'

const kbps = (size: number) => `${((8 * size) / (DURATION * 1000)).toFixed(3)} kb/s`

async function replay(item: Clip, source: Tape) {
  const [bytes, wire] = await Promise.all([
    readFile('sound', item.output),
    readFile('sound', item.packet),
  ])
  if (packetHeader(wire, item.id, item.pair) !== item.framing)
    throw new Error('Audio framing mismatch')
  const tape = analyze(bytes)
  const measured = scores(source, tape)
  if (
    measured.exact ||
    measured.snr === null ||
    Math.abs(measured.snr - item.metrics.snr) > 1e-6 ||
    Math.abs(measured.mae - item.metrics.mae) > 1e-6 ||
    Math.abs(measured.lsd - item.metrics.lsd) > 1e-6
  )
    throw new Error('Audio scores differ')
  return { wire, tape, item }
}

async function load() {
  const record = await soundRecords()
  const wav = await readFile('sound', record.source)
  return { record, wav, source: analyze(wav) }
}

function ListenPair({
  record,
  source,
  index,
  pair,
}: {
  record: Sound
  source: Tape
  index: number
  pair: number
}) {
  const en = record.codecs[pair * 2],
    opus = record.codecs[pair * 2 + 1]
  const task = useMemo(
    () => async () => Promise.all([replay(opus, source), replay(en, source)]),
    [opus, en, source],
  )
  const { data, error, retry } = useResource(task)
  return (
    <>
      <div class="pair-gallery">
        <div>
          <Pair left="Opus" right="EnCodec" classic={opus.packet.bytes} neural={en.packet.bytes} />
          <DataTable caption={<>Spoken voice codec settings and measurements</>}>
            <thead>
              <tr>
                <th scope="col">Measure</th>
                <th scope="col">Opus</th>
                <th scope="col">EnCodec</th>
              </tr>
            </thead>
            <tbody>
              {(
                [
                  ['Target kb/s', opus.targetBps / 1000, en.targetBps / 1000],
                  ['Achieved', kbps(opus.packet.bytes), kbps(en.packet.bytes)],
                  ['Frame B', opus.framing, en.framing],
                  ['PCM MAE', opus.metrics.mae.toFixed(1), en.metrics.mae.toFixed(1)],
                  ['SNR dB', opus.metrics.snr.toFixed(2), en.metrics.snr.toFixed(2)],
                  ['Spectral dB', opus.metrics.lsd.toFixed(2), en.metrics.lsd.toFixed(2)],
                ] as const
              ).map(([name, a, b]) => (
                <tr key={name}>
                  <th scope="row">{name}</th>
                  <td>{a}</td>
                  <td>{b}</td>
                </tr>
              ))}
            </tbody>
          </DataTable>
          {data && (
            <Actions>
              <Download onClick={() => save(data[0].wire, opus.packet.file, 'audio/ogg')}>
                Save Opus
              </Download>
              <Download onClick={() => save(data[1].wire, en.packet.file)}>Save MEC1</Download>
            </Actions>
          )}
        </div>
        <div>
          {data ? (
            <Player
              key={index}
              tracks={[source, data[0].tape, data[1].tape]}
              labels={['Original', 'Opus', 'EnCodec']}
              initial={index % 2 ? 1 : 2}
            />
          ) : (
            <Waiting label="Verifying packets and stereo spectra…" error={error} retry={retry} />
          )}
        </div>
      </div>
      <Fold label="What travels in each audio packet?">
        <p>
          The pair label {en.pair} is the nominal EnCodec rate in kb/s. The comparison uses total
          file bits divided by 2.97 seconds. libopus uses 40 ms constant-bitrate frames inside Ogg.
          The framing total includes page headers, lacing, OpusHead and OpusTags. Audio packet
          headers remain in the coded body.
        </p>
        <p>
          MEC1 carries three chunks × {en.pair / 1.5} codebooks × 150 steps of 10-bit indices,
          including the last padding step in each final-chunk book. The 26 bytes of framing include
          a 14-byte header and three float32 normalization scales. This is the museum’s packing of
          real EnCodec codes.
        </p>
        <p>
          {record.model.id} · revision <span class="mono">{record.model.revision}</span>. We count{' '}
          {bytes(record.model.decoderBytes)} of decoder tensors and codebook embeddings for one
          shared decoder. The full checkpoint is{' '}
          {bytes(record.model.files['model.safetensors'].bytes)} plus{' '}
          {bytes(record.model.files['config.json'].bytes)} of configuration. Playback WAVs are{' '}
          {bytes(record.source.bytes)} each and excluded from wire counts.
        </p>
      </Fold>
    </>
  )
}

function Exact({ record, source }: { record: Sound; source: Tape }) {
  const { packet, framing } = record.lossless
  const task = useMemo(
    () => async () => {
      const flac = await readFile('sound', packet)
      if (packetHeader(flac, 'flac') !== framing) throw new Error('Invalid lossless file')
      return flac
    },
    [packet, framing],
  )
  const { data, error, retry } = useResource(task)
  return (
    <div class="pair-gallery">
      <div>
        <Facts
          pairs={[
            ['FLAC wire', bytes(packet.bytes)],
            ['Through metadata', bytes(framing)],
            ['Achieved', kbps(packet.bytes)],
            ['Mismatched samples', 0],
          ]}
        />
        <p class="explain">
          The offline FLAC decode matched every PCM sample in both channels. Playback uses that
          identical original PCM. The lossless point sits outside the rate-matched pairs.
        </p>
        {data && (
          <Download onClick={() => save(data, packet.file, 'audio/flac')}>Save FLAC</Download>
        )}
      </div>
      {data ? (
        <Player labels={['Original and FLAC']} tracks={[source]} initial={0} />
      ) : (
        <Waiting label="Checking FLAC…" error={error} retry={retry} />
      )}
    </div>
  )
}

export function Speech(props: ArenaProps) {
  const { data, error, retry } = useResource(load)
  const [index, pick] = useState(2)
  const [absolute, metric] = useState(false)
  const match = useMemo(
    () => (data ? audioMatch(data.record, absolute) : undefined),
    [data, absolute],
  )
  if (!data || !match)
    return <Waiting label="Checking the spoken specimen…" error={error} retry={retry} />
  const { source, record, wav } = data
  const pair = match.rows[index].pair
  return (
    <Board
      {...props}
      medium="audio"
      index={index}
      pick={pick}
      match={match}
      absolute={absolute}
      metric={metric}
      source={record.source.sha256}
    >
      <Section
        tag="Synthetic speech · precomputed"
        title={
          <>
            What do you <em>hear?</em>
          </>
        }
        aside={
          <Select
            label="Audio pair"
            value={pair}
            options={[
              [0, '3 kb/s pair'],
              [1, '6 kb/s pair'],
              [2, '12 kb/s pair'],
              [3, '24 kb/s pair'],
              [-1, 'Lossless'],
            ]}
            onChange={(n) => pick(n === -1 ? 8 : n * 2 + (index % 2))}
          />
        }
      >
        <div class="transcript">
          <h3>“{record.text}”</h3>
          <p class="explain">
            {pair < 0
              ? 'Listen to the noise and room reflections in the recording.'
              : 'Try the quiet gap between the two sentences. Switch tracks mid-word to compare the same moment.'}
          </p>
        </div>
        {pair < 0 ? (
          <Exact record={record} source={source} />
        ) : (
          <ListenPair record={record} source={source} pair={pair} index={index} />
        )}
        <Fold label="How to read the sound measurements">
          <p>
            An original phrase spoken by the Flite SLT synthesizer, with seeded background noise and
            two synthetic reflections per ear. 48 kHz stereo · 16-bit signed PCM · 142,560 frames ·
            2.97 s. No microphone or music. All three audio codecs ran offline. The site verifies
            replay samples against the recorded measurements.
          </p>
          <p>
            PCM MAE averages the absolute integer sample error. SNR compares source energy to error
            energy in dB, with higher values indicating less squared error. Small shifts in time can
            strongly affect these measures.
          </p>
          <p>
            Spectral distance is the root mean square difference of log magnitudes over both
            channels, 96 evenly spaced 1,024-sample Hann windows and all 513 nonnegative-frequency
            bins including DC and Nyquist. Magnitudes use 2 divided by the window sum, with a −90 dB
            floor. Lower means closer spectra. The score ignores phase and does not establish
            intelligibility or human preference.
          </p>
          <p>
            Listening uses the stored PCM replays through Web Audio. The output device may resample
            them. Metrics always use the original 48 kHz samples.{' '}
            <a href="/sound/audio.json" download>
              Sound data and hashes
            </a>
          </p>
          <Download onClick={() => save(wav, 'voice.wav', 'audio/wav')}>Save recording</Download>
        </Fold>
      </Section>
    </Board>
  )
}
