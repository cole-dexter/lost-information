# Replaying rooms 06–09

Run from the repository root. Use a new scratch directory for each attempt. Only the optional weight fetches, browser installation and dependency setup need a network connection. The site never runs these Python tools or requests these weights. The [license inventory](reproduction.md#sources-and-licenses) and [browser credits](../public/credits.txt) identify the third-party inputs.

## Quick verification

```sh
npm ci --ignore-scripts
npm test
npm run measure:arena
npm run measure:limits
git diff --exit-code -- public/arena docs/trials.json
```

The first measurement command reruns the real MozJPEG WebAssembly encoder and decoder, RGB gzip and all six image scores. The second regenerates the input digests, exact arithmetic and gzip packets, statistics and separate known-seed descriptions. The [tests](../tests) also recompute the nested grids, seed prefix, RGB digests, patch comparisons, PCM and frequency-domain errors, audio framing, probabilities and interval boundaries.

For a packet you saved in the museum, supply the input file and an unused output name. These examples use **Save packet** and **Save input** in room 08, and **Save generator packet** under **Seeded bytes** in room 09.

```sh
OUT="$(mktemp -d)"
echo "$OUT"
npm run unpack -- downloads/thought-transformer.mtr "$OUT/thought.bin"
cmp downloads/thought.bin "$OUT/thought.bin"
npm run unpack -- downloads/seed-41.mxs "$OUT/seeded.bin"
```

[The reader](../tools/unpack.ts) accepts `.mtr`, `.mla`, `.mkt`, `.mxs`, `.txt.gz` and `.rgb.gz`. Preserve arbitrary recovered bytes as binary. The reader uses the checked-in weights offline and recomputes a canonical encoding of arithmetic-coded data. These compact teaching formats have no authentication layer. Keep downloads private if the input was private.

## Independent CPU checks

Set up the [image and text environment](reproduction.md#optional-cpu-environment) with the hash-locked [requirements](../tools/requirements.txt) for CPython 3.12 on Linux x86-64. The next checks require no downloaded neural image or audio weights.

```sh
. .venv/bin/activate
OUT="$(mktemp -d)"
export OPENBLAS_NUM_THREADS=1
python -m unittest discover -s tests -p 'test_*.py'
python tools/mind_reference.py --out "$OUT/mind.json"
cmp tests/fixtures/mind.json "$OUT/mind.json"
python tools/verify_wings.py
```

[NumPy reference inference](../tools/mind_reference.py) uses matrix operations and a separate range implementation. The vectors cover the four complete held-out strings, a full byte alphabet and empty input. [The verifier](../tools/verify_wings.py) uses independent RGB decoding and measurements, reconstructs each of the 192 fixed or shuffled inputs from its rule, and checks all 768 packets and 24 generator descriptions against [the stored streams](trials.json). Use `--rgb downloads/morpho.rgb.gz` to also verify the Arena’s live lossless image. For the lossy image pairs it reads the three JPEG bitstreams and the three original CompressAI display PNGs. [Replay the neural packets](reproduction.md#replay-the-neural-packets-without-the-original-photograph) separately to check the learned decoder, including the [cross-CPU comparison](reproduction.md#compare-two-cpu-runs).

To check a local export from **The Anatomy of a Thought** or **The Limits of Intelligence**, pass its path to [verify_export.py](../tools/verify_export.py). Supply one or more of the files you actually saved.

```sh
python tools/verify_export.py downloads/museum-trace.json
python tools/verify_export.py downloads/edited-trace.json downloads/continuation.json
python tools/verify_export.py downloads/eight-trials.json downloads/eight-shuffled.json
python tools/verify_export.py downloads/noise-study.json
npm run unpack -- downloads/thought-transformer.mtr "$OUT/ts-thought.bin"
python tools/mind_reference.py downloads/thought-transformer.mtr --out "$OUT/replay.bin"
cmp "$OUT/ts-thought.bin" "$OUT/replay.bin"
npm run unpack -- downloads/seed-41.mxs "$OUT/ts-seeded.bin"
python tools/mind_reference.py downloads/seed-41.mxs --out "$OUT/rule.bin"
cmp "$OUT/ts-seeded.bin" "$OUT/rule.bin"
```

The verifier checks every reported activation, attention numerator, cumulative frequency, logit, interval, packet and source byte. It checks PCA by an independent eigendecomposition, including the normalized input mean, orthonormality, eigenvalues, projection coordinates and variance. It recomputes edit effects using both inputs. For a continuation it decodes the packet and gives the predictor only the prefix before the marked position. For a secure draw it can verify the supplied bytes, rates and all decodes. A file alone cannot prove the origin of its randomness.

The browser suite can provide the same files using its public, synthetic test inputs.

```sh
npm run build
npm run test:browser -- diagnostics.spec.ts arena.spec.ts chamber.spec.ts --project desktop --output "$OUT/browser"
python tools/verify_export.py "$OUT"/browser/diagnostics*/*.json
python tools/verify_wings.py --rgb "$OUT"/browser/arena-image*/morpho.rgb.gz
python tools/verify_reports.py "$OUT"/browser/chamber*/*.json "$OUT"/browser/arena*/*.json \
  --text-packets "$OUT"/browser/arena-custom*
```

**Compare browser engines.** After [installing the three Playwright browsers](../README.md#engineering), the [parity test](../tests/browser/parity.spec.ts) opens the entrance in desktop Chromium, phone and tablet WebKit, and desktop Firefox. Each visit exports the four held-out sentences and two sets of eight grammar samples, first in order and then shuffled. The test checks the integer model traces against the independently generated fixtures and every fixed packet against the stored streams. Use a separate output directory for this run because Playwright clears its output before each invocation.

```sh
npm run test:browser -- parity.spec.ts --output "$OUT/parity"
python tools/verify_export.py "$OUT"/parity/parity*/*.json
```

The second command recomputes the 24 exports in Python. An identical integer trace and packet are required. The separate display projection uses floating point and is checked with numerical tolerances.

**Chamber and Arena reports.** [The report verifier](../tools/verify_reports.py) reads **Save record**, **Save width comparison** and **Save measurements** files. For a crop it checks the manifest, model, runtime, two seed images, full disagreement and local error if revealed. For the fixed-seed comparison it checks all three conditions, packet identities, center colors, three sets of errors and the closest widths for the selected area. **Save CPU comparison** gives a separate [record](xeon-8370c.json) for [the CPU replay tools](reproduction.md#compare-two-cpu-runs).

For the Arena it checks the selected metric, packet and framing bytes, achieved rates, normalized coordinates, frontier and the batch size at which packet savings cover one model. Public image and sound values are reconciled with the pinned measurement records. Use the separate codec commands below to regenerate those records. A text cost report omits your input and packets. To verify one, save **all four** matching packets for the same message into an empty directory and give its path to `--text-packets`. The verifier requires all four to decode to identical bytes.

```sh
python tools/verify_reports.py downloads/tabby-48-record.json downloads/arena-image.json
python tools/verify_reports.py downloads/tabby-widths-17.json
python tools/verify_reports.py downloads/arena-audio.json
python tools/verify_reports.py downloads/arena-text.json --text-packets downloads/message
```

## Train MTF1 from the supplied corpus

```sh
python tools/train_transformer.py --out "$OUT/mtf"
cmp public/mind/transformer.bin "$OUT/mtf/transformer.bin"
cmp public/mind/transformer.json "$OUT/mtf/transformer.json"
```

[The script](../tools/train_transformer.py) verifies the 329,648 decompressed bytes of the [same normalized books as room 05](reproduction.md#rebuild-the-language-model). It trains from scratch on CPU with one thread, deterministic algorithms and seed 1843. Each of 24 epochs chooses an offset and shuffles 48-byte non-overlapping chunks. The input to each chunk starts with marker 256 and continues with the first 47 true bytes. The targets are all 48 true bytes. AdamW uses batches of up to 64, β values 0.9 and 0.98, weight decay 0.01, gradient norm clipping at 1, and a cosine learning rate from 0.004 to 0.0005. It clips non-embedding weights to ±0.99. The four example strings were checked for exact absence from the training archive. Shorter substrings can occur in training.

| MTF1 field in order | Stored B |
| --- | ---: |
| Four-byte marker, width, window, heads, depth | 8 |
| 257 token and 48 position vectors, 32 signed 16-bit components each | 19,520 |
| Three sets of QKV, output projection, feed-forward expansion and contraction matrices, signed 8-bit | 24,576 |
| 256 × 32 signed 8-bit output matrix | 8,192 |
| 1,025 unsigned 32-bit exponential entries | 4,100 |
| **Shared file** | **56,396** |

Multi-byte model fields are little-endian. Embedding units are 1/1,024. Weight units are 1/128. The lookup table contains `round(262144 × exp(−i/64))` for indices 0 through 1,024. The [deployed integer model](../src/mind/transformer.ts) controls the exhibited activations and probabilities. The training loss uses floating-point weights. See the [hash, model card and seed](../public/mind/transformer.json).

## Rebuild and replay the Chamber

The browser receives only thumbnail inputs, verified records and the requested viewing images. [The manifest](../public/chamber/chamber.json) records the original tabby JPEG digest, crop, references, dimensions, PNG and RGB digests, input to the model after expansion, each seed, exact wire digest and output metrics. The [original manifest](../public/collection/images.json) supplies the CompVis model identity and six file digests. Room 04 shares the three 192-wide butterfly results. This avoids duplicate images in the static build.

```sh
# Optional explicit download of the 337,950,594-byte image model and configuration
python tools/models.py --group ldm --fetch
python tools/models.py --group ldm

# Decode a single browser packet to a new file
python tools/chamber.py --packet downloads/tabby-48-83.seed --out "$OUT/tabby.png"
cmp "$OUT/tabby.png" public/chamber/tabby-48-83.png

# Rebuild from both original sources, using the already checked room 04 aliases
python tools/chamber.py --out "$OUT/chamber"
diff -qr public/chamber "$OUT/chamber"
```

[The generator](../tools/chamber.py) crops `assets/original/tabby.jpg` to the half-open rectangle (0, 0) through (2656, 1992), then uses Pillow 13 Lanczos to reach 768 × 576 RGB8. The butterfly uses the existing 768 × 576 reference. Each bicubic reduction starts with the previous grid. The first step divides both axes by four. Each subsequent step halves both axes. Conditions use RGB PNG at compression level 9. Each `.seed` packet is the unsigned big-endian 32-bit seed followed by that entire PNG.

Decoding resizes 48- or 96-wide conditions to 192 × 144 with bicubic interpolation before using the same [CompVis pipeline](../tools/images.py) as room 04. It runs the pinned Diffusers 0.43.0 super-resolution pipeline on CPU float32, four intra-op threads, one inter-op thread, 50 DDIM steps, η = 0, and a fresh CPU generator seeded with 17, 83 or 241. Allow hours for the full set on a CPU. In a trusted scratch build, `--resume` reuses already-written local PNGs. Use a fresh folder for an independent check.

To replay **all 18** results, including the room 04 aliases, without any high-resolution input or cached viewing copy, stage just six PNG conditions and the digest-checked record.

```sh
D="$OUT/conditions"
mkdir -p "$D/tools" "$D/public/chamber" "$D/public/collection"
cp tools/chamber.py tools/images.py tools/models.py "$D/tools/"
cp public/chamber/chamber.json public/chamber/tabby-192.png public/chamber/tabby-96.png \
   public/chamber/tabby-48.png public/chamber/morpho-96.png public/chamber/morpho-48.png \
   "$D/public/chamber/"
cp public/collection/condition.png "$D/public/collection/"
CACHE="$PWD/.models"
(cd "$D" && python -u tools/chamber.py --check public/chamber --cache "$CACHE")
```

The decoder checks the index digest, lengths, seeds, nested-file identities, expanded input RGB and every reconstructed RGB and PNG hash. It reads neither high-resolution photograph. Floating-point kernels or a different PNG encoder can change exact bytes even if the result looks similar.

## Speech and audio packets

Use a **separate environment** for the Transformers implementation of EnCodec. System packages in the reference run were Debian 13 FFmpeg 7.1.5-0+deb13u1, libopus 1.5.2-2 and libflite 2.2-7. `ffmpeg` must be on PATH. The [audio lock](../tools/audio.txt) includes CPU PyTorch 2.13.0, NumPy 1.26.4, Transformers 5.27.1 and Safetensors 0.8.0. The default input is the checked-in `voice.wav`. Add `--synthesize` to regenerate the source from scratch when the same Flite voice is available.

```sh
OUT="$(mktemp -d)"
uv venv --python 3.12.14 "$OUT/audio-env"
. "$OUT/audio-env/bin/activate"
uv pip install --only-binary :all: --require-hashes -r tools/audio.txt
uv pip check

# Explicit fetch of the two pinned files, then recreate the collection
python tools/sound.py --fetch --out "$OUT/voice"
diff -qr public/sound "$OUT/voice"
python tools/sound.py --synthesize --out "$OUT/synthesized"
diff -qr public/sound "$OUT/synthesized"

# Replay with no WAV file in the input directory
mkdir "$OUT/packets"
cp public/sound/audio.json public/sound/*.mec public/sound/*.opus public/sound/*.flac "$OUT/packets/"
python tools/sound.py --check "$OUT/packets"

# Or replay a single unmodified museum download
python tools/sound.py --packet downloads/encodec-6.mec --out "$OUT/heard.wav"
cmp "$OUT/heard.wav" public/sound/encodec-6.wav
```

[The audio generator](../tools/sound.py) validates the dry voice hash, triples the sample rate from 16 to 48 kHz by linear interpolation, mixes two delayed reflections per channel and adds very quiet integer noise from NumPy seed 226. The spoken words are original. No human voice recording or music is needed. The [record](../public/sound/audio.json) includes source, packet and output SHA-256 values, measured scores and [model revision](https://huggingface.co/facebook/encodec_48khz/tree/c3def8e7185ac8c8efdce6eb8c4a651e487a503e). `--fetch` retrieves only missing pinned files under `.models/encodec`. It checks the configuration and Safetensors hashes before local model loading. Generation and decoding use one CPU thread, deterministic operations and seed 0.

[Framing and signal analysis](../tools/sound_packets.py) are separate from inference. A complete `.mec` packet carries `MEC1`, sample-frame count (u32), codebook count (u8), chunk count (u8), steps (u16), padding count (u16), three float32 normalization gains, then the 10-bit indices in chunk, codebook and time order. All fields are big-endian, most significant bit first. Each of the three chunks has 150 steps, with one zero padding step in the last chunk. There are 2, 4, 8 or 16 codebooks. The shared configuration fixes stereo, 48 kHz and overlap. Reconstruct the first 142,560 stereo frames, multiply by 32,768, round, clip to signed 16-bit and serialize a canonical PCM WAV. `--check` reconstructs the reference from FLAC before checking every decoded WAV hash and score. The single-file option also accepts the exact `.opus` and `.flac` downloads, which use FFmpeg without neural weights.

[Scientific guide](experiments.md) · [Original five rooms and licenses](reproduction.md) · [Return to the museum](../README.md)
