/** Fixed, public input and packet vectors. Live random draws never reach this file. */
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { CODERS } from '../src/mind/coding.ts'
import { experiment, LENGTHS, PATTERNS, permute, stats } from '../src/mind/limits.ts'
import { describeFixture } from '../src/mind/recipe.ts'
import { readTransformer } from '../src/mind/transformer.ts'

const hash = (x: Uint8Array) => createHash('sha256').update(x).digest('hex')
const model = readFileSync('public/mind/transformer.bin'),
  mlp = readFileSync('public/collection/predictor.bin')
const models = { weights: readTransformer(model), mlp }
const experiments = []
const recipes = []
for (const length of LENGTHS)
  for (const pattern of PATTERNS) {
    if (pattern === 'fresh') continue
    const original = experiment({ pattern, length, noise: 50 }, models)
    if (pattern === 'uniform') {
      for (const trial of original.trials) {
        const wire = describeFixture(trial)
        recipes.push({
          seed: trial.seed,
          length,
          hex: Buffer.from(wire).toString('hex'),
          sha256: hash(wire),
          inputSha256: hash(trial.input),
        })
      }
    }
    const shuffled = permute({ plan: original.plan, rows: original.trials }, models)
    for (const { plan, trials, order } of [original, shuffled]) {
      const rows = trials.map((t) => ({
        seed: t.seed,
        inputSha256: hash(t.input),
        replaced: t.replaced,
        entropy: t.entropy,
        packets: CODERS.map((id) => {
          const p = t.packets[id]
          return {
            coder: id,
            base64: Buffer.from(p.wire).toString('base64'),
            sha256: hash(p.wire),
            ideal: p.ideal,
            bits: p.bits,
            padding: p.padding,
            header: p.header,
          }
        }),
      }))
      const summary = CODERS.map((id) => ({
        coder: id,
        ...stats(trials.map((t) => t.packets[id].wire.length)),
      }))
      experiments.push({ plan, order, rows, summary })
      console.log(
        length,
        pattern,
        order ? 'shuffled' : 'original',
        summary.map((s) => s.mean),
      )
    }
  }
writeFileSync(
  process.argv[2] ?? 'docs/trials.json',
  `${JSON.stringify({ transformer: hash(model), mlp: hash(mlp), experiments, recipes }, null, 2)}\n`,
)
