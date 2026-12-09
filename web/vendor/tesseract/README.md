# Vendored: Tesseract.js

Reads the odometer from a photo on the phone, for the fuel log (`web/fuelpix.js`).
Copied as built from npm, unchanged:

- `tesseract.js` 7.0.0 — `tesseract.esm.min.js`, `worker.min.js` (Apache-2.0)
- `tesseract.js-core` 7.0.0 — the three `tesseract-core-*-lstm.wasm.js` builds; the
  worker picks one to suit the browser (Apache-2.0)
- `@tesseract.js-data/eng` `4.0.0_best_int` — `eng.traineddata.gz`

None of it is in the service worker's `SHELL` list. `fuelpix.js` loads it a few
seconds after Start, and the worker caches it then for use with no signal.
