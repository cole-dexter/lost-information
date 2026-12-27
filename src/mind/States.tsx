import { useMemo, useState } from 'preact/hooks'
import { saveJSON } from '../ui/common.tsx'
import { Actions, Choices, DataTable, Download, Fold, Section, Select } from '../wings/elements.tsx'
import { Spatial } from '../wings/Spatial.tsx'
import { colors } from '../wings/volume.ts'
import { named, prob } from './Bytes.tsx'
import type { Thought } from './coding.ts'
import { type Context, constellation, depths, heads, options, tones, traceRecord } from './trace.ts'
import { attentionRow, D, SCALE, START, type Trace } from './transformer.ts'

type Props = { context: Context; layer: number; head: number }
type Controls = Props & { setLayer: (i: number) => void; setHead: (i: number) => void }
function Depth({ layer, head, setLayer, setHead }: Controls) {
  return (
    <div class="spread trace-controls">
      <Choices label="Transformer depth" value={layer} options={options} onChange={setLayer} />
      {layer > 0 ? (
        <Select label="Attention" options={heads} value={head} onChange={setHead} />
      ) : (
        <span class="muted">Before attention</span>
      )}
    </div>
  )
}

function Attention({ context, head, layer }: { context: Context; head: number; layer: number }) {
  const row = context.rows[context.rows.length - 1]
  if (!layer)
    return (
      <p class="explain">
        Each input starts as a learned vector for its byte plus one for its position. Select a layer
        to watch how a head mixes values from the visible inputs.
      </p>
    )
  const shares = attentionRow(row, layer - 1, head)
  const top = shares.indexOf(Math.max(...shares))
  return (
    <div class="attention-strip">
      <div class="attention-bars" aria-hidden="true">
        {shares.map((v, i) => (
          <span
            key={i}
            style={{
              height: `${100 * v}%`,
              backgroundColor: top === i ? 'var(--amber)' : colors[tones[layer]],
            }}
          />
        ))}
      </div>
      <p class="explain">
        In head {head + 1}, the largest weight is <strong>{prob(shares[top])}</strong> on input{' '}
        {top + 1} · {named(context.rows[top].symbol)}. Bars show the fraction of attention at each
        visible input, from start to current.
      </p>
    </div>
  )
}

export function StateView(props: Controls & { motion: boolean; select: (i: number) => void }) {
  const { context, layer, head, motion, select } = props
  const scene = useMemo(() => constellation(context, layer, head, named), [context, layer, head])
  const variance = context.frame.variance.reduce((a, b) => a + b, 0)
  return (
    <figure class="trace-stage">
      <Depth {...props} />
      <Spatial
        label="activation cloud"
        scene={scene}
        motion={motion}
        description={`Projected residual vectors of ${context.rows.length} causal inputs. The gold path follows the current input. ${prob(variance)} of variance shown.`}
        onPick={select}
      />
      <figcaption>
        <strong class="amber">Gold</strong> follows the input just before the target through four
        states.{' '}
        {layer > 0
          ? 'Gold arcs link the inputs to this head. Brighter arcs carry larger weights. '
          : ''}
        Three principal components show {prob(variance)} of variance.
      </figcaption>
    </figure>
  )
}

function Vector({ input, layer }: { input: Trace; layer: number }) {
  const state = input.states[layer]
  const scale = Math.max(1, ...Array.from(state, (x) => Math.abs(x)))
  return (
    <div class="vector" aria-hidden="true">
      {Array.from(state, (v, i) => (
        <span
          key={i}
          class={v >= 0 ? 'positive' : ''}
          style={{
            height: `${(48 * Math.abs(v)) / scale}%`,
            backgroundColor: v < 0 ? 'var(--amber)' : colors[tones[layer]],
          }}
        />
      ))}
    </div>
  )
}

function Inputs({ context, head, layer }: Props) {
  const row = context.rows[context.rows.length - 1]
  const weights = layer ? attentionRow(row, layer - 1, head) : []
  return (
    <DataTable caption={<>Every projected input for {depths[layer]}</>}>
      <thead>
        <tr>
          <th scope="col">Input</th>
          <th scope="col">Byte</th>
          <th scope="col">PC1</th>
          <th scope="col">PC2</th>
          <th scope="col">PC3</th>
          {layer > 0 && <th scope="col">Weight</th>}
        </tr>
      </thead>
      <tbody>
        {context.rows.map((r, i) => (
          <tr key={i}>
            <th scope="row">{i + 1}</th>
            <td>{named(r.symbol)}</td>
            {context.frame.positions[i][layer].map((x, k) => (
              <td key={k}>{x.toFixed(3)}</td>
            ))}
            {layer > 0 && <td>{prob(weights[i])}</td>}
          </tr>
        ))}
      </tbody>
    </DataTable>
  )
}

function Components({ result, index }: { result: Thought; index: number }) {
  const { token, offset } = result.embeddings[index]
  return (
    <DataTable caption={<>All 32 components in integer units of 1/1024</>}>
      <thead>
        <tr>
          <th scope="col">Axis</th>
          <th scope="col">Token</th>
          <th scope="col">Pos.</th>
          {depths.map((d) => (
            <th scope="col" key={d}>
              {d}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {Array.from({ length: D }, (_, i) => (
          <tr key={i}>
            <th scope="row">{i + 1}</th>
            <td>{token[i]}</td>
            <td>{offset[i]}</td>
            {result.trace[index].states.map((s, j) => (
              <td key={j}>{s[i]}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </DataTable>
  )
}

export function StateDetails(props: Controls & { result: Thought; index: number }) {
  const { result, index, layer, context, head } = props
  const [axis, choose] = useState(0)
  const input = result.trace[index],
    { token, offset } = result.embeddings[index]
  return (
    <Section
      title={
        <>
          Inside <em>one input</em>
        </>
      }
      tag="The residual stream"
      aside={<Depth {...props} />}
    >
      <div class="explanation-pair">
        <div>
          <h3>
            {input.symbol === START ? 'Start of context' : `Previous byte · ${named(input.symbol)}`}
          </h3>
          <p class="explain">
            For prediction {index + 1}, the model reads{' '}
            {input.symbol === START ? 'a special start marker' : `byte ${index}`} at position{' '}
            {input.position + 1} in this window.{' '}
            {layer === 0
              ? 'It adds two embeddings.'
              : 'Each block adds a mixture of past values, then a learned nonlinear update.'}
          </p>
          <Vector input={input} layer={layer} />
          <p class="muted">
            {depths[layer]} · 32 measured components. Blue or purple bars rise above zero, amber
            bars fall below. Height scales to the largest magnitude in this vector.
          </p>
          <label class="decision">
            <span class="control-line">
              Component <strong class="plain-stat">{axis + 1} / 32</strong>
            </span>
            <input
              class="quality"
              aria-label="Vector component"
              type="range"
              min={1}
              max={32}
              value={axis + 1}
              style={{ '--level': `${(100 * axis) / 31}%` }}
              onInput={(e) => choose(e.currentTarget.valueAsNumber - 1)}
            />
          </label>
          <p class="mono vector-sum">
            ({token[axis]} + {offset[axis]}) / {SCALE} ={' '}
            {(input.states[0][axis] / SCALE).toFixed(4)}
          </p>
          <p class="explain">
            Token plus position gives the embedding.{' '}
            {layer > 0 && (
              <>
                After layer {layer}, this component is{' '}
                <strong>{(input.states[layer][axis] / SCALE).toFixed(4)}</strong>.
              </>
            )}
          </p>
        </div>
        <div>
          <h3>{layer ? `Layer ${layer} · head ${head + 1}` : 'Before the first layer'}</h3>
          <Attention {...props} />
          <p class="explain">
            Each layer has four heads. The model combines their outputs before adding them back to
            the stream. Attention coefficients describe a weighted mix. They cannot tell us what
            caused a prediction or whether a model thinks.
          </p>
          <Fold label="Read the 3D projection">
            <p>
              Each point is a 32-component vector, normalized to unit length. Principal component
              analysis (PCA) finds three perpendicular directions with the most variation, after
              centering all four states of every visible prefix input. It refits if you change the
              prefix.
            </p>
            <p>
              Variance by axis · {context.frame.variance.map(prob).join(' / ')}. Straight segments
              join states of one input. Arcs connect the layer’s input states, with brightness
              increasing with relative attention. Self-attention to the same position appears only
              in the bars. Curvature, glow and background dust are illustrative. The encoder reads
              the original vectors.
            </p>
          </Fold>
          <Actions>
            <Download
              onClick={() => saveJSON(traceRecord(result, index, context), 'museum-trace.json')}
            >
              Save full trace &amp; projection
            </Download>
          </Actions>
          <p class="muted">This file includes your entire message and all unprojected vectors.</p>
        </div>
      </div>
      <Fold label="All 32 components, from embedding to output">
        <p>Values are exact integers. Divide each by 1,024 to read its activation.</p>
        <Components index={index} result={result} />
      </Fold>
      <Fold label="Projection coordinates and attention weights">
        <p>
          {depths[layer]} · PCA coordinates rounded to three decimals.{' '}
          {layer
            ? `Weights use head ${head + 1} at the selected prediction, before the corresponding layer update.`
            : 'No head has run at this depth.'}
        </p>
        <Inputs {...props} />
      </Fold>
    </Section>
  )
}
