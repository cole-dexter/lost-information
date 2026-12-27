import { bytes, Icon, save } from '../ui/common.tsx'
import { Actions, Download, Fold } from '../wings/elements.tsx'
import { hexText } from './Bytes.tsx'
import type { Trial } from './limits.ts'
import { describeFixture } from './recipe.ts'

export function Recipe({ trial }: { trial: Trial }) {
  const wire = describeFixture(trial)
  return (
    <div class="experiment-panel recipe">
      <span class="exhibit-label">A different assumption · Seed {trial.seed}</span>
      <h3>What if you already knew the rule?</h3>
      <p class="explain">
        These {bytes(trial.input.length)} look noisy. Give a receiver the same generator and we can
        describe them in <strong class="amber">{bytes(wire.length)}</strong>. The sender knows the
        seed because it made this fixture. The four coders above saw only the bytes.
      </p>
      <p class="mono">
        {hexText(wire.slice(0, 4))}　{hexText(wire.slice(4, 6))}　{hexText(wire.slice(6))}
      </p>
      <p class="muted">
        Four bytes select the rule, two give the length and four carry the seed. The generator is
        preinstalled. This trick works for its own examples. It supplies no description of a fresh
        secure draw or an arbitrary message.
      </p>
      <Actions>
        <span class="verified">
          <Icon id="check" size={16} />
          All {trial.input.length} bytes regenerated
        </span>
        <Download onClick={() => save(wire, `seed-${trial.seed}.mxs`)}>
          Save generator packet
        </Download>
      </Actions>
      <Fold label="Repeat this calculation">
        <p>
          MXS1 reads both numbers in big-endian order. Start with seed × 0x9E3779B9 modulo 2³². At
          each step XOR the current state with itself shifted left 13, then right 17, then left 5,
          updating it after each operation. Use unsigned 32-bit arithmetic. Emit the top byte after
          each complete step.
        </p>
        <p>
          The site recreates the sequence from these ten bytes and checks every output. This
          demonstration assumes the receiver has the specified xorshift32 algorithm. It requires no
          learned weights and makes no claim of finding the shortest description.
        </p>
      </Fold>
    </div>
  )
}
