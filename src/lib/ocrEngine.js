// ocrEngine.js — read text from a picture, entirely on this device.
// Browser only. Every file the engine needs is served by the app itself (see
// scripts/ocr-assets.mjs); the page's Content-Security-Policy blocks anything
// else, and the worker is created from a blob so it inherits that policy.

let workerPromise = null

function getWorker() {
  if (!workerPromise) {
    workerPromise = (async () => {
      const { createWorker } = await import('tesseract.js')
      const dir = new URL('ocr', document.baseURI).href
      return createWorker('eng', 1, {
        workerPath: `${dir}/worker.min.js`,
        corePath: dir,
        langPath: dir,
        cacheMethod: 'none', // the service worker already keeps these files
      })
    })().catch((err) => {
      workerPromise = null // allow a retry
      throw err
    })
  }
  return workerPromise
}

// Large photos are shrunk before reading, to keep a phone's memory in bounds.
const MAX_SIDE = 2000

async function prepare(blob) {
  const bitmap = await createImageBitmap(blob)
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  const ctx = canvas.getContext('2d')
  ctx.filter = 'grayscale(1)'
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return canvas
}

/** @returns {Promise<{text:string, confidence:number}>} confidence is 0–1. */
export async function recognize(image) {
  const canvas = await prepare(image)
  const worker = await getWorker()
  const { data } = await worker.recognize(canvas)
  return { text: data.text || '', confidence: (data.confidence || 0) / 100 }
}

/** Free the engine's memory once a batch is finished. */
export async function closeOcr() {
  if (!workerPromise) return
  const pending = workerPromise
  workerPromise = null
  await pending.then((w) => w.terminate()).catch(() => {})
}
