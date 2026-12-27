import { Icon, Modal } from './common.tsx'
import { Offline } from './Offline.tsx'

const reading = [
  ['RFC 1951 · DEFLATE', 'https://www.rfc-editor.org/rfc/rfc1951'],
  ['RFC 1952 · Gzip', 'https://www.rfc-editor.org/rfc/rfc1952'],
  ['ITU-T T.81 · JPEG', 'https://www.itu.int/rec/T-REC-T.81/en'],
  [
    'Ballé et al. · Variational Image Compression with a Scale Hyperprior',
    'https://arxiv.org/abs/1802.01436',
  ],
  ['Bégaint et al. · CompressAI', 'https://arxiv.org/abs/2011.03029'],
  ['CompressAI · Model zoo', 'https://interdigitalinc.github.io/CompressAI/zoo.html'],
  ['Blau & Michaeli · The Perception-Distortion Tradeoff', 'https://arxiv.org/abs/1711.06077'],
  [
    'Mentzer et al. · High-Fidelity Generative Image Compression',
    'https://arxiv.org/abs/2006.09965',
  ],
  ['HiFiC · Interactive supplement', 'https://hific.github.io/'],
  [
    'Rombach et al. · High-Resolution Image Synthesis with Latent Diffusion Models',
    'https://arxiv.org/abs/2112.10752',
  ],
  [
    'CompVis · 4× super-resolution model',
    'https://huggingface.co/CompVis/ldm-super-resolution-4x-openimages',
  ],
  ['Delétang et al. · Language Modeling Is Compression', 'https://arxiv.org/abs/2309.10668'],
  ['Vaswani et al. · Attention Is All You Need', 'https://arxiv.org/abs/1706.03762'],
  ['Jain & Wallace · Attention is not Explanation', 'https://arxiv.org/abs/1902.10186'],
  [
    'Shannon · A Mathematical Theory of Communication',
    'https://people.math.harvard.edu/~ctm/home/text/others/shannon/entropy/entropy.pdf',
  ],
  [
    'Krichevsky & Trofimov · The Performance of Universal Encoding',
    'https://ieeexplore.ieee.org/document/1056331',
  ],
  ['Wang et al. · Structural similarity', 'https://ieeexplore.ieee.org/document/1284395/'],
  ['Défossez et al. · High Fidelity Neural Audio Compression', 'https://arxiv.org/abs/2210.13438'],
  ['EnCodec · 48 kHz stereo model', 'https://huggingface.co/facebook/encodec_48khz'],
  ['RFC 6716 · Opus', 'https://www.rfc-editor.org/rfc/rfc6716'],
  ['RFC 7845 · Ogg Opus', 'https://www.rfc-editor.org/rfc/rfc7845'],
  ['RFC 9639 · FLAC', 'https://www.rfc-editor.org/rfc/rfc9639'],
]
export function Notes({ close }: { close: () => void }) {
  return (
    <Modal title="Field notes" close={close}>
      <p class="lede">
        How much of a butterfly can you leave out before a machine has to imagine the rest?
      </p>
      <section class="note offline-note">
        <h3>Take the museum offline</h3>
        <Offline />
      </section>
      <section class="note">
        <h3>Following the specimen</h3>
        <p>
          The sculpture follows the bright blue wings of a common morpho. Along the dark margin are
          small white spots. Watch for them in each reconstruction.
        </p>
        <p>
          Drag or use the arrow keys to rotate the sculpture. Home resets its angle. Source, Packed
          and Decoded show stages of a transfer. The core grows with the packet’s share of raw
          bytes, capped at the raw size. Its radius uses a cube root and a small visibility offset.
          Particles are an illustration, never a count of bits.
        </p>
        <p>
          Compare uses the full photograph. Move the divider to an edge for one image, or choose
          Side by side. At 4× and 8×, move the small locator with a pointer or arrow keys. The views
          are scaled to your screen. Measurements use the full raster.
        </p>
        <p>
          Choose Read RGB to mark a pixel and read both sets of channel values. With that button
          focused, the arrow keys move one pixel at a time. X and Y start at zero in the top left.
          These numbers come from the two unlit images, before any difference gain.
        </p>
        <p>
          Difference shows per-channel absolute errors at the selected gain, clipped at 255. Black
          means the two pixels match. Restoring the source always reads the saved reference. Moving
          backwards cannot undo a lossy operation.
        </p>
      </section>
      <section class="note">
        <h3>01 · Exactness</h3>
        <p>
          A file can contain metadata and an already compressed picture. Our reference is the
          decoded grid of red, green and blue values. Gzip finds repeats and codes common symbols
          efficiently. If there are few repeats, even a lossless packet can grow larger than its
          input.
        </p>
      </section>
      <section class="note">
        <h3>02 · A choice about detail</h3>
        <p>
          JPEG describes blocks with spatial frequencies. Coarse rounding discards distinctions,
          often in fine textures. Watch the leaf break into blocks at low settings. The quality
          scale controls the encoder. Its values cannot tell us the fraction of information
          preserved.
        </p>
      </section>
      <section class="note">
        <h3>03 · The decoder knows something</h3>
        <p>
          The learned transform maps pixels into numbers called latents. Rounding and entropy coding
          turn them into a compact stream. The matching network turns that stream back into RGB. A
          different trained model is used for each of the three levels.
        </p>
        <p>
          Rate is the number of bits per reference pixel here. Distortion is the measured error
          against those pixels. Perception asks a separate question about whether an image looks
          natural. A smaller error does not guarantee a more convincing image.
        </p>
      </section>
      <section class="note">
        <h3>04 · New evidence or a good guess?</h3>
        <p>
          HiFiC combines a learned codec with adversarial training to favor perceptual quality. This
          exhibit uses a different experiment. A CompVis diffusion model sees only the same 192 ×
          144 thumbnail and a random starting state controlled by a seed. It produces a 768 × 576
          candidate without seeing the high-resolution reference. This is conditional
          super-resolution. We use a PNG thumbnail as input and have no learned encoder for this
          experiment.
        </p>
        <p>
          Switch the comparison to another seed. If the pattern of white spots changes, the
          thumbnail alone did not force that answer. A convincing new detail is not evidence about
          the original. The saved PNG outputs let you compare the same runs offline.
        </p>
      </section>
      <section class="note">
        <h3>05 · Prediction can be lossless</h3>
        <p>
          A strong prediction leaves less to specify. An arithmetic coder spends roughly −log₂ p
          bits for a byte given probability p. Fractional costs add up over a message. The predictor
          and coding rules must agree at both ends.
        </p>
        <p>
          Our tiny model was trained for this exhibit. It illustrates the principle studied by
          Delétang and colleagues. It does not replicate their benchmarks. Generating from
          predictions alone cannot guarantee the training text will be recovered.
        </p>
      </section>
      <section class="note">
        <h3>06 · Same clue, different answers</h3>
        <p>
          Choose the tabby or the morpho. Reduce the width to 96 or 48 pixels. Each step leaves one
          quarter as many pixels as the last. The PNG byte count changes by a different amount. Two
          seeds give the same diffusion model different starting noise.
        </p>
        <p>
          Try the choice between two crops before you reveal the original. The score compares just
          that small square, so another crop may give a different answer. The original comes from a
          separate file. Moving the slider back loads a larger saved thumbnail.
        </p>
      </section>
      <section class="note">
        <h3>07 · What has to travel?</h3>
        <p>
          Compare a picture, a spoken question and a message. A point on the frontier improves on
          one cost only by giving up something on the other. Include weights and try sending just
          one item. Then share the same decoder across a million items.
        </p>
        <p>
          Use the 2D view or the table for exact comparisons. Listen at a comfortable volume. Opus
          and EnCodec play the same scene at the same time position. A smaller spectral difference
          does not guarantee clearer speech.
        </p>
      </section>
      <section class="note">
        <h3>08 · Where a bit comes from</h3>
        <p>
          Follow the highlighted letter in Blue. Change to Quartz. The transformer has seen the same
          prefix when it predicts the first different byte. Its forecast is identical. The true next
          byte selects a different part of the coding interval.
        </p>
        <p>
          The orbiting points show three coordinates of a projection of 32 numbers. Turn the view by
          dragging or with the arrow keys. Choose a layer and a head to follow the attention
          weights, or read the exact values in the tables. These measurements cannot tell us what a
          model is thinking.
        </p>
      </section>
      <section class="note">
        <h3>09 · What order buys</h3>
        <p>
          Select Grammar. Shuffle the same eight samples. The byte counts are unchanged, but a model
          that predicts from nearby letters now faces a very different task. The gold strand follows
          one sample. Change the radius to see where the predictor was surprised.
        </p>
        <p>
          Seeded bytes always repeat on request. Secure random draws fresh bytes on this device. A
          short message can fit an unlikely pattern by chance. No finite experiment can certify
          algorithmic randomness or measure intelligence from a packet length.
        </p>
      </section>
      <section class="note">
        <h3>What runs where</h3>
        <p>
          Gzip, JPEG, pixel comparisons, listening analysis, text prediction and arithmetic coding
          run here. Opening the prediction rooms loads small local models with the exhibit. The byte
          network is 32,024 bytes and the transformer is 56,396 bytes. Their weights do not
          guarantee an exact archive of their training books.
        </p>
        <p>
          The neural image codec, 18 diffusion draws and audio encodings were run ahead of time on
          CPU. Large model weights stay out of the museum. It downloads real packets and display
          copies from this site. There are no requests to AI services.
        </p>
        <p>
          Local photographs are for rooms 01 and 02. Restore the butterfly or reload to clear them.
          Your text stays in the current room. No input goes to the server or the offline
          collection. There are no trackers. Keep any downloaded traces or packets private if they
          contain personal material.
        </p>
      </section>
      <section class="note">
        <h3>Specimen &amp; credits</h3>
        <p>
          <a
            href="https://commons.wikimedia.org/wiki/File:Common_Morpho_(Morpho_helenor).jpg"
            target="_blank"
            rel="noreferrer"
          >
            Common morpho, Nosferattus (2021) <Icon id="upRight" size={15} />
          </a>
          . CC0 1.0. Resized for measurement and masked, lit and dispersed for display.
        </p>
        <p>
          <a
            href="https://commons.wikimedia.org/wiki/File:Orange_tabby_cat_closeup.jpg"
            target="_blank"
            rel="noreferrer"
          >
            Orange tabby, Miscellaneous contributor (2018) <Icon id="upRight" size={15} />
          </a>
          . CC0 1.0. Cropped and resized for the chamber.
        </p>
        <p>
          The museum’s spoken question was synthesized locally with the CMU US SLT voice in Flite.
          Both language models were trained on public-domain editions of Alice’s Adventures in
          Wonderland and The Time Machine.
        </p>
        <p>
          Typeset in Newsreader, DM Sans and IBM Plex Mono. This software is based in part on the
          work of the Independent JPEG Group.
        </p>
        <p>
          <a href="/credits.txt" target="_blank" rel="noreferrer">
            Licenses and acknowledgments <Icon id="upRight" size={15} />
          </a>
        </p>
        <p>
          <a
            href="https://github.com/cole-dexter/lost-information"
            target="_blank"
            rel="noreferrer"
          >
            Source and reproducibility guide <Icon id="upRight" size={15} />
          </a>
        </p>
      </section>
      <section class="note">
        <h3>Further reading</h3>
        <div class="sources">
          {reading.map(([title, href]) => (
            <a key={href} href={href} target="_blank" rel="noreferrer">
              {title}
              <Icon id="upRight" size={16} />
            </a>
          ))}
        </div>
      </section>
    </Modal>
  )
}
