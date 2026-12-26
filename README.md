# The Museum of Lost Information

*When does compression stop preserving reality and start creating it?*

A photograph of a blue morpho hangs in a dark room. Fold its pixels into a sphere, change the byte budget and follow the white spots on the wing as different decoders try to bring them back. In the last room, the same question takes the form of a sentence.

![The entrance, with a blue morpho wing dispersing into a cloud of illuminated pixels](docs/screens/entrance.jpg)

## Visit locally

Use Node.js 24 and npm. The lockfile, photograph, model outputs, fonts, JPEG WebAssembly and a small pretrained language model are included. Running the exhibition requires no Python, model downloads, API key or GPU service.

These commands check out the review branch. Once the project is merged, omit `--branch codex/museum-of-lost-information` to use `main`.

```sh
git clone --branch codex/museum-of-lost-information https://github.com/cole-dexter/lost-information.git
cd lost-information
npm ci --ignore-scripts
npm run dev -- --host 127.0.0.1
```

Open the local address printed by Vite. For the production experience, including opt-in offline use, run these commands instead of the dev server.

```sh
npm run build
npm run preview -- --host 127.0.0.1
```

For a portable copy, `npm run package` rebuilds and verifies `artifacts/museum-static.zip`. Unzip it into an empty directory and serve that directory at the web root.

Opening `index.html` directly from disk will prevent module, worker and asset loading. To use the exhibition without a connection, open **Field notes → Save offline** over HTTPS or localhost. Once the button reads **Remove offline copy**, the same address can reopen offline in that browser. If the browser evicts files, reopen **Field notes** while connected and select **Save offline** to restore missing entries. The complete static build can also be served locally from a disconnected machine.

## One photograph, five experiments

**Begin the tour** follows the rooms in order. **Exhibits** and the numbered footer jump directly to any room. Each fragment can be bookmarked.

| Room | Try this | What runs |
| --- | --- | --- |
| [01 · Lossless](docs/screens/packed.jpg) `#lossless` | Select **Packed**, then **Decoded**. Look for a single nonblack pixel in **Difference**. | Live gzip over dimensions and RGB8. Every decoded channel is checked. |
| [02 · Lossy](docs/screens/jpeg.jpg) `#lossy` | Magnify the wing at 4×. Lower the JPEG target to 1,000 B. Read the achieved byte count. | Live MozJPEG in a worker. The target selects the closest packet tested. |
| [03 · Learned](docs/screens/tablet.jpg) `#learned` | At level 4 choose **Compare with → JPEG**. Compare the two actual sizes and the texture of the leaf. | Three precomputed CompressAI entropy streams and their decoded images. The comparison JPEG is encoded locally. |
| [04 · Generative](docs/screens/diffusion.jpg) `#generative` | Compare seed 17 with 83. Keep the same crop and switch to the retained thumbnail. | Three precomputed CompVis diffusion draws conditioned on one PNG. This is conditional super-resolution. |
| [05 · Language](docs/screens/language.jpg) `#language` | In the passage, compare bytes 16 and 34. Switch to equally long noise, then enter a message. | Live neural prediction, integer arithmetic coding, gzip and two byte-for-byte recovery checks. |

**Measurements** opens the full accounting and lets you save the exact packet and JSON. The curated rooms also offer the reference PNG, and rooms 03 and 04 include the full output PNG. Turning the sculpture back to **Source** reads the saved reference pixels.

The guide to [what the numbers mean](docs/science.md) includes primary papers and limitations. The [reproduction guide](docs/reproduction.md) covers the model inputs, versions, asset licenses, training, replay and packet formats. The [measurement table](docs/measurements.json) is machine-readable.

## Controls and privacy

- Drag horizontally to rotate. With focus on the sculpture, use the arrow keys and **Home**. Use the top bar to pause motion. System reduced motion is respected, including changes made while visiting.
- Drag the comparison divider, tap a position or use its arrow keys. **Home** and **End** reveal a whole image. At 4× or 8×, move the small locator with a pointer or the arrow keys. **Enter** on the locator recenters the view. **Read RGB** shows the actual values in both images. Keep the button focused and use the arrow keys to step one pixel at a time.
- **Tab** reaches the skip link, navigation, image controls and byte reader. **Escape** dismisses dialogs. Fullscreen appears where the browser and layout support it. A [2D fallback](docs/screens/fallback.jpg) keeps all experiments usable without WebGL. See the [phone entrance](docs/screens/phone.jpg) and [phone detail view](docs/screens/detail.jpg).
- **Try a photo** accepts JPEG or PNG up to 12 MiB, 20 megapixels and 8,192 pixels per side. The browser applies orientation, composites onto white and fits the reference inside 768 × 768 without enlarging it. Only rooms 01 and 02 use this local reference. Restore the butterfly or reload to discard it. Browser resampling and color handling can vary.
- User images and messages stay in memory. The app has no upload endpoint, analytics or third-party runtime requests. Offline storage holds only listed public files. Downloaded packets can contain the original data. The text JSON includes every byte of the message. External references open only when followed.

## Engineering and verification

The application uses TypeScript, Preact, Vite and Three.js. The entry point in [src/main.tsx](src/main.tsx) handles hash navigation, focus and shared state. [src/scene](src/scene) renders the seeded sculpture with a continuous curved mesh, batched point clouds and a Canvas fallback. [src/codec](src/codec) holds raster operations, the codec worker and the integer text model. [src/collection.ts](src/collection.ts) validates the manifests, file sizes, available SHA-256 digests and measured output errors. [src/ui](src/ui) connects the scenes to the inspection tools and records. [tools](tools) contains the reproducible pipelines.

```sh
# On a Linux development machine or CI runner with install privileges
node_modules/.bin/playwright install --with-deps chromium firefox webkit
npm run verify
npm run measure
npm run evidence
npm run profile
npm run check:cloudflare
```

`npm run verify` runs `npm run lint`, `npm test`, `npm run build` (including `npm run typecheck`) and `npm run test:browser`. Browser tests use an isolated production preview on loopback port 4321. `measure` recomputes the published numbers. `evidence` and `profile` use port 4322 and write screenshots and a local performance sample to `docs/`. See [verification and known limits](docs/verification.md) for the environment, coverage and dependency review.

## Cloudflare Workers static assets

The static build is the complete contents of `dist/`, including `_headers` and the generated `worker.js` browser service worker. [cloudflare.config.ts](cloudflare.config.ts) configures an assets-only project. The application assumes a dedicated origin and root scope. There is no server-side application code or secret to configure.

1. Run `npm ci --ignore-scripts`, `npm run build` and `npm run check:cloudflare`. The last command is a dry run.
2. For a separately approved release, review the project name and Cloudflare account, authenticate with the pinned `cf` CLI, and run `node_modules/.bin/cf deploy ./dist` from the repository root.
3. Check the response headers, WebAssembly loading and an offline reload on the intended HTTPS origin. Hash routes need no server rewrites.

The verification job targets pull requests from this repository and pushes to `main`. It has read-only repository access and no deployment step. See the [Cloudflare project guide](https://developers.cloudflare.com/cf/projects/) and [bundled software notices](public/credits.txt).
