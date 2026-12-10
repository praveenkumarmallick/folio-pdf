# Folio PDF

[Open Folio PDF on GitHub Pages](https://praveenkumarmallick.github.io/folio-pdf/)

Folio PDF is a browser-based PDF editor. Open an existing PDF, create a blank document, or try the built-in sample. The browser processes documents and images locally and downloads the edited PDF when you export it.

## Features

- Replace supported native PDF words and inspect text properties.
- Replace or insert images, draw, add notes and shapes, and place visual signatures.
- Search and compare documents, organize pages, and undo or redo edits.
- Recognize English, Hindi, and Odia text in scans. English OCR can add a searchable text layer to scan-only pages.

See [PDF engine](PDF_ENGINE.md) for supported layouts, font substitution, and OCR limits.

## Run locally

From the repository root, serve the site over HTTP:

```sh
python3 -m http.server 8080 --directory dist
```

Open http://localhost:8080. The editor uses native JavaScript modules, Web Workers, and WebAssembly. The runtime and OCR data are included, so the app requires no dependency installation or build.

## Test

```sh
node --test engine.test.mjs
```

## Deploy

GitHub Pages serves the root of the `gh-pages` branch. When updating the live site, publish the latest contents of `dist/` to that branch and retain `.nojekyll`.

Publish the contents of `dist/` on a static host. Keep the worker scripts, `vendor/` directory, and OCR language files in their existing paths. See [deployment](DEPLOYMENT.md) for static hosting details.

## Source and licenses

The unbundled HTML, CSS, and JavaScript under `dist/` are the application source. This version is distributed under GNU AGPL v3. See [the AGPL license](dist/vendor/LICENSE). The bundled MuPDF.js version is 1.28.6. For redistribution, obtain the matching MuPDF.js and MuPDF source from [upstream](https://github.com/ArtifexSoftware/mupdf.js) and comply with the applicable license obligations. The bundled OCR runtime and language data use [Apache 2.0](dist/vendor/ocr/LICENSE).
