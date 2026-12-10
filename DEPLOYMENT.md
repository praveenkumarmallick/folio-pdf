# Deployment

Publish `dist/` as the root of a static website. The directory contains the application's HTML, styles, JavaScript modules, workers, WebAssembly, and OCR models. No build command or server-side application is required.

Keep the directory layout intact and serve JavaScript with a JavaScript MIME type and WebAssembly with `application/wasm`. Use HTTPS for the public site. To connect a custom domain, add it in your hosting dashboard and use the DNS records provided by the host.

After publishing, open the sample PDF, export a copy, and run OCR on a sample scan to check that the workers and language files load.
