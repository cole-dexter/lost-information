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

Photograph: Orange tabby cat closeup, Miscellaneous contributor, 2018
https://commons.wikimedia.org/wiki/File:Orange_tabby_cat_closeup.jpg
CC0 1.0 · https://creativecommons.org/publicdomain/zero/1.0/
Cropped, resized and reduced to three retained thumbnails.

The image model outputs were generated locally from these photographs.
CompressAI 1.2.8, InterDigital, BSD-3-Clause-Clear project, model zoo
https://github.com/InterDigitalInc/CompressAI
CompVis/ldm-super-resolution-4x-openimages, Apache-2.0 model card
https://huggingface.co/CompVis/ldm-super-resolution-4x-openimages
No third-party image or audio model weights are included.

Original spoken sentence, synthesized locally with Flite 2.2, CMU US SLT,
with a synthetic room response and noise. Only the resulting audio and
codes are included. No speech synthesis software or voice data is bundled.
CMU voice by Alan W Black, Copyright (c) 1999–2007 Carnegie Mellon University
https://github.com/festvox/flite/blob/master/lang/cmu_us_slt/cmu_us_slt.c
Encoded locally using FFmpeg (FLAC and libopus) and EnCodec 48 kHz.
https://ffmpeg.org/ · https://opus-codec.org/
https://huggingface.co/facebook/encodec_48khz (MIT model card)

MLM1 and MTF1 are original predictors trained for the museum on these books.
The MTF1 weights file (mind/transformer.bin) is dedicated to the public
domain under CC0 1.0 · https://creativecommons.org/publicdomain/zero/1.0/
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
