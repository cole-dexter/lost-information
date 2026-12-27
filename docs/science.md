# What did the packet preserve?

Look at the white markings along the dark tip of the butterfly’s right wing. Suppose a decoder paints a very convincing spot there. What would count as evidence that the camera saw it?

**No universal byte threshold separates preservation from invention.** A reversible code specifies every value in its chosen representation. Lossy encoders can map distinct inputs to one packet. A decoder can use prior knowledge to choose among compatible pictures. A particular detail can be faithful, blurred, misplaced or newly introduced. Looking convincing is insufficient to decide which happened.

This guide follows the first five rooms with one photograph, three learned quality levels and three draws from one conditional generator. Its [companion guide](experiments.md) adds a second photograph, synthetic speech and two live prediction experiments. The measurements describe these examples. They provide no population estimate, human preference study or new research benchmark.

![Source wingtip and a candidate reconstructed from the retained thumbnail](screens/diffusion.jpg)

## First choose the reference

The [source photograph](https://commons.wikimedia.org/wiki/File:Common_Morpho_(Morpho_helenor).jpg) was published as a 2,800 × 2,100 JPEG of 1,202,605 bytes. We resize it once to 768 × 576 with Lanczos and store that RGB8 raster as a 704,682-byte PNG. **This resized raster is the reference.** Its 442,368 pixels contain 1,327,104 plain channel bytes in red, green, blue order. It cannot attest to information lost by the camera, the earlier JPEG encoding or the resize. Input metadata and container formatting fall outside the comparison.

The sculpture cuts out the wings, shapes and lights a textured surface, and scatters seeded samples in 3D. Its compact core has radius `0.075 + 0.62 × ∛min(1, packetBytes / rawRGBBytes)` in scene units. A small offset keeps tiny packets visible. The graphic saturates when encoding expands the data. Sample density adapts to the device. The particles have no one-to-one correspondence to bits. **Source** always reads a retained reference. Returning to it has no bearing on the reversibility of a codec.

**Compare** and **Difference** operate on the full rectangular RGB data. The browser scales the image to the viewport. The magnifier enlarges a crop, showing extra vertical context when two narrow panes sit side by side. The difference image uses `min(255, round(gain × abs(a − b)))` separately per channel. Gain changes only the illustration.

At 4× or 8×, choose **Read RGB**. The rings mark the same pixel in both panes. Move the small box or press an arrow key with the RGB button focused to step by a single pixel. The values come from the two unmodified rasters even in the [amplified difference view](screens/difference.jpg). Coordinates start at (0, 0) in the top left.

## Read the measurements

- **Rate** in bits per reference pixel is `8 × packetBytes / (width × height)`. A packet includes the headers described below. Raw RGB8 is 24 bits per pixel. Bytes in this exhibition are eight bits each.
- **Changed pixels** counts locations where any channel differs. **MAE** averages absolute differences over all 1,327,104 channels on a 0–255 scale. **PSNR** in dB is `10 log₁₀(255² / MSE)`, with MSE averaged over those same channel values. An exact match has infinite PSNR, exported as JSON `null`. These calculations use RGB code values without a linear-light transform.
- **Perception** concerns the distribution and appearance of reconstructed images. These pixel errors cannot establish naturalness or truth. See [Blau and Michaeli, The Perception-Distortion Tradeoff](https://arxiv.org/abs/1711.06077).
- **Shared costs** include the decoder implementation and any matching trained weights. Per-image sizes assume these are already available to both parties. Precomputed PNGs let visitors inspect the outputs cheaply. Those files are part of the website transfer, outside the simulated communication channel.

The table is rounded for reading. [Full measurements and packet digests](measurements.json) come from `npm run measure`. The fixture tests read the encoded files and recompute the errors against the reference.

| Method | Packet B | Bits/pixel | MAE | PSNR dB |
| --- | ---: | ---: | ---: | ---: |
| Gzip of framed RGB | 1,066,779 | 19.2922 | 0 | ∞ |
| MozJPEG Q1 | 2,022 | 0.0366 | 37.080 | 14.39 |
| MozJPEG Q8 | 6,110 | 0.1105 | 8.784 | 26.01 |
| MozJPEG Q95 | 190,218 | 3.4400 | 1.420 | 41.61 |
| MozJPEG Q100 | 442,911 | 8.0098 | 0.379 | 51.51 |
| Learned level 1 | 6,433 | 0.1163 | 5.812 | 28.88 |
| Learned level 4 | 18,961 | 0.3429 | 3.916 | 32.22 |
| Learned level 7 | 62,993 | 1.1392 | 2.267 | 37.32 |
| Thumbnail + seed 17 | 51,199 | 0.9259 | 7.342 | 25.96 |
| Thumbnail + seed 83 | 51,199 | 0.9259 | 6.774 | 26.80 |
| Thumbnail + seed 241 | 51,199 | 0.9259 | 7.258 | 26.19 |

## 01 and 02 · Repetition and rounding

The lossless station encodes two 16-bit dimensions followed by RGB with gzip. It decompresses the actual member and compares every channel. DEFLATE combines references to earlier byte sequences with codes reflecting symbol frequencies. Incompressible data can grow after framing. There is no arbitrary lossless budget. This experiment and the reference PNG use different input preparation, so their sizes differ even though both preserve this raster. See [RFC 1951](https://www.rfc-editor.org/rfc/rfc1951) and [RFC 1952](https://www.rfc-editor.org/rfc/rfc1952).

In the lossy station, MozJPEG converts the picture to a form using spatial frequencies in blocks and quantizes coefficients. Finer distinctions can merge. The quality control is specific to the encoder. Even at Q100 it changes 298,316 pixels of this reference. The slider can request an approximate byte target. A binary search among integer qualities 1–100 keeps the closest tested size. JPEG rate need not be strictly monotone. A 1,000-byte target yields 2,022 bytes here. See [ITU-T T.81](https://www.itu.int/rec/T-REC-T.81/en).

## 03 · A learned code

The analysis network maps RGB values into a latent representation. The entropy bottleneck quantizes it, models the distribution of symbols and codes them with ANS. A separate run reads the saved stream and applies the matching entropy decoder and synthesis network. The three pretrained models use a rate–distortion objective with mean squared error. This is the **factorized-prior baseline** in [Ballé et al.](https://arxiv.org/abs/1802.01436), implemented by [CompressAI](https://arxiv.org/abs/2011.03029). Its [model zoo](https://interdigitalinc.github.io/CompressAI/zoo.html) lists the trained quality levels.

| Level | ANS stream B | Header B | Decoder tensors B | Full checkpoint B | Nearest JPEG tested |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 | 6,424 | 9 | 6,078,540 | 12,064,291 | Q9 · 6,745 B |
| 4 | 18,952 | 9 | 6,172,236 | 12,157,987 | Q29 · 18,692 B |
| 7 | 62,984 | 9 | 14,852,172 | 28,887,360 | Q80 · 68,522 B |

The **decoder tensors** column sums element count times element size for the synthesis transform and entropy bottleneck state, including persistent buffers. The checkpoint also contains encoder state and serialization overhead. Neither value is peak memory usage. A recipient lacking a shared model must obtain the matching decoder somehow. Especially for a single photograph, that cost can easily dominate the packet.

JPEG comparisons use a similar budget and report their actual sizes. At level 4 the JPEG is 269 bytes smaller and its MAE is 5.093 versus 3.916. A comparison on one specimen at different rates cannot rank these codecs in general.

## 04 · The same evidence, different details

[HiFiC](https://hific.github.io/) uses a learned representation with an adversarially trained decoder to pursue perceptual quality. See [Mentzer et al., High-Fidelity Generative Image Compression](https://arxiv.org/abs/2006.09965). The [original research setup](https://github.com/tensorflow/compression/blob/master/models/hific/README.md) specifies legacy TensorFlow 1.15, TensorFlow Compression 1.3, Python 3.6–3.7 and CUDA 10. We selected a CPU-reproducible experiment that exposes the retained image and lets visitors vary a seed. The gallery makes no claim to run HiFiC.

Each draw receives **exactly the same 192 × 144 bicubic thumbnail**, encoded as 51,195 PNG bytes. We prefix a four-byte seed to specify one run. The model is [CompVis 4× super-resolution](https://huggingface.co/CompVis/ldm-super-resolution-4x-openimages), from the [latent diffusion](https://arxiv.org/abs/2112.10752) family. Its random initial latent depends on the seed. Fifty DDIM steps with η = 0 and a learned image decoder produce a candidate. The high-resolution original is excluded from this inference. The model assumes 337,948,474 bytes of shared weight files, 2,120 bytes of configuration, and matching software.

The thumbnail is an explicit, conventional condition. The experiment measures conditional generation without a jointly trained compression encoder. **Thumbnail · 4×** uses nearest-neighbor replication solely to reveal the retained values. The comparison JPEG achieves 50,911 bytes. The nearest of the three learned packets is 62,993 bytes. Distinct seeds produce measurable disagreements even with an identical thumbnail. An invented marking might happen to match a real one. Evidence of agreement requires the separately retained reference.

The initial crop deliberately centers on a pale wing marking at **X 626, Y 268**. The reference pixel is RGB (197, 201, 191). Seed 17 gives (102, 86, 96), while seed 83 gives (244, 235, 227). This local example is easy to see. The scores in the table use the whole photograph.

![Two draws from the same thumbnail with their RGB values at one pale spot](screens/seeds.jpg)

## 05 · A prediction plus the missing information

[Delétang et al., Language Modeling Is Compression](https://arxiv.org/abs/2309.10668) connect next-token probabilities and lossless coding. This room illustrates that principle with a small, independently trained network. It does not reproduce the paper’s benchmark results.

Every UTF-8 byte is a token. A character can occupy several bytes. At each step the shared model assigns positive integer frequencies to 256 byte values using up to six preceding bytes. The coder subdivides a numerical interval in proportion to those frequencies. A likely byte leaves a large interval and costs relatively little to specify. The decoder reads enough bits to find the chosen interval and predicts the next distribution from bytes it has already decoded. See [Witten, Neal and Cleary, Arithmetic Coding for Data Compression](https://doi.org/10.1145/214762.214771).

The ideal cost for an observed byte is `−log₂ p`. In the passage, byte 16, the letter **e**, has probability 0.806276 and costs about 0.311 ideal bits. Byte 34, **u**, has probability 0.003450 and costs about 8.179 ideal bits. The bits on the wire encode the whole sequence. There is no separate fractional-bit field for a letter.

| Message | Input B | Ideal bits | Coded bits including termination | Padding bits | Header bits | Total B | Gzip B |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Passage | 112 | 290.487 | 291 | 5 | 64 | 45 | 69 |
| Noise | 112 | 1,469.320 | 1,470 | 2 | 64 | 192 | 131 |

The shared predictor file is **32,024 B**. It includes quantized weights, biases, a lookup table and a format marker. Byte tokenization needs no vocabulary file. Sending the model alongside just one 45-byte passage would require at least 32,069 bytes. Both arithmetic and gzip decoders recover each message exactly.

Noise is a reproducible sequence of printable ASCII symbols from a 64-character alphabet and xorshift32 seed 2026. The seed is withheld from the decoder. It is hard for this English predictor to anticipate, even though other descriptions of that sequence could be shorter. Sampling from a language model chooses a plausible continuation. The lossless stream records which continuation actually occurred. Training can memorize some content, but weights alone provide no general reversible archive of the corpus.

[Continue to rooms 06–09](experiments.md) · [Reproduce these numbers and inspect the file formats](reproduction.md) · [Return to the museum](../README.md)
