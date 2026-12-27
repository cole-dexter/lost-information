import { bytes, fmt, Icon, save, saveJSON } from '../ui/common.tsx'
import { Actions, DataTable, Download, Facts, Fold, Section } from '../wings/elements.tsx'
import { comparePatch, patch, SIDE } from './crop.ts'
import { type Proof, provenance, type Records, type Stage, type Subject } from './records.ts'

export const details = {
  tabby: [
    [
      'Nose',
      410,
      204,
      'Inspect the color and shape of the nostril. In the 192-pixel set, seed 83 turns a reddish shadow into a much sharper orange triangle.',
    ],
    [
      'Eye light',
      190,
      62,
      'The eye reflects a narrow strip of light. Compare the width of the reflection and how much white survives.',
    ],
    [
      'Whiskers',
      359,
      320,
      'Trace a whisker across the darker fur. The model can join, split or bend a line that the small grid barely records.',
    ],
  ],
  morpho: [
    [
      'Wing spot',
      626,
      268,
      'Look along the white spots. At 192 pixels across, seed 17 darkens this spot while 83 makes it lighter than the original.',
    ],
    [
      'Antenna',
      424,
      127,
      'Follow the antenna up to its tip. A thin dark edge can merge into the veins of the leaf.',
    ],
    [
      'Wing veins',
      530,
      261,
      'Follow a black vein from the center to the margin. Fine texture can look convincing even where the line breaks.',
    ],
  ],
} as const

export function Guide({
  proof,
  records,
  specimen,
  stage,
  detail,
}: {
  proof: Proof
  records: Records
  specimen: Subject
  stage: Stage
  detail: number
}) {
  const { one, two, ref, grid, condition, disagreement } = proof
  const { model, runtime } = records
  const { id } = specimen
  const [name, x, y, description] = details[id][detail]
  const offset = 3 * (y * 768 + x)
  const file = `${id}-${stage.width}`
  const baseline = specimen.stages[0].condition.bytes
  const config = Object.values(model.files).reduce((n, f) => n + f.bytes, 0) - model.weightsBytes
  return (
    <Section
      tag={ref ? 'Reference revealed' : 'Blind comparison'}
      title={
        ref ? (
          <>
            A detail <em>on trial</em>
          </>
        ) : (
          <>
            Which details <em>agree?</em>
          </>
        )
      }
    >
      <div class="explanation-pair">
        <div>
          {ref ? (
            <>
              <h3>
                {name} · X {x}, Y {y}
              </h3>
              <p class="explain">{description}</p>
              <Facts
                pairs={[
                  ['Original RGB', ref.rgb.subarray(offset, offset + 3).join(' ')],
                  ...[one, two].map(
                    (sample) =>
                      [
                        `Seed ${sample.draw.seed} RGB`,
                        sample.frame.rgb.subarray(offset, offset + 3).join(' '),
                      ] as [string, string],
                  ),
                ]}
              />
              <p class="explain">
                The original comes from a separate file. Increasing the budget loads a saved
                condition. Neither action reverses the loss.
              </p>
            </>
          ) : (
            <>
              <h3>{fmt(disagreement.changed)} pixels differ</h3>
              <p class="explain">
                Both images began with the same {grid.width} × {grid.height} pixels. The seed
                changes the starting noise. Even details that agree could come from the same learned
                expectations.
              </p>
              <p class="explain">
                Pick a crop above and decide which shape you expect to find. Reveal the original to
                check. Both candidates are generated.
              </p>
            </>
          )}
          <DataTable caption={<>RGB measurements</>}>
            <thead>
              <tr>
                <th scope="col">Compare</th>
                <th scope="col">Changed</th>
                <th scope="col">MAE</th>
                <th scope="col">PSNR</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">Seed vs seed</th>
                <td>{fmt(disagreement.changed)}</td>
                <td>{disagreement.mae.toFixed(2)}</td>
                <td>{disagreement.psnr?.toFixed(2)} dB</td>
              </tr>
              {[one, two].map(
                ({ draw, score }) =>
                  score && (
                    <tr key={draw.seed}>
                      <th scope="row">Original vs {draw.seed}</th>
                      <td>{fmt(score.changed)}</td>
                      <td>{score.mae.toFixed(2)}</td>
                      <td>{score.psnr?.toFixed(2)} dB</td>
                    </tr>
                  ),
              )}
            </tbody>
          </DataTable>
          <p class="muted">
            We count any change in an RGB triplet at 768 × 576. MAE averages channel differences.
            PSNR uses peak 255. Neither identifies what a detail depicts.
          </p>
        </div>
        <div>
          <h3>One condition, two packets</h3>
          <Facts
            pairs={[
              ['Raw thumbnail', bytes(grid.rgb.length)],
              ['PNG with framing', bytes(condition.length)],
              [
                'PNG reduction',
                `${(100 * (1 - condition.length / baseline)).toFixed(1)}% vs 192 px`,
              ],
              ['Seed per draw', '4 B'],
              ['One packet', bytes(one.wire.length)],
              ['Shared weights', bytes(model.weightsBytes)],
            ]}
          />
          <p class="explain">
            The wire contains a four-byte big-endian seed followed by the same complete PNG. Display
            copies, the original, decoder software and {bytes(config)} of model configuration are
            separate.
          </p>
          <Actions>
            <Download onClick={() => save(condition, `${file}.png`, 'image/png')}>
              Save condition
            </Download>
            {[one, two].map(({ draw, wire }) => (
              <Download key={draw.seed} onClick={() => save(wire, `${file}-${draw.seed}.seed`)}>
                Packet {draw.seed}
              </Download>
            ))}
          </Actions>
          <span class="verified">
            <Icon id="check" size={16} />
            Both condition hashes match
          </span>
        </div>
      </div>
      <Fold label="Model, two seeds and the exact input">
        <p>
          {model.model} · Apache 2.0 · revision <span class="mono">{model.revision}</span>.
          Diffusers {model.version}, {model.steps} {model.scheduler} steps, η = {model.eta}. We
          precomputed these draws for two licensed photographs using PyTorch {runtime.torch} in{' '}
          {runtime.dtype} on an {runtime.processor}.
        </p>
        <p>
          The 192-pixel butterfly packets also appear in room 04. With the same seeds, all three
          matched room 04’s earlier Xeon 8573C run down to the last byte. This can vary by model and
          hardware. See the Arena’s image comparison for a case where two computers disagreed.
        </p>
        <p>
          We reduced each 768 × 576 RGB reference to 192 × 144 with bicubic filtering. Each smaller
          condition halves both dimensions again. The browser repeats those reductions from the
          saved 192-pixel grid. On reveal it also checks against the full reference. It verifies the
          result against each pre-encoded PNG.
        </p>
        <p>
          The decoder first enlarges any smaller grid to 192 × 144 with bicubic interpolation. That
          deterministic step adds no observations. The diffusion pipeline then synthesizes a 4×
          image from this grid and the seed. This experiment uses conditional super-resolution, with
          no learned encoder.
        </p>
        <p>
          These are measured packet sizes, separate from the network traffic needed to present the
          exhibition. The museum downloads display PNGs for the selected seeds. No visitor
          photographs are sent or passed to these models.
        </p>
        <Facts
          pairs={[
            ['Condition SHA-256', stage.condition.sha256],
            ['192 px RGB SHA-256', stage.inputRgb],
            [`Packet ${one.draw.seed}`, one.draw.wire],
            [`Packet ${two.draw.seed}`, two.draw.wire],
          ]}
        />
        <Actions>
          <Download
            onClick={() =>
              saveJSON(
                {
                  ...provenance(records, specimen),
                  stage,
                  shown: [one.draw.seed, two.draw.seed],
                  crop: {
                    name,
                    x,
                    y,
                    side: SIDE,
                    note: 'Zero-based center. RGB MAE in shown seed order after reveal. Best is a zero-based index or null for a tie.',
                    errors: ref
                      ? comparePatch(
                          patch(ref, x, y),
                          patch(one.frame, x, y),
                          patch(two.frame, x, y),
                        )
                      : null,
                  },
                  disagreement,
                  wireBytes: one.wire.length,
                },
                `${file}-record.json`,
              )
            }
          >
            Save record
          </Download>
          <a class="text-action" href="/chamber/chamber.json" download>
            Full collection manifest
          </a>
        </Actions>
      </Fold>
    </Section>
  )
}
