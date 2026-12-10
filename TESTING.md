# Testing

Run `node --test engine.test.mjs` to check replacement, extraction, search, undo and redo, images, annotations, searchable OCR text, and page operations. The sample opened in Chromium and the browser flow exercised selection, editing, undo and local OCR. The exported text fixture can also be checked with Poppler's `pdftotext`.

A broader compatibility corpus for rotated and multilingual native text, encrypted files, complex forms, dense architectural drawings and embedded subsets remains outstanding. There is no automated visual regression suite.
