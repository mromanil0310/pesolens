// zip.js — a small reader for ZIP archives of receipt photos. Reads the
// central directory and inflates with the platform's DecompressionStream, so
// no library is needed. Limits guard against oversized or hostile archives.

export const ZIP_LIMITS = { entries: 500, entryBytes: 25 * 1024 * 1024, totalBytes: 400 * 1024 * 1024 }

const IMAGE_TYPES = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }
const EOCD = 0x06054b50
const CENTRAL = 0x02014b50

const bad = (message) => new Error(message)

function findEnd(view) {
  for (let i = view.byteLength - 22; i >= 0 && i >= view.byteLength - 22 - 0xffff; i--) {
    if (view.getUint32(i, true) === EOCD) return i
  }
  throw bad('This is not a ZIP file.')
}

/** Inflate raw deflate data, stopping if it grows past `max` bytes. */
async function inflate(bytes, max) {
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader()
  const parts = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > max) {
      await reader.cancel()
      throw bad('too large')
    }
    parts.push(value)
  }
  return new Blob(parts)
}

/**
 * @returns {Promise<{images: File[], skipped: {name:string, reason:string}[]}>}
 */
export async function readImagesFromZip(blob, limits = ZIP_LIMITS) {
  const buffer = await blob.arrayBuffer()
  const view = new DataView(buffer)
  if (buffer.byteLength < 22) throw bad('This is not a ZIP file.')
  const end = findEnd(view)
  const count = view.getUint16(end + 10, true)
  let at = view.getUint32(end + 16, true)
  if (count === 0xffff || at === 0xffffffff) throw bad('This ZIP is too large to read. Split it into smaller ones.')
  if (count > limits.entries) throw bad(`This ZIP has more than ${limits.entries} files. Split it into smaller ones.`)

  const images = []
  const skipped = []
  let total = 0
  const decoder = new TextDecoder()
  for (let i = 0; i < count; i++) {
    if (at + 46 > buffer.byteLength || view.getUint32(at, true) !== CENTRAL) throw bad('This ZIP is damaged.')
    const flags = view.getUint16(at + 8, true)
    const method = view.getUint16(at + 10, true)
    const packed = view.getUint32(at + 20, true)
    const nameLength = view.getUint16(at + 28, true)
    const extraLength = view.getUint16(at + 30, true)
    const commentLength = view.getUint16(at + 32, true)
    const local = view.getUint32(at + 42, true)
    const path = decoder.decode(new Uint8Array(buffer, at + 46, nameLength))
    at += 46 + nameLength + extraLength + commentLength

    const name = path.split('/').pop()
    if (!name || path.startsWith('__MACOSX/') || name.startsWith('.')) continue
    const type = IMAGE_TYPES[name.split('.').pop().toLowerCase()]
    if (!type) { skipped.push({ name, reason: 'not a picture' }); continue }
    if (flags & 1) { skipped.push({ name, reason: 'password-protected' }); continue }
    if (method !== 0 && method !== 8) { skipped.push({ name, reason: 'unsupported compression' }); continue }

    // The data starts after the entry's own local header.
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true)
    const bytes = new Uint8Array(buffer, start, packed)
    const room = Math.min(limits.entryBytes, limits.totalBytes - total)
    try {
      const data = method === 0 ? new Blob([bytes]) : await inflate(bytes, room)
      if (data.size > room) throw bad('too large')
      total += data.size
      images.push(new File([data], name, { type }))
    } catch (err) {
      skipped.push({ name, reason: err.message === 'too large' ? 'too large' : 'damaged' })
    }
  }
  return { images, skipped }
}
