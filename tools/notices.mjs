import { readFile, writeFile } from 'node:fs/promises'

const packages = [
  ['three', 'LICENSE'],
  ['preact', 'LICENSE'],
  ['valibot', 'LICENSE.md'],
  ['fflate', 'LICENSE'],
  ['@jsquash/jpeg', 'LICENSE'],
  ['@jsquash/jpeg', 'codec/LICENSE.codec.md'],
  ['@fontsource-variable/newsreader', 'LICENSE'],
  ['@fontsource-variable/dm-sans', 'LICENSE'],
  ['@fontsource/ibm-plex-mono', 'LICENSE'],
]
let notices = `THE MUSEUM OF LOST INFORMATION
Collection and software credits

Photograph: Common Morpho (Morpho helenor), Nosferattus, 2021
https://commons.wikimedia.org/wiki/File:Common_Morpho_(Morpho_helenor).jpg
CC0 1.0 · https://creativecommons.org/publicdomain/zero/1.0/
Resized for the reference, artistically masked and lit for the installation.

The model outputs were generated locally from that photograph.
CompressAI 1.2.8, InterDigital, BSD-3-Clause-Clear project, model zoo
https://github.com/InterDigitalInc/CompressAI
CompVis/ldm-super-resolution-4x-openimages, Apache-2.0 model card
https://huggingface.co/CompVis/ldm-super-resolution-4x-openimages
No third-party image model weights are included.

MLM1 is an original predictor trained for the museum on two public-domain books.
Lewis Carroll, Alice’s Adventures in Wonderland (1865)
H. G. Wells, The Time Machine (1895)
https://www.gutenberg.org/ebooks/11
https://www.gutenberg.org/ebooks/35

This software is based in part on the work of the Independent JPEG Group.
jSquash includes code Copyright 2020 Google Inc. and modifications by Jamie Sinclair.
The original, unmodified MozJPEG WASM binaries are included via jSquash.
`
for (const [name, file] of packages) {
  const root = new URL(`../node_modules/${name}/`, import.meta.url)
  const meta = JSON.parse(await readFile(new URL('package.json', root), 'utf8'))
  const text = await readFile(new URL(file, root), 'utf8')
  notices += `\n\n==== ${name} ${meta.version} · ${file} ====\n\n${text.trimEnd()}\n`
}
await writeFile(new URL('../public/credits.txt', import.meta.url), notices.replace(/[ \t]+$/gm, ''))
