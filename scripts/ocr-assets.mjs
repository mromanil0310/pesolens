// ocr-assets.mjs — serve every OCR file from the app's own origin.
//
// Tesseract.js loads its worker, WebAssembly core and language data from a
// public CDN unless told otherwise. This Vite plugin copies them out of
// node_modules into /ocr/ (dev server and build), and removes the CDN default
// addresses from the shipped code so there is nothing to fall back to.
// No binaries are committed to the repository.

import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)

export const OCR_FILES = {
  'worker.min.js': 'tesseract.js/dist/worker.min.js',
  'tesseract-core-simd-lstm.wasm.js': 'tesseract.js-core/tesseract-core-simd-lstm.wasm.js',
  'tesseract-core-lstm.wasm.js': 'tesseract.js-core/tesseract-core-lstm.wasm.js',
  'eng.traineddata.gz': '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz',
}

const CDN = /https:\/\/cdn\.jsdelivr\.net/g
const stripCdn = (code) => code.replace(CDN, 'about:no-cdn')

function readAsset(name) {
  const path = require.resolve(OCR_FILES[name])
  if (!name.endsWith('.js')) return readFileSync(path)
  return stripCdn(readFileSync(path, 'utf8'))
}

export function ocrAssets() {
  return {
    name: 'pesolens-ocr-assets',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const name = (req.url || '').split('?')[0].split('/ocr/')[1]
        if (!name || !Object.hasOwn(OCR_FILES, name)) return next()
        res.setHeader('Content-Type', name.endsWith('.js') ? 'text/javascript' : 'application/octet-stream')
        res.end(readAsset(name))
      })
    },
    transform(code, id) {
      if (!id.includes('tesseract.js') || !CDN.test(code)) return null
      CDN.lastIndex = 0
      return { code: stripCdn(code), map: null }
    },
    generateBundle() {
      for (const name of Object.keys(OCR_FILES)) {
        this.emitFile({ type: 'asset', fileName: `ocr/${name}`, source: readAsset(name) })
      }
    },
  }
}
