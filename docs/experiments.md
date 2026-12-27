# What the receiver already knows

Try one experiment before reading the figures. Open **The Reconstruction Chamber**, choose the nose of the orange tabby and pick the more faithful crop. Now reveal the photograph. A plausible nose, an accurate pixel and a small file are three different achievements.

All measurements below use the included examples. [The tests](../tests/experiments.test.ts) compare the tables with the packets and live calculations. The [original guide](science.md) covers reversible coding, distortion, generative models and surprisal. The [replay instructions](replay.md) show how to check these results with independent decoders.

## 06 · The Reconstruction Chamber

![Two estimates made from one 48 × 36 PNG](screens/remnant.jpg)

**Take away evidence.** Start at 768 × 576 RGB8, or 1,327,104 bytes. Make a 192 × 144 thumbnail with bicubic filtering. Filter that result down to 96 × 72, then again to 48 × 36. Each step uses the preceding result. A [browser implementation](../src/chamber/retained.ts) with fixed-point coefficients checks the surviving RGB values against the [Pillow 13 implementation](https://github.com/python-pillow/Pillow/blob/13.0.0/src/libImaging/Resample.c). Before reveal, this browser check starts from the largest thumbnail. After reveal, it also starts from the full photograph.

**Hold the condition fixed.** The sender keeps a whole PNG, including its file structure. For each draw, add a four-byte seed. The seed selects stochastic variation. It records no pixel readings. The decoder expands the two smaller grids to 192 × 144 with the same bicubic filter. A [CompVis latent diffusion model](https://huggingface.co/CompVis/ldm-super-resolution-4x-openimages/tree/0b55ddf931a8e3a1b426b3a50ddcf325ff84f668) makes a 4× super-resolution image from that input using 50 DDIM steps. All three seeds receive identical condition bytes and identical RGB input. The exact model, pipeline, preprocessing, numerical environment and random generator are shared assumptions. There are 337,948,474 bytes of weights and 2,120 bytes of configuration in the pinned model files.

**Compare.** Each error below averages absolute differences over all RGB channels on the native 0–255 scale. The [records](../public/chamber/chamber.json) identify every retained PNG, the expanded RGB input, the packet and the output by SHA-256. The three 192-wide butterfly samples also appear in room 04. All three reproduced byte for byte on the Chamber’s Xeon 8370C, including their PNG encoding. [A different model below](#can-two-computers-disagree) shows why a seed and a software version alone cannot guarantee such agreement.

| Subject | Width | PNG B | With seed B | MAE 17 | MAE 83 | MAE 241 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Orange tabby | 192 | 52,231 | 52,235 | 6.485 | 5.918 | 6.133 |
| Orange tabby | 96 | 14,256 | 14,260 | 8.265 | 7.502 | 7.967 |
| Orange tabby | 48 | 4,008 | 4,012 | 12.242 | 11.397 | 12.101 |
| Blue morpho | 192 | 51,195 | 51,199 | 7.342 | 6.774 | 7.258 |
| Blue morpho | 96 | 14,435 | 14,439 | 8.926 | 7.769 | 8.675 |
| Blue morpho | 48 | 4,137 | 4,141 | 13.141 | 11.492 | 12.146 |

**Look closer.** Here are two single pixels at the largest retained width. Coordinates count from zero at the upper left of the 768 × 576 reference. Each triplet is red, green, blue. The same butterfly wing spot turns dark in one image and nearly white in another.

| Subject | x, y | Original RGB | Seed 17 | Seed 83 | Seed 241 |
| --- | --- | --- | --- | --- | --- |
| Orange tabby | 410, 204 | 139 58 45 | 156 45 29 | 177 64 5 | 163 56 18 |
| Blue morpho | 626, 268 | 197 201 191 | 102 86 96 | 244 235 227 | 239 234 230 |

The [blind comparison](screens/choice.jpg) scores the same 61 × 61 crop on each image. A lower local error can coexist with a higher full-image error. The difference view can establish disagreement between seeds without the original. Agreement between seeds alone cannot establish accuracy. Revealing the source or increasing the budget loads separately saved information. The sculpture is a visualization of the budget.

**Does a larger packet help every pixel?** Pick seed 17 for the tabby nose. After revealing the original, open [Compare one seed across three widths](screens/widths.jpg). This reverses the experimental control. The initial noise is identical while the condition changes. Compare the center pixel against the same square and then the whole photograph.

| Retained width | Center RGB at (410, 204) | Pixel MAE | Crop MAE | Whole MAE |
| ---: | --- | ---: | ---: | ---: |
| 192 | 156 45 29 | 15.333 | 5.784 | 6.485 |
| 96 | 145 62 49 | 4.667 | 8.091 | 8.265 |
| 48 | 154 97 90 | 33.000 | 18.102 | 12.242 |

At 96 pixels across, the model gets the center color closest. In the wider crop and across the photograph, 192 wins. This selected example illustrates why a single measurement cannot tell the whole story. It gives no estimate of how often this happens.

Now [try the butterfly at 48 pixels](screens/morpho.jpg). Follow the white marks along the outer edge of the right wing. Seed 241 preserves the blue sweep of the wing but loses most of that row of spots. Look back at the 48 × 36 thumbnail. Which individual marks can you still distinguish there?

These are precomputed draws under a **thumbnail condition**. Only the grid verification, comparisons and displays are live here. [Latent diffusion](https://arxiv.org/abs/2112.10752) supplies a learned image prior. [HiFiC](https://arxiv.org/abs/2006.09965) studies a different, jointly trained generative compression system. We make no HiFiC measurements. Local photo import is limited to the actual live codecs in rooms 01 and 02.

## 07 · The Compression Arena

![A rotating view of the measured image frontier](screens/arena.jpg)

**What goes on the axes?** Every point is a complete packet. The horizontal coordinate is log₁₀ bytes per item, height is error and depth is shared model storage. A point lies on the frontier if no other measured point is as good on both cost and error and strictly better on at least one. The path joins discrete settings. It makes no predictions between them. Each medium has its own scale. Switch to 2D or read the table for exact values.

**Can the comparison be fair?** For lossy pairs we require `abs(conventional − neural) / neural ≤ 0.05` on the complete **actual bytes** of the same specimen. A quality setting or a target bitrate alone cannot establish this. All exact methods compete at zero distortion for the shortest packet. The examples are too few to rank codec families in general. No latency, energy or listener-preference result is inferred here.

**Who pays for the decoder?** With a preinstalled decoder, the packet costs `B` bytes. With one model shared over `n` items, the cost per item is `B + W/n`. We count the deployed files of the two text predictors and the required decoder tensors or buffers of the large neural codecs. The full training or encoder checkpoints appear separately. The experiment assumes both parties have the codec software, format definitions and fixed configurations. All methods exclude program size, working memory, display copies and transport outside the file.

If each packet saves `s` bytes against its conventional counterpart, the first batch to save space after shipping one model of `W` bytes is `floor(W/s) + 1` for positive `s`. Zero or negative savings never pay that charge. This calculation assumes different messages of the same lengths and no cross-item compression or duplicate elimination. Pay for each distinct model used.

### Image

The source is the same RGB8 butterfly. [MozJPEG](../tools/arena.ts) uses progressive 4:2:0 JPEG. The frame count in bytes includes markers, tables and other bytes outside the entropy scans. Room 03 supplies the [factorized-prior CompressAI streams](science.md) with a nine-byte header. The published MSE-trained levels use distinct decoders. The browser reads their verified outputs and the JPEG files and recomputes the scores. Live gzip needs 1,066,779 bytes for the framed RGB and returns every channel exactly.

| JPEG / learned | JPEG B | Learned B | Gap | RGB MAE | SSIM-8 | First smaller batch |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Q9 / L1 | 6,745 | 6,433 | 4.85% | 8.234 / 5.812 | 0.7516 / 0.8234 | 19,483 |
| Q29 / L4 | 18,692 | 18,961 | 1.42% | 5.093 / 3.916 | 0.8701 / 0.9000 | Never |
| Q82 / L7 | 63,099 | 62,993 | 0.17% | 2.865 / 2.267 | 0.9573 / 0.9671 | 140,115 |

Each paired score lists JPEG first. **SSIM-8** is our explicitly defined local variant of [structural similarity](https://ieeexplore.ieee.org/document/1284395/). Convert to luma with weights 0.299, 0.587 and 0.114. Use nonoverlapping 8 × 8 blocks, population variances and covariance, and constants `C₁ = (0.01 × 255)²` and `C₂ = (0.03 × 255)²`. Average `(2μxμy + C₁)(2σxy + C₂) / ((μx² + μy² + C₁)(σx² + σy² + C₂))` across blocks. The plot uses one minus that score, so lower is better. This proxy misses chroma errors and depends on the window. Avoid comparing it to Gaussian-window SSIM or treating it as a human judgment.

### Can two computers disagree?

![A single channel differs across two decodes of the same learned packet](screens/precision.jpg)

We ran the same CompressAI code on a second CPU with the [pinned software and weights](reproduction.md#optional-cpu-environment). All three MIF1 packets were **byte-identical**. Every new decoder run on the second host agreed with the others. A small number of its final RGB values differed from the earlier exhibition images. Each changed by one unit on the 0–255 scale.

| Level | MIF1 B | Changed channels out of 1,327,104 | Example x, y | Exhibit RGB · 8573C | Replay RGB · 8370C |
| ---: | ---: | ---: | --- | --- | --- |
| 1 | 6,433 | 15 | 507, 319 | 80 186 207 | 79 186 207 |
| 4 | 18,961 | 10 | 272, 372 | 110 199 213 | 110 199 214 |
| 7 | 62,993 | 22 | 463, 339 | 178 230 226 | 179 230 226 |

Each example is the changed pixel nearest the center. Open **Can two computers disagree?** and choose **Find this pixel**. The left image shows the photograph. The right image and readout use the archived decoder result. The table in that panel gives the second run’s value separately. The comparison counts differences **between the two decodes**. The Arena frontier measures error against the photograph.

[Floating-point evaluation can vary across platforms](https://docs.pytorch.org/docs/stable/notes/numerical_accuracy.html). A small change near a rounding boundary can move one channel to an adjacent integer. The measurements here establish the observed difference without isolating a particular hardware instruction or software kernel. [Replay both comparisons](reproduction.md#compare-two-cpu-runs) using the [recorded packet and output digests](xeon-8370c.json). None of this changes the byte-exact guarantees tested for the lossless coders.

### Speech

![Recorded waveforms and spectra of the decoded samples](screens/speech.jpg)

The exhibit uses original synthetic speech, “The picture is gone. What did you keep?” The duration is 142,560 stereo sample frames at 48 kHz, or 2.97 seconds. Signed 16-bit PCM takes 570,240 bytes. Each WAV for listening adds 44 bytes. Only the encoded files in the [packet record](../public/sound/audio.json) count towards achieved rate. Multiply their byte lengths by eight, then divide by 2.97 seconds and 1,000.

| Codec | Target bit/s | Packet B | Frame B | Achieved kbit/s | PCM MAE | SNR dB | Spectral dB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| EnCodec | 3,000 | 1,151 | 26 | 3.100 | 909.48 | 10.03 | 7.86 |
| Opus | 2,400 | 1,177 | 277 | 3.170 | 3726.93 | -2.77 | 9.42 |
| EnCodec | 6,000 | 2,276 | 26 | 6.131 | 683.57 | 12.45 | 7.36 |
| Opus | 5,400 | 2,302 | 277 | 6.201 | 1546.07 | 5.08 | 9.08 |
| EnCodec | 12,000 | 4,526 | 26 | 12.191 | 533.01 | 14.76 | 7.13 |
| Opus | 11,400 | 4,552 | 277 | 12.261 | 682.73 | 11.69 | 7.25 |
| EnCodec | 24,000 | 9,026 | 26 | 24.312 | 432.54 | 16.55 | 6.92 |
| Opus | 23,400 | 9,052 | 277 | 24.382 | 625.42 | 12.64 | 6.36 |

- [EnCodec](https://arxiv.org/abs/2210.13438) uses [the 48 kHz stereo model](https://huggingface.co/facebook/encodec_48khz) and 2, 4, 8 or 16 residual codebooks. The museum’s MEC1 format stores three sets of 150 steps per book as 10-bit indices, including the padded final step. A 26-byte prefix carries dimensions, padding and normalization gains. There is no second entropy model. We count 38,100,440 bytes of decoder tensors and codebook embeddings. The full model file is 76,291,152 bytes, plus 803 bytes of configuration.
- [Opus](https://www.rfc-editor.org/rfc/rfc6716) uses libopus with constant bitrate and 40 ms frames. [Ogg headers and lacing](https://www.rfc-editor.org/rfc/rfc7845), the identification packet and comments occupy 277 bytes. We selected lower encoder targets to account for this overhead. The achieved files differ from their paired neural packets by 26 bytes each. At those lengths it would take 1,465,402 items for the EnCodec decoder charge to be repaid.
- [FLAC](https://www.rfc-editor.org/rfc/rfc9639) costs 275,864 bytes. Its 60-byte prefix ends after the metadata blocks. The remaining size includes the internal frame structures. The offline reference decoder compares both channels sample by sample before accepting the packet. The listening reference doubles as its exact output.

The large codecs ran offline. The browser verifies packet identity and computes the displayed measurements from the decoded PCM. **MAE** is in signed integer sample units. **SNR** is 10 log₁₀ of signal power divided by error power, infinite for the exact reference. We keep time alignment as decoded, so even a small delay or phase shift can change these values considerably. Negative SNR means error power exceeds reference power.

**Spectral dB** is our RMS difference of log magnitudes. Sample 96 evenly spaced 1,024-frame Hann windows per channel, with starting positions rounded down. Divide PCM by 32,768, compute all 513 nonnegative-frequency FFT magnitudes per window, scale by twice the reciprocal window sum, convert to 20 log₁₀ magnitude with a −90 dB floor, then take the RMS of paired differences across channels, windows and bins. This omits phase and much of human hearing. At the highest tested rate EnCodec has less sample error and Opus has less spectral error. Listen and decide which imperfections you notice.

### Text

All four encoders run locally and verify exact recovery. Compare equal input and zero errors, with actual packet bits per input byte. A byte has no perceptual approximation here. Gzip carries a ten-byte header and eight-byte trailer. The three predictive methods use the arithmetic format below. Their shared charges are zero for adaptive pairs, 32,024 bytes for the room 05 network and 56,396 bytes for MTF1. The [cost table](screens/costs.jpg) exposes both the single-item and shared assumptions.

## 08 · The Anatomy of a Thought

![Live projection of one sentence and its numerical controls](screens/thought.jpg)

**One token is one byte.** The local predictor sees UTF-8. The letter “é” in the supplied example occupies two bytes, the butterfly four. Every possible byte has a code, including bytes that would be invalid UTF-8 by themselves. The input controls preserve complete code points and limit Anatomy to 95 bytes. The packet itself records only bytes. The decoder has a hard limit of 512 per packet. There is no transmitted vocabulary, unknown symbol, end token or normalization step. A text box can canonicalize line breaks. The saved input bytes are the reference.

**Follow the signal.** The [Museum Byte Transformer](../public/mind/transformer.json) is an original 42,528-parameter causal network trained on two public-domain books. It uses the [transformer architecture](https://arxiv.org/abs/1706.03762) at a small scale. At each position a learned 32-component token embedding is added to a learned position embedding. Each of three blocks applies normalization, four causal attention heads of width eight, an output projection and a residual connection. A second normalized path passes through 64 ReLU units and back to 32 dimensions, then adds the residual. The readout maps the final normalized vector to 256 logits.

The first position sees a special start marker, ID 256. Each later position in that block takes the preceding byte as input. Position 49 sees a fresh start marker. At most 47 message bytes and one marker influence a prediction. A complete distribution is computed **before** reading the target. The extra question mark at the end of the display requests one last distribution with no coded target.

**Read the drawing.** Straight segments join actual residual states at successive depths. The software collects the inputs and all three block outputs for every available position since the most recent reset. It normalizes each vector to unit length, centers the set and computes three principal axes of the 32 × 32 scatter matrix by [Jacobi rotations](../src/mind/projection.ts). Each point is a projection onto those axes. The displayed variance fractions show how much variation survives. The basis is shared across depths but refitted when the selected prefix changes. Comparing absolute coordinates across different prefixes is unreliable.

Curves at a selected block correspond to one attention head’s coefficients on its inputs. The shape of each curve is illustrative. The underlying integer weights, normalized fractions, embedding coordinates, probabilities and projected coordinates are accessible in tables or the exported trace. [Attention weights alone can be misleading explanations](https://arxiv.org/abs/1902.10186). Neither the projection nor the attention diagram reveals a thought or establishes consciousness.

### Put the forecast to work

[Language Modeling Is Compression](https://arxiv.org/abs/2309.10668) connects prediction to coding. In this implementation the deployed [integer network](../src/mind/transformer.ts) is shared exactly. Subtract each logit from the largest, round to 1/64 units and cap the difference at 16. Use a stored exponential table to obtain nonnegative integers `wᵢ`. Assign each byte `1 + floor(32512 × wᵢ / Σw)` counts. Divide by the **actual sum of counts**. Rounding means that denominator can vary. The probability used by the coder and the probability in the display come from the same cumulative frequency table.

- The ideal cost of a byte with forecast probability `p` is `−log₂ p`. Summing gives ideal bits. Dividing by the number of input bytes gives empirical cross-entropy under that predictor. This differs from a plug-in estimate of the source’s entropy.
- The [arithmetic coder](../src/codec/arithmetic.ts) starts with the inclusive interval from 0 to 2³² − 1. For width `R` and cumulative boundaries `a,b` out of `T` it retains offsets `floor(Ra/T)` through `floor(Rb/T) − 1`. Matching leading bits can be written immediately. Middle-half renormalizations defer decisions until a later bit resolves them. Click a byte to see [actual endpoints and emitted bits](screens/interval.jpg). A fractional surprisal does not imply a fractional stored bit.
- One unbroken interval spans all context resets. Termination emits two bits beyond the renormalization count, settling outstanding deferred bits. Zero padding aligns the stream to bytes. A four-byte model tag and a big-endian four-byte decoded length precede it. The decoder reads zero beyond the stream for lookahead and stops after the specified count. Model tags MTR1, MLA1 and MKT1 select the transformer, byte network and adaptive pair estimator. These demonstration formats use no checksum. The replay tools check canonical encoding and fixture hashes where available.

The first four [reference vectors](../tests/fixtures/mind.json) are held-out strings. Their complete byte sequences are absent from the training archive. Individual words or fragments can occur there. The last two test an ascending byte alphabet and an empty message directly in code. **Wire bits = 64 + arithmetic bits + padding bits.**

| MTR1 input | Raw B | Ideal bits | Arithmetic bits | Padding bits | Wire B | Wire bits |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| sentence | 30 | 71.833 | 73 | 7 | 18 | 144 |
| surprise | 32 | 83.514 | 85 | 3 | 19 | 152 |
| unicode | 17 | 135.948 | 137 | 7 | 26 | 208 |
| reset | 78 | 226.912 | 228 | 4 | 37 | 296 |
| alphabet | 256 | 3,440.628 | 3,442 | 6 | 439 | 3512 |
| empty | 0 | 0 | 2 | 6 | 9 | 72 |

The 30-byte sentence “The light on the wing is blue.” has ideal cost 71.833 bits, about 2.394 per byte. The 144-bit file costs 4.8 bits per byte. If the receiver lacks the 56,396-byte predictor, this single message costs 56,414 bytes with the model.

### Change one thing

Select **Blue** and inspect the “b” at position 26. [Replace the preceding space with “q”](screens/context.jpg). The table reports the probability of that same “b” and the packet for each whole sentence.

| Previous byte | Count | Total | Probability | Surprise in bits | Whole packet B |
| --- | ---: | ---: | ---: | ---: | ---: |
| space | 1292 | 32,735 | 3.9468% | 4.663 | 18 |
| q | 2 | 32,736 | 0.0061% | 13.999 | 20 |

We rerun both messages, keeping all byte positions fixed. Total variation is half the sum of absolute differences over all 256 probabilities. The change measures the effect of that edit on this model. It does not identify which internal path caused it. At target 49 in **Context reset**, an edit to position 48 leaves the target distribution unchanged. The full packet can still change.

[Let the model continue](screens/continuation.jpg) removes both the packet and the true suffix from the generator’s inputs. Given only the prefix through the space, it chooses “a little the” in twelve greedy steps. Ties use the lower byte value. These bytes need not form valid text. The arithmetic decoder instead reads enough information to recover “blue.” and stop. Models can memorize material. Their weights provide no general guarantee of a reversible archive of their training corpus.

## 09 · The Limits of Intelligence

![Eight sequences drawn as strands, with local coding results](screens/limits.jpg)

**An experiment about prediction.** Follow each strand from left to right. The longitudinal position is the byte index. Radius measures the byte’s value or its surprisal under the selected predictor. The turns separate the samples visually. They carry no information about a physical process. The tabular view gives every observed length. The browser runs all four codecs from a fresh state on each input, decodes and compares every byte.

- **Repeat** cycles through “wing ” from a seeded phase. **Grammar** selects from eight nouns and eight verbs inside a fixed sentence. Both truncate to the requested byte length. Some phases and results repeat.
- **Mixed** replaces positions of each grammar sample with seeded bytes. Each position has its own threshold and replacement value. The chance control changes the threshold cut, retaining all earlier selections. Replacements can happen to equal their originals.
- **Seeded bytes** takes the top octet of each output of a [xorshift32](https://www.jstatsoft.org/article/view/v008i14) generator. The seeds are 41, 103, 227, 389, 547, 661, 797 and 947. The [fixture code](../src/mind/limits.ts) multiplies each by 0x9E3779B9 modulo 2³² before the first step. The four coders see only the message bytes.
- **Secure random** asks the browser’s [cryptographic random source](https://www.w3.org/TR/WebCryptoAPI/#Crypto-method-getRandomValues) for eight fresh arrays. If that operation fails, the room reports the error. It never substitutes a seeded draw. Exported samples can be replayed privately. Saving a file cannot certify how its bytes were generated.

The conventional baseline uses gzip. **Adaptive pairs** learns counts from the decoded prefix. For each previous byte, including a start-of-message row, a [Krichevsky–Trofimov estimator](https://ieeexplore.ieee.org/document/1056331) predicts each successor with probability `(2c + 1)/(2N + 256)`, where `c` counts the pair and `N` counts the context’s observed successors. **Byte network** uses a pretrained six-byte context. **Transformer** uses the same MTF1 model as room 08. Fixed weights are excluded from the packet table. Charge them separately under the same assumptions as the Arena.

### Hold the histogram fixed

[Shuffle the same eight samples](screens/shuffle.jpg) uses a common Fisher–Yates permutation with seed 2026 for each length. It preserves each histogram exactly. The [fixed results](trials.json) include lengths 64, 192 and 384, both orders, and all actual encoded files in Base64. Base64 is a storage convenience outside the measured wires.

For **192 raw bytes** the table reports mean packet bytes ± sample standard deviation across eight examples. SD uses a denominator of seven. It describes variation among these specific, sometimes repeated fixtures. The paired rows are dependent and the intervals are not population confidence estimates.

| Input | Order | Mean H₀ | Gzip B | Pairs B | Byte network B | Transformer B |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Repeat | Original | 2.322 | 27.00 ± 0.00 | 90.00 ± 0.00 | 94.88 ± 0.83 | 83.13 ± 0.64 |
| Repeat | Shuffled | 2.322 | 108.00 ± 0.00 | 143.00 ± 0.00 | 219.38 ± 7.42 | 207.63 ± 7.76 |
| Grammar | Original | 3.897 | 108.88 ± 2.23 | 160.50 ± 1.60 | 69.00 ± 2.00 | 65.75 ± 2.12 |
| Grammar | Shuffled | 3.897 | 145.13 ± 1.55 | 184.38 ± 1.41 | 206.25 ± 7.57 | 198.88 ± 2.64 |
| 50% replacement | Original | 5.874 | 213.38 ± 2.00 | 196.88 ± 1.13 | 250.00 ± 8.60 | 249.88 ± 8.27 |
| 50% replacement | Shuffled | 5.874 | 215.00 ± 0.00 | 198.88 ± 0.35 | 277.38 ± 6.55 | 271.13 ± 6.31 |
| Seeded bytes | Original | 6.931 | 215.00 ± 0.00 | 200.75 ± 0.46 | 350.13 ± 2.75 | 335.50 ± 5.24 |
| Seeded bytes | Shuffled | 6.931 | 215.00 ± 0.00 | 201.00 ± 0.00 | 349.50 ± 2.33 | 337.00 ± 5.45 |

[Shannon entropy](https://people.math.harvard.edu/~ctm/home/text/others/shannon/entropy/entropy.pdf) depends on a distribution. Here `H₀ = −Σ fᵢ log₂ fᵢ` uses the observed frequencies of individual bytes within one message. We average that statistic across messages. It ignores order and is biased down on short samples. It cannot exceed log₂ of the number of distinct observed symbols. At 64 bytes it can never exceed six bits per byte even under uniform independent sampling from 256 symbols. The estimate alone conveys neither the histogram to a receiver nor the order of the symbols.

The transformer often compresses the grammar because the surrounding words help. The same histogram shuffled costs more than the original 192 bytes under this model. On a repeated pattern, a conventional dictionary can do better. The poor result for unpredictable data also reflects the predictor’s confident errors and the overhead of short packets.

### Move the threshold

[The paired noise study](screens/sweep.jpg) runs 160 complete encodes and decodes on demand. The last column counts transformer packets strictly shorter than 192 bytes.

| Replacement chance | Mean positions replaced | Transformer B | Shorter |
| --- | ---: | ---: | ---: |
| 0% | 0.0 | 65.75 ± 2.12 | 8 / 8 |
| 25% | 46.6 | 173.50 ± 14.42 | 7 / 8 |
| 50% | 95.6 | 249.88 ± 8.27 | 0 / 8 |
| 75% | 143.9 | 301.00 ± 10.47 | 0 / 8 |
| 100% | 192.0 | 336.25 ± 4.40 | 0 / 8 |

There is no universal threshold at 50%. This is the first of these five settings at which this particular mean is at least 192 bytes. The samples at 100% use a different portion of the seeded stream from **Seeded bytes**.

### When the sender knows more

The [ten-byte recipe](screens/generator.jpg) uses a different premise. The creator already knows the generator and seed of a particular fixture. MXS1 specifies the rule with a four-byte tag, the length in two bytes and the seed in four bytes. The receiver has the generator installed. This reconstructs the seeded fixtures exactly. It supplies no such description for arbitrary input or for the browser’s secure draws.

A finite sample can compress by chance. There are fewer binary strings shorter than a fixed length than there are strings of that length, so a one-to-one lossless code cannot shorten every one. These experiments neither establish algorithmic randomness nor measure intelligence. They test which regularities a specified decoder can use and what the sender still has to say.

[Return to the museum](../README.md) · [Replay the packets](replay.md) · [Sources and licenses](reproduction.md#sources-and-licenses)
