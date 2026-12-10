# Architecture

The static website uses native HTML and JavaScript. The UI sends document commands to a dedicated module worker, which initializes MuPDF WebAssembly and signals readiness. OCR uses a separate on-demand worker with hosted language models. The PDF worker renders the visible page and thumbnails on demand, independently of DOM hit targets mapped to PDF page coordinates. The browser downloads export bytes as a PDF Blob.

An edit takes a serialized snapshot before the document changes. Failures restore the snapshot. Successful edits rebuild the PDF object cache and preserve up to 24 undo steps. History is held in memory for the current session.
