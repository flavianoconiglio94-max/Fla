# Image Integration Testing Rules

- Always use base64-encoded images (JPEG, PNG, WEBP only).
- No SVG/BMP/HEIC. No blank/solid-color images.
- Real visual features required (objects, edges, textures).
- Transcode to PNG/JPEG if other format; re-detect MIME after transformation.
- For animated GIF/APNG extract first frame only.
- Resize large images to reasonable bounds.
