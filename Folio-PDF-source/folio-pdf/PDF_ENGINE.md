# PDF engine

MuPDF structured text supplies glyph boxes, baselines, font names, sizes and color. Word edits remove overlapping glyphs and append replacement text operators. The engine uses standard PDF fonts for output and exposes substitutions in the inspector. Unchanged areas retain native PDF content. Word-level edits reject unsupported orientations and overflow. Nearby or overlapping glyph boxes, clipping, transparency, complex scripts and embedded subsets may require the source editor for accurate results. Replacement content is appended and can affect reading order or the z-order where objects overlap.

Image replacement supports unrotated image occurrences with non-overlapping bounds. The replacement retains the bounds and may change clipping or stacking in complex source PDFs. Ink and shapes are PDF annotations. Signatures are visual marks. OCR recognizes English, Hindi and Odia. Searchable layer export currently supports English on scan-only pages.

The first release does not include paragraph reflow, exact embedded font reuse, scan reconstruction, form creation, permanent redaction, certificate signing, encrypted export, or full session recovery. The tools do not claim production validation across all PDF variants.
