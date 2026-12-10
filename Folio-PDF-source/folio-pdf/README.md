# Folio PDF

Folio is a browser-first PDF editor. Open a PDF, create a blank page, or open the sample to try native word replacement. Edits stay local until the user exports a copy.

The current editor supports word replacement for horizontal left-to-right text with Latin-1 output, selected image replacement and insertion, marks and notes, visual signatures, document search, page organization, comparison, and English, Hindi and Odia OCR. Scan-only pages can receive a searchable English text layer. See PDF_ENGINE.md for scope and TESTING.md for verification.

Run `node --test engine.test.mjs` for the engine checks. Serve `dist/` using an HTTP server with JavaScript and WebAssembly MIME types.

## Corresponding source and licenses

Folio's source is the unbundled HTML, CSS, and JavaScript in this repository. This version is distributed under the GNU Affero General Public License, version 3. The license text is in `dist/vendor/LICENSE`. It includes MuPDF.js 1.28.6 from the npm registry. For downstream redistribution, obtain the matching MuPDF.js and MuPDF source from [the upstream project](https://github.com/ArtifexSoftware/mupdf.js) and comply with the applicable license obligations. The bundled OCR runtime and language data use Apache 2.0. See `dist/vendor/ocr/LICENSE`.
