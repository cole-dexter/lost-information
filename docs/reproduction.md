# Reproduction and provenance

The museum can run offline from a prepared static build. The model pipeline below is optional. It is for inspecting the evidence, rebuilding the supplied fixtures or replaying a saved packet. Commands start at the repository root. This page covers the original five rooms and the shared image environment. The [replay guide for rooms 06–09](replay.md) adds the Chamber, Arena, transformer and repeated trials.

## Check the existing collection

```sh
npm ci --ignore-scripts
npm test
npm run measure
node tools/notices.mjs
git diff --exit-code -- docs/measurements.json public/credits.txt
```

The tests use Node’s zlib as an independent gzip decoder, run the actual browser JPEG WebAssembly, decode PNGs with CRC checks, compare digests, recompute image metrics, and decode messages with a fresh predictor. The [image manifest](../public/collection/images.json) and [language manifest](../public/collection/language.json) give the pinned inputs and results. The [measurement report](measurements.json) includes SHA-256 for the complete packets and decoded RGB. `npm run measure` reads the precomputed PNGs for rooms 03 and 04. The independent CPU replay below exercises the neural decoders themselves.

## Read a downloaded packet

Open **Measurements** in rooms 01–05 and save the packet or stream. The following examples assume you copied those downloads into an empty `downloads/` directory in your working copy. Pass your own paths if needed. Output files are created exclusively.

```sh
npm run unpack -- downloads/museum-lossless.rgb.gz downloads/decoded.png
npm run unpack -- downloads/message.mla downloads/decoded.txt
npm run unpack -- downloads/message.txt.gz downloads/gzip.txt
cmp downloads/decoded.txt downloads/gzip.txt
```

The image reader creates a new lossless PNG with the decoded RGB values. Its PNG compression choices can differ from the stored reference. Open the downloaded `.jpg` directly in an image viewer. Room 03 and 04 packets need the matching model files. The Python commands below replay both.

| Export | Exact representation |
| --- | --- |
| `.rgb.gz` | fflate 0.8.4, gzip level 6, mtime 0. Decompressed data starts with width and height as two big-endian unsigned 16-bit integers, followed by row-major RGB8. |
| `.jpg` | Complete progressive MozJPEG file, including tables and headers. jSquash JPEG 1.6.0 defaults with integer quality overridden. The exported JSON includes the encoder and decoder options. |
| `.mif` | Four ASCII bytes `MIF1`, one unsigned level byte, width and height as unsigned big-endian 16-bit integers, then one entropy-coded latent stream. MIF1 is the museum’s envelope. This fixture’s latent shape is height/16 × width/16. |
| `.seed-png` | One unsigned big-endian 32-bit seed, then the complete, identical `condition.png`. The model identifier, schedule and software are shared. |
| `.mla` | `MLA1`, then a big-endian unsigned 32-bit count of uncompressed UTF-8 bytes. The 32-bit interval coder writes bits most significant first, terminates and zero-pads to a whole byte. |
| `.txt.gz` | The UTF-8 bytes in one gzip member, level 6 and mtime 0. |
| `.json` | A human-readable record of measurements, parameters and relevant digests. Its size is excluded from the communication channel. The language record exposes the original message byte by byte. |

The arithmetic decoder uses previously decoded bytes only. It starts from the full inclusive range 0…2³²−1 and renormalizes on either half or the middle half. The header supplies the number of symbols, and the bit reader extends the last byte with zeros. The standalone reader verifies a canonical re-encoding. These teaching envelopes do not provide authentication. Only read trusted downloads.

## Optional CPU environment

The reference run used Linux x86-64, glibc ≥ 2.34, CPython 3.12.14 and uv 0.13.9. The locked wheel set is specific to that platform. No CUDA or network inference is used. Install only if you want to retrain or regenerate. Other hardware and library versions can change floating-point results. See the [dependency review](verification.md) before installation.

```sh
uv venv --python 3.12.14 .venv
. .venv/bin/activate
uv pip install --only-binary :all: --require-hashes -r tools/requirements.txt
uv pip check
python tests/test_replay.py
OUT="$(mktemp -d)"
echo "$OUT"
```

The [replay tests](../tests/test_replay.py) run without downloading weights. They check the six recognized packets, reject 18 altered versions, exercise the file size limits and confirm that missing or incorrect model files fail verification offline. They also check the two CPU records independently and verify that a failed comparison writes no output.

[Direct requirements](../tools/requirements.in) include exact CPU wheels for PyTorch 2.13.0+cpu and torchvision 0.28.0+cpu. The [complete lock](../tools/requirements.txt) includes transitive hashes. To deliberately update it, edit the direct requirements and run `uv pip compile --python-version 3.12 --only-binary :all: --generate-hashes --no-header tools/requirements.in -o tools/requirements.txt`. Treat a changed runtime as a new experiment and revalidate the outputs.

### Rebuild the language model

```sh
python tools/train_language.py --out "$OUT/text"
cmp "$OUT/text/predictor.bin" public/collection/predictor.bin
cmp "$OUT/text/language.json" public/collection/language.json
```

[The training script](../tools/train_language.py) reads the included `assets/training/books.txt.gz` and verifies a 329,648-byte normalized corpus. The first six positions of the initial context are a reserved start symbol. Each consecutive six-byte window predicts the next byte. The architecture embeds 257 values into 16 dimensions, flattens the six embeddings, projects 96 inputs to 64 hidden units with activation clipped to [0, 4], then projects to 256 scores. It has 26,960 trainable scalars. Training uses one CPU thread, deterministic algorithms, seed 1876, AdamW, shuffled batches of 512, 14 epochs and learning rate 0.005 dropping to 0.001 for the last three epochs. The script contains the exact clamps and quantization.

`MLM1` stores a 4-byte marker, 4,112 signed 8-bit embedding weights, 6,144 signed 8-bit hidden weights, 64 signed 32-bit hidden biases, 16,384 signed 8-bit output weights, 256 signed 32-bit output biases and 1,025 32-bit exponential lookup entries. Multi-byte values are little-endian. Total size is 32,024 B. [Integer inference](../src/codec/predictor.ts) gives every symbol at least one count, with cumulative total at most 32,768. No runtime exponential approximation can change the coding decisions. The model digest is `3c48c0464335a7eac19ffd6e45039ec67817e40a558bea79a07e266573b79485`.

The optional `--refresh` flag downloads the two pinned public-domain source files, checks their original digests and rewrites the local training archive from the book bodies. The generator joins normalized whitespace within each book and separates the books by one newline. If an upstream edition changes, use the checked-in snapshot. The passage in the exhibit was written separately for this project.

### Fetch and check the image models

```sh
python tools/models.py --fetch
python tools/models.py
```

[tools/models.py](../tools/models.py) specifies each public URL, revision and complete SHA-256. The first command downloads missing files to the ignored `.models/` directory. The second checks them offline. For just the learned codec add `--group codec` to both commands. For only super-resolution use `--group ldm`. The files total 53,109,638 B for the three CompressAI checkpoints and 337,950,594 B for CompVis including configuration. Python wheels and working memory are additional.

### Replay the neural packets without the original photograph

```sh
python tools/reconstruct.py downloads/museum-learned-q4.mif --out "$OUT/learned"
python tools/reconstruct.py downloads/museum-generative-17.seed-png --out "$OUT/draw"
# Or reconstruct every included result without any browser downloads
python tools/reconstruct.py --check-all --out "$OUT/replay"
```

[The replay tool](../tools/reconstruct.py) accepts only the checked-in learned streams or the exact thumbnail and one of the three listed seeds. It checks these bytes against the manifest before native model decoding. In `--check-all` mode it frames each condition with its seed, then reads the three MIF1 packets. It does not open the high-resolution source or any cached output PNG. Each result is checked against the recorded RGB and PNG digests. Exact file equality can depend on the processor, numerical kernels and PNG encoder. A mismatch is reported even if the difference looks imperceptible.

For a stronger separation, the following alternative creates a fresh working directory containing just the scripts, manifest and retained inputs. Point `--cache` at the verified weights. The comparisons with the museum’s display copies happen after inference.

```sh
ISOLATED="$OUT/only-packets"
mkdir -p "$ISOLATED/tools" "$ISOLATED/public/collection"
cp tools/images.py tools/models.py tools/reconstruct.py "$ISOLATED/tools/"
cp public/collection/images.json public/collection/condition.png \
   public/collection/q1.mif public/collection/q4.mif public/collection/q7.mif \
   "$ISOLATED/public/collection/"
CACHE="$PWD/.models"
(cd "$ISOLATED" && python tools/reconstruct.py --cache "$CACHE" --check-all --out decoded)
for name in q1 q4 q7 seed-17 seed-83 seed-241; do
  cmp "$ISOLATED/decoded/$name.png" "public/collection/$name.png" || exit 1
done
```

### Compare two CPU runs

The original learned images in rooms 03 and 07 were produced on an Intel Xeon Platinum 8573C. On an Intel Xeon Platinum 8370C, all three MIF1 files were identical to the published ones. The three decoded images [differed slightly](experiments.md#can-two-computers-disagree) even with the same software versions. The default replay still requires exact gallery bytes and reports a mismatch on this second machine. For an explicit check of the independent 8370C observation, run the following after installing the codec weights.

```sh
python tools/reconstruct.py public/collection/q1.mif public/collection/q4.mif \
  public/collection/q7.mif --compare-to docs/xeon-8370c.json --out "$OUT/second"
python tools/compare_decodes.py "$OUT/second" --learned-only
```

Use the same command with downloaded Arena files in place of the three paths. [The second record](xeon-8370c.json) contains hashes, lengths, difference counts and the nearest changed pixel to the center, if one exists. The script checks its pinned digest before selecting an expected output. The selected comparison requires exact agreement in both PNG and RGB SHA-256 and file length. It never retries with the other target or uses a numerical tolerance. Only a verified PNG is written. For an isolated run use an absolute path to that record.

The three room 04 diffusion outputs **matched exactly on both CPUs** with the pinned runtime. After fetching both model groups, use the full check to include those packets. Each diffusion row has zero changed channels and an empty example.

```sh
python tools/reconstruct.py --check-all --compare-to docs/xeon-8370c.json --out "$OUT/all-six"
python tools/compare_decodes.py "$OUT/all-six"
```

[The comparison script](../tools/compare_decodes.py) runs **after** inference and checks the two sets of files. It counts pixels and channels that differ, the maximum channel difference and total absolute change. It selects the nearest changed pixel to the center of the image in squared Euclidean distance, breaking ties in row order. To measure another trusted run, generate images in a new folder with `tools/images.py --codec-only` as below, check the three MIF1 files with `cmp`, then run `python tools/compare_decodes.py "$OUT/images" --learned-only --measure "$OUT/new.json"`. This creates a separate local record. It cannot authorize new outputs for the replay tool.

### Rebuild the entire collection from the source JPEG

```sh
python tools/images.py --cache .models --out "$OUT/images"
for file in "$OUT"/images/*; do
  cmp "$file" "public/collection/$(basename "$file")" || exit 1
done
```

Use `--codec-only` for the reference and three learned packets and reconstructions without running diffusion. Always pass a scratch `--out` when checking a build. The generation scripts default to `public/collection/` for deliberate fixture refreshes. To verify a refresh, rerun `npm test`, `npm run measure`, `npm run verify` and `npm run evidence`, and review the manifests and the tables in the [science guide](science.md).

[tools/images.py](../tools/images.py) hashes the original, uses Pillow Lanczos to resize and strips ancillary image data. All PNGs are RGB8, compression level 9. Neural inference uses CPU float32, four intra-op threads, one inter-op thread and deterministic algorithms.

- **Learned** uses CompressAI 1.2.8, `bmshj2018-factorized` at MSE levels 1, 4 and 7. Only verified checkpoint tensors are loaded, with `weights_only=True`. The encoder emits a single ANS stream. The script writes it and decodes the file it just wrote. The result is multiplied by 255 and rounded to RGB8.
- **Conditional** uses `CompVis/ldm-super-resolution-4x-openimages` at revision `0b55ddf931a8e3a1b426b3a50ddcf325ff84f668` through Diffusers 0.43.0. Only the six pinned files are staged. Two fp16 Safetensors files are loaded as float32. The thumbnail uses Pillow bicubic downsampling by four. Each draw unpacks the seed and PNG, normalizes the retained RGB to [−1, 1] and runs `LDMSuperResolutionPipeline` with 50 DDIM steps, η = 0 and a new CPU generator seeded with 17, 83 or 241. Inference runs offline. Allow substantial CPU time for the 150 denoising steps and three image decodes.

## Sources and licenses

| Material | Origin and use |
| --- | --- |
| Photograph | [Common Morpho (Morpho helenor), Nosferattus, 2021](https://commons.wikimedia.org/wiki/File:Common_Morpho_(Morpho_helenor).jpg), [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Original bytes are in `assets/original/morpho.jpg`. Only the clean reference, derived images and packets enter the static build. The silhouette, highlights and particles belong to the art view. |
| Second photograph | [Orange tabby cat closeup, Miscellaneous contributor, 2018](https://commons.wikimedia.org/wiki/File:Orange_tabby_cat_closeup.jpg), [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). The preserved JPEG is `assets/original/tabby.jpg`. The Chamber uses a crop and a resized RGB reference. |
| Learned model | [CompressAI model zoo](https://interdigitalinc.github.io/CompressAI/zoo.html) and the [BSD-3-Clause-Clear project license](https://github.com/InterDigitalInc/CompressAI/blob/master/LICENSE). The project license grants no patent rights. The repository includes streams and local reconstructions. No checkpoint license beyond the upstream terms is assumed. |
| Diffusion model | [CompVis revision and model card](https://huggingface.co/CompVis/ldm-super-resolution-4x-openimages/tree/0b55ddf931a8e3a1b426b3a50ddcf325ff84f668), labeled Apache-2.0. Only the condition, local outputs and provenance are distributed. No third-party neural image weights are bundled. |
| Spoken specimen | Original words, synthetic speech with [Flite CMU US SLT](https://github.com/festvox/flite/blob/master/lang/cmu_us_slt/cmu_us_slt.c) and a seeded room response. The [Carnegie Mellon license](https://github.com/festvox/flite/blob/master/COPYING) accompanies Flite upstream. Only the rendered speech and its encodings and decodes are included here. No music, external recordings, voice data, Flite, FFmpeg or libopus binaries are distributed. |
| Neural speech codec | [EnCodec 48 kHz revision](https://huggingface.co/facebook/encodec_48khz/tree/c3def8e7185ac8c8efdce6eb8c4a651e487a503e), [MIT model card](https://huggingface.co/facebook/encodec_48khz). The static bundle includes the original packets and decoded waveforms. The full weights and configuration are separate optional downloads. |
| Byte transformer | Original 42,528-parameter causal network. Its [56,396-byte weight file](../public/mind/transformer.bin) is released under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). See the [training record](../public/mind/transformer.json) and [training code](../tools/train_transformer.py). |
| Text | Lewis Carroll, [Alice’s Adventures in Wonderland](https://www.gutenberg.org/ebooks/11) (1865), and H. G. Wells, [The Time Machine](https://www.gutenberg.org/ebooks/35) (1895). Project Gutenberg lists both as public domain in the US. The training archive contains normalized book bodies without the distribution boilerplate. The predictor was trained for this project. |
| Typography | Newsreader, DM Sans and IBM Plex Mono via Fontsource. SIL Open Font License 1.1. Only local Latin webfonts are served. |
| Runtime | Three.js, Preact, Valibot and fflate under MIT. jSquash JPEG under Apache-2.0 with the separate bundled codec licenses. This software is based in part on the work of the Independent JPEG Group. See [complete runtime notices](../public/credits.txt), regenerated by [tools/notices.mjs](../tools/notices.mjs). |

[Return to the museum](../README.md)
