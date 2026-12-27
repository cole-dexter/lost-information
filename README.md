# The Museum of Lost Information

*When does compression stop preserving reality and start creating it?*

A blue morpho hangs in a dark room. Fold its pixels into a sphere and lower the byte budget. Keep an eye on the white spots along the wing. In nine rooms, you can test what travels in a file, what the receiver already knows and which details a decoder can invent.

![The entrance with a morpho wing dispersing into illuminated pixels](docs/screens/entrance.jpg)

## Visit locally

Use Node.js 24 and npm. The static exhibition includes both photographs, the synthetic speech, two small language models and the results of large model runs. All fonts, code and data load from the museum’s own origin. Visiting requires no Python, API key, paid inference, WebGL or GPU service.

For this review, check out `codex/museum-new-wings`. After release, use the default branch.

```sh
git clone --branch codex/museum-new-wings https://github.com/cole-dexter/lost-information.git
cd lost-information
npm ci --ignore-scripts
npm run build
npm run preview -- --host 127.0.0.1
```

Open the local address printed by Vite. For live editing use `npm run dev -- --host 127.0.0.1`. Offline saving is enabled in the production build.

**Portable copy.** Run `npm run package` to rebuild and verify `artifacts/museum-static.zip`. Unzip into an empty directory, then serve that directory at the web root. For example, run `python3 -m http.server 8080 --bind 127.0.0.1` there and open [the local entrance](http://127.0.0.1:8080/). A direct `file://` visit would block modules and workers.

**Save offline.** Choose **Field notes → Save offline** on HTTPS or localhost. Review the exact uncompressed byte count first. Wait for **Remove offline copy**, then reopen the same address in the same browser without a connection. If a browser evicts a file, open Field notes while connected and save again. A complete new edition waits for old museum tabs to close before activating. Installed copies can check for updates online.

## Nine rooms

**Begin the tour** follows the rooms in order. Open [Exhibits](docs/screens/directory.jpg) and choose **Jump to rooms 06–09** to go straight to the four experiments. The numbered footer offers direct access. Each hash route can be bookmarked. The links below open screenshots of this build.

| Room | Try this | What runs |
| --- | --- | --- |
| [01 · Lossless](docs/screens/packed.jpg) `#lossless` | Fold the butterfly, decode it and look for a single lit pixel in **Difference**. | Live gzip over dimensions and RGB8. Every channel is checked. |
| [02 · Lossy](docs/screens/jpeg.jpg) `#lossy` | Magnify the wing and lower the JPEG target to 1,000 B. Check the size actually reached. | Live MozJPEG in a worker. The target selects the nearest tested packet. |
| [03 · Learned](docs/screens/tablet.jpg) `#learned` | At level 4, compare the leaf texture with JPEG. | Three precomputed CompressAI entropy streams and decodes. The nearby JPEG is encoded locally. |
| [04 · Generative](docs/screens/diffusion.jpg) `#generative` | Switch between seeds 17 and 83. Check the thumbnail for the pale wing spot. | Three precomputed CompVis super-resolution draws from one PNG. |
| [05 · Language](docs/screens/language.jpg) `#language` | Compare bytes 16 and 34. Try equally long noise or your own message. | A live six-byte-context neural predictor, arithmetic coder and gzip. |
| [06 · The Reconstruction Chamber](docs/screens/chamber.jpg) `#chamber` | Choose a photograph. Shrink the grid to 48 pixels. Pick a crop before revealing the original, then [hold a seed fixed](docs/screens/widths.jpg) and see whether more bytes help every pixel. | Two photographs × three nested conditions × three real diffusion draws. The browser verifies the condition and measures disagreement. Large-model inference was done offline. |
| [07 · The Compression Arena](docs/screens/arena.jpg) `#arena` | Compare a matched pair. Include the decoder cost, change the batch size and [switch audio tracks](docs/screens/speech.jpg) mid-word. | Real JPEG, CompressAI, Opus, EnCodec, FLAC, gzip and three text predictors. Precomputed image and speech packets, live measurements and text coding. |
| [08 · The Anatomy of a Thought](docs/screens/thought.jpg) `#thought` | Follow one byte through three layers. [Change the preceding space](docs/screens/context.jpg), then try an edit across the context reset. | The included MTF1 transformer runs locally. Inspect actual vectors, attention, forecasts, [coding intervals](docs/screens/interval.jpg) and recovered bytes. |
| [09 · The Limits of Intelligence](docs/screens/limits.jpg) `#limits` | [Shuffle the same bytes](docs/screens/shuffle.jpg), introduce [noise](docs/screens/noise.jpg) or request eight fresh secure draws. | Four real lossless coders per sample, live in a worker. Compare lengths and dispersion with fixed seeds or browser randomness. |

In rooms 01–05, open **Measurements** for exact files and accounting. In 06–09 use the controls beneath each experiment to save packets, inspect numbers and export evidence. A displayed PNG or WAV is a viewing copy unless explicitly identified as a payload. Restoring the reference reads a separate saved image.

![A real attention head and a projected path through the byte transformer](docs/screens/thought.jpg)

## Controls and privacy

- Drag horizontally to rotate, or focus the artwork and use the arrow keys and **Home**. Tap a point in a spatial view or use the equivalent selectors, tables and byte controls. The Arena has a separate 2D view. The top bar pauses motion and the app follows system reduced-motion changes.
- Drag or tap the image divider. **Home** and **End** expose a whole image. At 4× or 8×, drag the locator or use arrows. **Enter** recenters it. Focus **Read RGB** and use arrows to move one pixel at a time.
- **Tab** reaches the skip link, navigation, experiments and scrollable tables. **Escape** dismisses dialogs. The [flat entrance](docs/screens/fallback.jpg) works without WebGL. See the [phone](docs/screens/thought-phone.jpg) and [tablet](docs/screens/arena-tablet.jpg) layouts.
- **Try a photo** accepts JPEG or PNG up to 12 MiB, 20 megapixels and 8,192 pixels per side. The browser applies orientation, composites onto white and fits the image inside 768 × 768 without enlarging it. Only rooms 01 and 02 accept local photos. Restore the butterfly or reload to discard one. Browser color handling and resampling can vary.
- Custom text, images and fresh draws stay in browser memory. There is no upload endpoint, tracking or third-party runtime request. Audio starts only on request and the app does not use a microphone. Offline storage contains listed public assets only. **Lossless downloads and traces can contain your complete input.** External research links open only when followed.
- The live text models are 32,024 and 56,396 bytes. The site never downloads third-party image or audio checkpoints. The [optional CPU workflows](docs/reproduction.md) require a separate, explicit fetch.

## Inspect the evidence

- [Foundations and original rooms](docs/science.md) and [experiments in rooms 06–09](docs/experiments.md) explain the measurements, primary research and scientific limits.
- [Reproduction and licenses](docs/reproduction.md) and the [additional replay commands](docs/replay.md) document the inputs, pinned environments, model versions, seeds and packet formats.
- [Original measurements](docs/measurements.json), [chamber conditions](public/chamber/chamber.json), [matched images](public/arena/images.json), [speech packets](public/sound/audio.json), [transformer record](public/mind/transformer.json) and [768 fixed streams](docs/trials.json) are machine-readable. [Collection and runtime credits](public/credits.txt) ship with the site.
- [Compare two CPU runs](docs/reproduction.md#compare-two-cpu-runs) to see where identical learned packets gave slightly different RGB values. In the Arena, **Find this pixel** takes you to [one measured example](docs/screens/precision.jpg).
- [Verification and limitations](docs/verification.md) records the actual test environment, browser coverage, dependency review and local performance samples.

## Engineering

[The entry point](src/main.tsx) manages hash navigation, focus and the visitor’s local reference. [The scene](src/scene) uses Three.js, bounded point clouds and a Canvas fallback. [Codecs](src/codec), [collection checks](src/collection.ts) and [inspection controls](src/ui) power the first five rooms. [Shared components](src/wings) load each expansion on demand and render interactive 3D coordinates with Canvas projection. [Chamber](src/chamber), [Arena](src/arena) and [the two prediction rooms](src/mind) own their experiments. Heavy live coding runs in disposable workers. The build generates a digest-checked offline collection from static files only.

```sh
# Linux development machine or CI runner with installation privileges
node_modules/.bin/playwright install --with-deps chromium firefox webkit
npm run verify
npm run check:offline
npm run measure
npm run measure:arena
npm run measure:limits
node tools/notices.mjs
npm run evidence
npm run profile
npm run check:cloudflare
```

`npm run verify` runs lint, unit tests, type checking, production build and browser tests. Browser tests use loopback port 4321. Evidence and profiling use 4322. The separate offline check on 4323 closes its server before following the whole tour. The read-only CI job checks same-repository pull requests and pushes to `main`. It has no deployment step.

## Cloudflare Workers static assets

[The production configuration](cloudflare.config.ts) keeps the existing `compression.co-dex.io` domain and assets-only setup. The deployment input is the entire `dist/` directory, including `_headers` and the browser service worker, `worker.js`. Serve at the root of a dedicated origin. Hash routes require no rewrites. The app needs no server code or secrets.

Run `npm run build` and `npm run check:cloudflare` for a dry run. **The connected production branch is `main`.** Use the repository’s review and release process before merging. Keep edge rewriting and analytics injection off so the installed resources retain their build digests. After an approved release, check headers, WebAssembly and an offline reload on the intended origin. See [Cloudflare project configuration](https://developers.cloudflare.com/cf/projects/).
