# Verification record

## Nine-room review build · 27 December 2026

The review version starts at the same museum entrance and retains the original five hash routes. All checks here used local builds of the feature branch. The [previous verification record](https://github.com/cole-dexter/lost-information/blob/eb4132530ca0fc487585926641fac25ed318b35a/docs/verification.md) covers the earlier five-room edition.

`npm run verify` passed lint, 55 Node tests, TypeScript, the production build and 63 Playwright tests. The local browser suite ran serially in 28.1 minutes with 40 desktop Chromium, 5 phone WebKit, 5 tablet WebKit, 5 Firefox and 8 WebGL-disabled Chromium cases.

| Output | Result |
| --- | --- |
| Static site | 99 files, 23,504,537 B |
| Offline allowlist | 97 files, 23,489,792 B before transfer compression. The service worker and HTTP header rules are separate. |
| Portable ZIP | 21,029,270 B. SHA-256 `2f4f8ca45d2d95f4a25e0fba6ea76492ca5749b2670057deaf7e1be2129b62c8` |
| Cloudflare CLI 1.4.0 | `cf deploy ./dist --dry-run` produced an identical assets directory. No live deployment was requested or performed. |

A separate export of the tracked project used `npm ci --offline --ignore-scripts` with a populated npm cache. Lint, tests, type checking, build and packaging passed there. All static files, the portable ZIP, runtime credits, JPEG packet files, reports and trial streams matched byte for byte after regeneration.

## Where the numbers come from

Follow [Reproduction](reproduction.md) for rooms 01–05 and [Replay](replay.md) for the independent checks on the four new rooms. Browser iteration and Python replay are separate tests. In particular, comparing a saved PNG against its own digest would tell us little about the relationship between that image and its packet.

- **Reconstruction.** A fresh directory contained only the three decoder scripts, the pinned record and six retained PNGs. It had no full photograph and no cached outputs. The verified model lived in a separate local cache. [Offline CPU decoding](replay.md#rebuild-and-replay-the-chamber) reproduced all 18 RGB and PNG digests, including the three shared room 04 outputs. That run took about 5 hours 13 minutes while sharing the CPU with other checks. A separate single-file decode from the browser’s 4,012-byte `tabby-48-83.seed` download matched the display PNG byte for byte. The test suite also starts from the reference photos to check each reduction, condition and expanded model input.
- **Images.** MozJPEG reproduced the three Arena files and RGB digests. An independent Pillow and NumPy pass matches the JPEG and learned RGB digests and recomputes the image measurements. [The second CPU experiment](experiments.md#can-two-computers-disagree) found identical learned packets and a small change in their decodes. The 6,433, 18,961 and 62,993 bytes from the original 8573C run matched both the browser downloads and the re-encoded files on this 8370C. Three independent decodes on the second host agreed with each other. Relative to the display files, 15, 10 and 22 channel values differed respectively, each by exactly one unit. The default strict replay correctly reports the mismatch. The explicit second check requires the full [additional RGB and PNG digests](xeon-8370c.json). The explicit six-packet check also verified that all three room 04 CompVis outputs matched their original RGB and PNG files exactly. No tolerance or correction data enters decoding. Python’s gzip decoder recovered the exact image dimensions and 1,327,104 RGB bytes from the live Arena download.
- **Speech.** Synthesizing the spoken input again with Flite and encoding and decoding it reproduced all 19 files under `public/sound`. Starting in a directory with only the audio manifest and the nine browser downloads, the Python decoder reconstructed and checked the replays and measurements. We also decoded one EnCodec packet, one Opus file and the FLAC file individually. The lossless result matched the original 570,240 PCM bytes. See [speech reproduction](replay.md#speech-and-audio-packets).
- **Prediction.** Two independent training runs on the included texts produced the same 56,396-byte MTF1 model with SHA-256 `d7498308a47a58eb60a10dfbf9faff406a4ffb527adcd7d72783882d81e88313`. We test the deployed integer model against [separate NumPy inference and interval coding](../tools/mind_reference.py). Rebuilt fixtures matched byte for byte. [Browser exports](../tools/verify_export.py) were checked for embeddings, all attention heads, residual states, integer logits and probabilities, PCA coordinates, byte edits, prefix-only continuation, arithmetic intervals and exact decoding. A separate multilingual text export included composed and decomposed characters. The four decoded byte strings agreed.
- **Limits.** The Python reference regenerated 192 inputs across original and shuffled trials. Every one of the 768 packets decoded to its input. All 24 separate sender-known generator examples regenerated. Saves from the live browser included fresh secure draws and a fixed five-level noise experiment. The [report checks](../tools/verify_reports.py) also reconciled both photographs at all three retained widths and all three Arena modalities.
- **Errors.** All 21 Python tests passed. Cases include altered packets, invalid seed and mode, malformed manifests, incorrect weights, unrecognized formats, conflicting output paths and inconsistent measurements. The two optional environments passed `uv pip check`.

The [command-line reader](../tools/unpack.ts) and the independent Python decoder each read both the transformer packet and a seeded description downloaded through the browser. Their output matched the input downloads exactly.

The reproducibility checks apply to the pinned environments and specimens. A seed alone does not specify a floating-point runtime. The older verification record documents an example where a change of dependencies moved single channels by one unit.

## Browser checks

The local machine ran Debian GNU/Linux 13 on an Intel Xeon Platinum 8370C with a four-core quota and a 16 GiB memory limit. We used Node.js 24.22.3, npm 11.19.1 and Playwright 1.66.1. Model preparation ran on CPU. The [browser suite](../tests/browser) serves the production build on loopback with the [static content security policy](../public/_headers). Its fixtures check for unhandled page errors, console errors, HTTP failures and requests to other origins or using methods other than GET.

| Browser | What we exercised |
| --- | --- |
| Chromium 161.0.8219.4, 1440 × 900 | SwiftShader WebGL, all rooms, uploads and exports, models and codecs, audio playback events, accessibility, context loss, failure recovery, cache repair and update |
| WebKit 27.2, 390 × 844 at DPR 3 and 820 × 1180 at DPR 2 | Phone and tablet touch, guided and direct navigation from the entrance, drawer focus, photo comparisons, audio controls, the transformer, custom Unicode and new secure draws |
| Firefox 162.0.1, 1366 × 768 | Tour, focus and history, disclosure controls, keyboard navigation, edits and inference |
| Chromium with WebGL disabled | Flat painting, touch rotation and selection, vertical scrolling, dividers and layout down to 320 × 568, including landscape and portrait tablet sizes |

- [Rendering tests](../tests/browser/visual.spec.ts) measure the stationary WebGL sculpture’s width against the packet settings and verify displayed pixel values. [Touch checks](../tests/browser/flat.spec.ts) include one-pixel-wide imports, rotating the projected diagrams and pressing Reset immediately after a swipe.
- [The cross-browser check](../tests/browser/parity.spec.ts) compared all four held-out sentences across the four browser configurations. The embeddings, attention numerators, hidden layers, logits and cumulative frequencies all matched the NumPy fixture digests, as did the entropy-coded packets. The same browsers exported 64 fixed grammar and shuffled packets apiece with identical bytes. [A separate Python pass](replay.md#independent-cpu-checks) verified all 24 downloaded JSON files, including the floating-point projection.
- [The accessibility checks](../tests/browser/accessibility.spec.ts) run axe-core rules tagged WCAG 2.0 A/AA, 2.1 A/AA and 2.2 AA. The tests also exercise focus return, keyboard-only interaction, OS motion changes and manual pause. This cannot certify conformance or replace human assistive-technology testing.
- [Fault tests](../tests/browser/robustness.spec.ts) replace the room module, model, manifest, retained image, audio packet, PCM replay and JPEG WebAssembly resources. They also exercise missing workers, Web Audio and WebAssembly. An interrupted module load offers an explicit reload and warns that it clears local inputs.
- [Screenshots](screens) come from `npm run evidence` in Chromium at CSS-pixel scale. We also inspected Linux WebKit phone and tablet captures. The Playwright WebKit screenshot helper tries to add an inline stylesheet, which the policy blocks. WebKit interaction checks run with automatic screenshots off. No CSP exception was added. The local WebKit run used CPU rasterization and Firefox required permission to create child processes outside the default shell sandbox.
- The separate 116.8-second review recording uses a stepped browser clock and holds on reading views. Its 25 fps playback rate says nothing about interactive frame rate. The Arena sequence synchronizes the two replays at the 6 kb/s setting and the original speech file with the keyboard-operated playhead. The video container encodes the previews again in AAC. We checked the six chapter positions, the three speech captions, all 33 guided cues and their times. Compare the decoded PCM inside the museum for measurements.

These are browser engines on Linux. The phone and tablet sizes are emulations. There was no physical iPhone, iPad, discrete GPU, speaker calibration or listening panel. The audio tests inspect PCM sent to Web Audio, position changes, suspension and cleanup. They cannot measure what a particular device or listener hears.

### Rapid downloads in Chromium

The [first CI run](https://github.com/cole-dexter/lost-information/actions/runs/52065726997) timed out on the eleventh download in the Arena speech test, **Save FLAC**. This is consistent with Chromium’s [ten-request limit](https://github.com/chromium/chromium/blob/161.0.8219.4/third_party/blink/renderer/core/frame/local_frame.cc#L295-L296) and [one-second burst check](https://github.com/chromium/chromium/blob/161.0.8219.4/third_party/blink/renderer/core/frame/local_frame.cc#L4017-L4031).

We opened the Arena’s FLAC comparison in two fresh Chromium pages and clicked the same save button twelve times on each. Twelve clicks over 187 ms gave ten files. With a 125 ms mouse press per click, all twelve arrived over 1,677 ms. Every downloaded FLAC matched the museum packet byte for byte. The [browser test helper](../tests/browser/fixtures.ts) now uses that press duration for file controls. Both the speech and Chamber export tests passed three consecutive local runs after the change. The tests still require a real download from each click and check the contents. No browser policy, test timeout or application code changed for this adjustment.

## Offline installation and upgrade

`npm run check:offline -- webkit chromium firefox` installed the copy through Field notes, checked every path, closed the local HTTP server and opened a new tab. Each browser followed the guide, reloaded each of the nine rooms without a server and removed its saved copy. The first five starting packets stayed at 1,066,779 B, 6,110 B, 18,961 B, 51,199 B and 45 B respectively.

The [update test](../tests/browser/upgrade.spec.ts) deliberately mixes assets from two editions. Installation fails without replacing the working copy. A complete update waits until both older tabs close. The [resilience test](../tests/browser/resilience.spec.ts) checks repair, private inputs, exact packet sizes, fresh random draws while disconnected, both `/` and `/index.html`, and removal without deleting other apps’ caches.

Python’s `zipfile` verified CRCs and compared each extracted file with the build. We separately served the portable editions through `python3 -m http.server` on loopback. Chromium upgraded the [previous five-room edition](https://github.com/cole-dexter/lost-information/blob/eb4132530ca0fc487585926641fac25ed318b35a/docs/verification.md) with a second tab open and also installed a clean copy in a different context. After the server stopped, both installations passed all nine offline reloads, including the smallest butterfly condition, speech playback and secure draws.

## Local performance sample

The [raw sample](performance.json) comes from `npm run build` and `npm run profile` in headless Chromium at 1440 × 900 and DPR 1 after model and browser jobs stopped. Each row starts with a fresh browser context and navigates directly to the route. Sizes sum the page’s navigation and resource timing entries. These figures exclude the cost of preparing models, any resources internal to separate workers, and later visitor actions.

| View | Entries | Body B | Transfer B | Ready ms | Draws/s | Paused draws in 1 s |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Entrance | 17 | 1,060,084 | 1,065,184 | 1,238 | 8.7 | 0 |
| Chamber | 23 | 1,697,523 | 1,704,423 | 1,677 | — | — |
| Arena | 28 | 1,545,062 | 1,553,462 | 1,499 | 19.1 | 0 |
| Thought | 21 | 309,123 | 315,423 | 997 | 18.8 | 0 |
| Limits | 22 | 338,713 | 345,313 | 1,864 | 19.9 | 0 |

The [entrance probe](../tools/evidence.mjs) watches for WebGL readiness. First contentful paint was 508 ms. Only the reference PNG was requested from the collection on entry. No Chamber, Arena, speech or transformer data was requested. After motion starts and settles for 1.8 s, it counts one clear per scene render. It recorded 52 draws in 6.011 s with a final buffer of 647 × 521. The renderer was ANGLE with SwiftShader on CPU.

For the [new rooms](../tools/visit.mjs) the timer stops after the specified exhibit element is visible, fonts are ready and three animation frames have passed. The initial Chamber comparison is a still image pair. The other three probes enable motion, wait 500 ms and count full Canvas clears over about 3.5 s. All active scenes are paused again and checked after settling. Submitted draws differ from physical display refresh. The numbers describe a single loopback run. Real networks, hardware acceleration and thermal limits can change them considerably.

The entrance uses a bounded point cloud, with up to 28,500 image points or 13,800 on smaller devices, a curved surface and at most 1,060 dust points. Its adaptive controller adjusts resolution and draw count. The new spatial diagrams project 3D coordinates directly into Canvas 2D. Hidden or offscreen artwork stops animating. Each new room loads on demand. Only the two small text models run on visiting devices.

### How much did the entrance change?

The 8.7 draws/s above prompted a second experiment. The previous report used a different CPU. We rebuilt both the [five-room version](https://github.com/cole-dexter/lost-information/tree/eb4132530ca0fc487585926641fac25ed318b35a) and this feature branch on the **same machine**. Both ZIPs matched their respective records. [Six pairs of runs](performance-comparison.json) followed. We alternated which edition went first and used a fresh headless browser for every run. The initial single sample above is separate.

These are medians, with the lowest and highest values in parentheses. Startup and render measurements use the same definitions as above. Each run records draws per second to one decimal place. Every measured animation stopped when paused.

| View | Entries | Transfer B | Ready ms | Draws/s |
| --- | ---: | ---: | ---: | ---: |
| Five rooms · entrance | 12 | 1,057,698 | 1,061.5 (796–1,696) | 12.2 (11.5–13.3) |
| Nine rooms · entrance | 17 | 1,065,184 | 1,071 (797–2,609) | 12.2 (10.9–12.9) |
| Chamber | 23 | 1,704,423 | 1,217.5 (1,020–1,342) | — |
| Arena | 28 | 1,553,462 | 1,518 (1,159–1,781) | 20 (19.7–20) |
| Thought | 21 | 315,423 | 1,079 (935–1,254) | 19.4 (16.9–20) |
| Limits | 22 | 345,313 | 1,921 (1,491–2,568) | 19.6 (19–19.8) |

The larger exhibition added 5,986 encoded body bytes and five request entries at the entrance. Transfer rose by 7,486 B, about 0.71%. Neither entrance loaded new room data. Median first contentful paint moved from 394 to 440 ms. Readiness varied widely. The similar median draw rates on this machine provide little information about rendering on mobile GPUs or startup on a slow network.

To repeat, use separate directories for the two revisions in the [record](performance-comparison.json). Run `npm ci --offline --ignore-scripts` with a populated cache, then `npm run package` in each. Install Playwright Chromium as described in the [README](../README.md#engineering). Run `npm run profile` in one directory at a time, saving each `docs/performance.json` before the next invocation. Use the five-room version first for pairs 1, 3 and 5 and the nine-room version first for 2, 4 and 6.

## Dependency and privacy review

- All 160 locked packages have SHA-512 integrity values and registry.npmjs.org URLs. `npm audit` returned zero known vulnerabilities. The [CI job](../.github/workflows/verify.yml) runs on same-repository pull requests and pushes to main. It uses pinned action revisions, read-only repository access, no persisted checkout credentials, no installation scripts and no deployment step. See [GitHub’s secure use guidance](https://docs.github.com/en/actions/reference/security/secure-use).
- The [license inventory](reproduction.md#sources-and-licenses) and [bundled notices](../public/credits.txt) identify the sources and codecs. Third-party neural checkpoints stay outside Git and the static package. The optional replay loaders verify the expected files before loading tensors.
- The browser policy restricts scripts, workers, images, fonts and connections. JPEG requires WebAssembly. Inline style attributes position interface elements. The site forbids embedding and disables the camera, microphone, location and payment APIs. Hosting must honor these headers. No production hosting settings were changed.
- The [file reader](../src/integrity.ts) omits credentials, rejects redirects and restricts static data requests to the same origin. Collection records and JPEG binaries have pinned digests. Use HTTPS or loopback for all features, including the Web Crypto checks of decoded pixels. The browser cache is opt-in and contains only allowlisted public files. There is no upload endpoint. Downloaded messages, experiments and traces can contain every input byte.
- A separate `pip-audit` pass checked the public versions of 40 audio and 62 image and text packages, normalizing the local `+cpu` suffix. The audio environment had no reported advisory. The optional image environment pins Pillow 13.0.0, affected by [CVE-2026-137940](https://github.com/python-pillow/Pillow/security/advisories/GHSA-rr9w-vmjp-9cg9) in ImageMath division and modulo on mode-I inputs. This pipeline uses verified photographs and never calls ImageMath. The website contains no Pillow or Python. The listed 13.1.0 fix was unavailable on [PyPI](https://pypi.org/project/pillow/) during review. Recheck when changing the lock or extending the pipeline to untrusted files.

## Boundaries

There are two licensed photographs and one synthetic spoken sentence. Large neural image and speech results are precomputed. The Chamber illustrates a conditional generator, including when it produces wrong details. Conventional photo imports are local to rooms 01 and 02. The transformer, adaptive predictor, smaller network and lossless text experiments run live, including on visitor text. The experiments do not establish general codec rankings, randomness or intelligence. JavaScript and Canvas 2D are required. Offline use needs a service worker and sufficient browser storage. The release destination remains subject to review.

[Scientific methods](science.md) · [New experiments](experiments.md) · [Replay](replay.md) · [README](../README.md)
