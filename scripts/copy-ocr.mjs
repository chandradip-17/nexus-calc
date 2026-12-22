// Self-hosts the OCR runtime so the camera solver never depends on a third-party CDN.
import { cp, mkdir, readdir } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const nm = path.join(root, 'node_modules')
const out = path.join(root, 'public', 'ocr')
await mkdir(out, { recursive: true })
await cp(path.join(nm, 'tesseract.js/dist/worker.min.js'), path.join(out, 'worker.min.js'))
for (const f of await readdir(path.join(nm, 'tesseract.js-core'))) {
  if (/^tesseract-core.*lstm.*\.wasm\.js$/.test(f)) await cp(path.join(nm, 'tesseract.js-core', f), path.join(out, f))
}
await cp(path.join(nm, '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz'), path.join(out, 'eng.traineddata.gz'))
