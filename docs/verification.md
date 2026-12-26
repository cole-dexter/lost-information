# Verification record

## Release checks · 26 December 2026

`npm run verify` passed. Biome checked 56 files, TypeScript completed without diagnostics and the Vite production build succeeded. All 22 Node tests and all 25 Playwright tests passed. The final browser run used one worker and took 3.6 minutes. It included 15 desktop Chromium tests, two phone and two tablet WebKit tests, two Firefox tests and four touch tests in Chromium with WebGL disabled.

A clean export of the tracked application was installed with `npm ci --ignore-scripts --offline` using a populated npm cache. It rebuilt the same static files, generated credits, measurements and ZIP archive byte for byte. All 160 lockfile entries have integrity values and use `registry.npmjs.org`. The npm audit returned zero known vulnerabilities.

| Output | Result |
| --- | --- |
| Static site | 32 files, 5,940,601 B in total |
| Offline allowlist | 30 files, 5,936,716 B. The worker and HTTP header rules are separate. |
| `museum-static.zip` | 5,098,234 B. SHA-256 `b0911287392532f928000099164ab9e6659b6c2d79357decd19b86faaab03997` |
| Cloudflare CLI 1.4.0 | `cf deploy ./dist --dry-run` produced a byte-for-byte match for `dist/` and made no traffic changes. |

The archive passed a second CRC and file-by-file comparison with Python’s `zipfile`. It was extracted into an empty directory and served on loopback with `python3 -m http.server`. Chromium with touch enabled and WebGL disabled installed the offline copy and reloaded all five rooms with its network disconnected. The initial packets were 1,066,779 B, 6,110 B, 18,961 B, 51,199 B and 45 B respectively. This separate check runs without Vite. Production header coverage belongs to the Vite preview tests.

## Model reproduction

The optional [CPU pipeline](reproduction.md) passed `uv pip check` in a fresh installation of 62 locked packages. All nine model files downloaded and passed their SHA-256 checks. Starting from the original photograph reproduced all 12 image collection files byte for byte, including the manifest, three entropy streams and three diffusion results. The shorter `--codec-only` path reproduced the same seven files it covers. Retraining from the supplied books reproduced both `predictor.bin` and `language.json` exactly.

The [four Python tests](../tests/test_replay.py) passed separately from the Node and browser suites. They recognized all six published neural packets and rejected 18 mutations, including unknown seeds, changed payloads and truncated streams. They also checked that the reader rejects unsupported file sizes before reading contents and that both model loaders reject missing or incorrect files offline.

**Independent replay passed for all six outputs.** A fresh directory contained the three decoder scripts, the manifest, three MIF1 files and one thumbnail. The verified model files were in a separate cache. No original photograph, reference PNG or output PNG was copied in. The [isolated replay](reproduction.md#replay-the-neural-packets-without-the-original-photograph) took about 20 minutes on this CPU. Each learned level and each of the three seeds matched the recorded SHA-256 for both raw RGB and PNG bytes. A separate `cmp` against the display files also passed for all six. The independent seed 17 and 83 outputs disagreed at 441,558 of 442,368 pixel locations, counting even a one-unit change in one channel.

**Why pin the runtime?** An [earlier build](https://github.com/cole-dexter/lost-information/tree/7cce40e0dd076730cc42f171f791cd7ea3a35746/public/collection) used PyTorch 2.10.0+cpu and Diffusers 0.36.0. With the same thumbnail, model files and seeds, its three images differed from this release at 16, 8 and 8 pixels respectively for seeds 17, 83 and 241. Each change affected a single channel by one unit. Multiple dependencies and some loading code changed together, so this does not isolate one cause. The differences suffice to change the digests. A seed alone cannot guarantee exact reproduction across environments.

## Test environment

The local checks ran in a Debian GNU/Linux 13 x86-64 cloud workspace on an Intel Xeon Platinum 8573C, with a four-core CPU quota and a 16 GiB memory limit. Node.js was v24.22.3, npm was 11.19.1 and Playwright was 1.66.1. Headless Chromium used ANGLE with the SwiftShader software Vulkan device. Image inference and model training ran on CPU. No physical mobile devices or discrete GPU were involved.

The test harness serves the production output on `127.0.0.1`. The application receives the same content security policy as the static build. Expected failures are introduced inside isolated browser contexts. Each test checks for uncaught page errors, console errors, HTTP error responses and page requests to other origins or using methods other than GET.

| Browser configuration | Coverage |
| --- | --- |
| Chromium 161.0.8219.4, 1440 × 900 | Full tour, direct links, keyboard, fullscreen, file input and downloads, byte budgets, JPEG and neural comparisons, text, accessibility, WebGL, faults and offline use |
| WebKit 27.2, 390 × 844 at DPR 3 | Phone emulation with touch, both navigation paths, dialogs, controls, image comparisons and language |
| WebKit 27.2, 820 × 1180 at DPR 2 | Tablet emulation with the same tour and keyboard checks |
| Firefox 162.0.1, 1366 × 768 | Full tour, keyboard navigation, focus, history and reload |
| Chromium with WebGL disabled, touch enabled | Canvas rendering, single-finger drags and layout checks at 390 × 844, 320 × 568, 568 × 320 and 844 × 390 |

Playwright WebKit on Linux exercised the flat path in this environment. The emulations do not establish behavior on physical iOS hardware. The local Firefox executable needed permission to create a content process outside the default command sandbox. Its tests used the same loopback preview. The repository’s CI instructions use standard Playwright dependencies on Ubuntu.

## What is checked

- **Packets and models** — [unit and integration tests](../tests) decompress gzip with Node zlib, exercise MozJPEG WebAssembly at multiple settings, check non-compressible data and unreachable targets, validate PNG files, model provenance and packet framing, and recompute RGB metrics. Text tests exercise the complete byte alphabet, empty inputs, multilingual UTF-8, random sequences, maximum lengths, malformed envelopes, predictor probabilities and precise framing. The standalone reader also checks for existing destinations.
- **Rendered output** — a [browser test](../tests/browser/visual.spec.ts) measures the lit span in a stationary WebGL screenshot, excluding isolated dust. It checks that the lossless view expands to the original width and that three JPEG packet sizes order the sphere widths correctly. A separate check reads RGB from the original PNGs and compares the on-screen sample before and after a keyboard step, change of zoom, change of gain and change of comparison image. The [geometry test](../tests/geometry.test.ts) checks image proportions, crop bounds and focus across 576 combinations of aspect, viewport, pairing, zoom and position.
- **Interactions** — the [Playwright suite](../tests/browser) follows all five rooms, activates both navigation modes, checks dialog focus and history, exercises all three learned levels and all three diffusion seeds, compares actual exported bytes with the saved files, verifies local photo replacement while a difference is visible, and checks that an imported image never feeds the curated model exhibits. A request counter checks that the three draws and comparison controls use one verified thumbnail per visit. One-row and one-column images exercise divider placement, equal pane widths, touch targets and the RGB readout.
- **Accessibility** — axe-core scans WCAG 2.0 A/AA, 2.1 A/AA and 2.2 AA tagged rules in the main views and dialogs. Tests also exercise keyboard-only paths, single-touch gestures, system motion changes and manual pause. These automated checks cannot certify WCAG conformance or replace human testing with assistive technologies.
- **Recovery** — cases include malformed manifests, altered MIF1 and predictor bytes, lost WebGL context, missing WebAssembly, image signature and size limits, text truncation at code point boundaries, retry and navigation. The offline test installs only after an explicit action. It deletes one entry, checks that saving again fetches only that entry, disconnects the browser, opens both `/` and `/index.html`, visits every room and removes only museum caches.
- **Published numbers** — [table checks](../tests/guide.test.ts) compare the rates, distortion scores, model sizes, JPEG matches and lossless text costs in the science guide against the manifest and measurement report. CI rebuilds the report and checks for differences.
- **Illustrations** — `npm run evidence` captures the [stationary screenshots](screens) in Chromium at CSS-pixel scale, including phone and tablet sizes and the WebGL-disabled fallback. Reduced motion provides consistent poses. Artwork is seeded. GPU drivers, font rasterization and viewport geometry can change rendered pixels. The model files and numerical checks have separate digests. Manual WebKit captures were inspected separately. WebKit’s screenshot helper attempted to insert a stylesheet that the production policy blocked. The WebKit interaction suite runs without that screenshot injection.

## Touch regression

The [first CI run](https://github.com/cole-dexter/lost-information/actions/runs/51892693261) found that a quick horizontal swipe could consume the very next tap on **Reset view** in Chromium. A local event trace saw touch and pointer events reach the button without the browser emitting a click. The original interaction test failed seven of 12 repetitions. A separate 35-trial diagnostic missed 26 resets before the fix and none afterward. These timings depend on the host.

The turntable now handles the default action of horizontal single-touch moves and leaves vertical scrolling to the browser. The [expanded test](../tests/browser/flat.spec.ts) swipes in both directions, taps reset once each time and checks that a vertical gesture scrolls the page without rotating the sculpture. It passed 12 consecutive repetitions with `node_modules/.bin/playwright test --project=flat -g 'a single touch' --repeat-each=12` after the production build.

## Performance method

[The local sample](performance.json) reports the browser, renderer, viewport, initial requests, encoded response body bytes, transfer sizes, first contentful paint and time to the first WebGL-ready UI state. Reproduce it with `npm run build` and `npm run profile`. This is one fresh Chromium context on loopback with browser caching initially cold. There is no simulated WAN latency or physical-device power measurement.

The release sample ran at 1440 × 900 and DPR 1 after the model and browser jobs had stopped. The browser recorded 12 navigation and resource entries. Only the reference PNG was requested from the collection on entry. The JPEG modules, neural image samples and language predictor load when needed.

| Observation | Measured value |
| --- | ---: |
| First contentful paint | 292 ms |
| WebGL-ready state | 787 ms |
| Encoded response bodies | 1,054,098 B |
| Browser-reported transfer size | 1,057,698 B |
| Submitted WebGL renders | 96 in 6.141 s, or 15.6/s |
| Image points per draw during the timed interval | 15,960 then 11,400 |
| Final drawing buffer | 647 × 519 |
| Renders in one second after pausing | 0 |

The CPU-based SwiftShader run shows that the adaptive controller traded resolution for motion under load. The result is below the scene’s approximate 30-render-per-second cap. Hardware rendering and different browser workloads can give very different rates. The separate walkthrough was recorded with Playwright’s clock, with holds on reading views. Its 30 fps video encoding is a playback setting.

[The measurement script](../tools/evidence.mjs) begins with motion disabled. It enables motion, waits 1.8 seconds and counts one WebGL clear per Three.js scene render for about six seconds. This measures submitted renders. Physical display refresh can differ. After pausing it allows a short settling interval and counts again for a second. The probe exists only in the test process.

A single curved mesh, a seeded cloud capped at 28,500 image points (13,800 on smaller devices) and at most 1,060 dust points share one renderer. The render buffer is capped near 2.4 million pixels. An adaptive controller reduces resolution and draw range on sustained slow frames, then cautiously recovers. Motion pauses when hidden or out of view. The fallback reuses its painted bitmap on drag and skips the Three.js download. The JPEG worker limits its packet cache to 20 quality settings and drops superseded slider requests.

## Dependency and privacy review

- The npm lockfile pins public registry artifacts. The [CI job](../.github/workflows/verify.yml) runs on same-repository pull requests and pushes to `main`. It uses pinned action revisions, read-only repository access, no persisted checkout credentials, no install scripts and no deploy command. See [GitHub’s guidance on secure Actions use](https://docs.github.com/en/actions/reference/security/secure-use). Runtime licenses, font licenses and bundled JPEG notices are included in [credits.txt](../public/credits.txt).
- [The static response headers](../public/_headers) restrict scripts, connections, fonts and workers to the site. WebAssembly compilation is allowed for JPEG. Dynamic inline style attributes position images and controls. The site forbids embedding and disables camera, microphone, geolocation and payments. A host must honor the headers. The preview server applies the same global policy locally.
- The file picker checks signatures and dimensions before browser decoding. Only the working RGB raster and original file size are retained by the app. The optional service worker has a same-origin allowlist of static paths and ignores query strings by declining those requests. User images and text do not enter the cache. Saved packets and text JSON should be handled as private data when they contain private inputs.
- The optional Python environment is excluded from the website. Its lock contains hashes for the wheels. The model loader verifies full digests before loading state dictionaries in weights-only mode or loading Safetensors offline. The replay tool rejects unrecognized packet bytes. The downloaded checkpoints are absent from Git and the deployable files.
- The Python audit checked all 62 installed distributions by public version, normalizing PyTorch’s local `+cpu` suffix. It reported one advisory for Pillow 13.0.0. [CVE-2026-137940](https://github.com/python-pillow/Pillow/security/advisories/GHSA-rr9w-vmjp-9cg9) concerns integer division and modulo in ImageMath on mode-I inputs. The pinned pipeline never calls ImageMath. It handles a verified JPEG and known RGB PNGs. The browser does not send user files to Python. The listed fix, Pillow 13.1.0, was unavailable from the package index during verification. Recheck before extending the pipeline to other inputs, and regenerate the fixtures when changing the lock.

## Limits

There is one curated photograph. The learned and diffusion decoders run during asset preparation. The public app checks their packets and display copies and recomputes the measurements locally. Custom pictures are supported only with the live conventional codecs. Browser color conversion and orientation may vary for local images. JavaScript and Canvas 2D are required. JPEG also needs WebAssembly. SHA-256 checks in the browser require Web Crypto, normally available over HTTPS or loopback. Offline installation needs service workers and sufficient browser storage. The build targets a dedicated origin at its root.

[Reproduction guide](reproduction.md) · [Scientific methods](science.md) · [README](../README.md)
