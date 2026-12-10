# Security

PDFs and supplied images are read locally in the browser. Editing and OCR run in workers. The editor has no account system, document upload endpoint or document persistence. PDF scripts, embedded attachments and PDF links are not launched by the app. Only the theme preference is stored locally. A password-gated PDF requires a password with edit permission. Review your export before sharing it, especially when modifying a protected or signed document.

The engine has not undergone an independent security audit. The text removal operation is intended for editing and does not provide the metadata, hidden data and object sanitization required for secure redaction.
