// receipts.test.js — the Receipt Inbox queue, review drafts and ZIP reader.
// The OCR engine itself is replaced by a stand-in; it is checked in a browser.
import 'fake-indexeddb/auto'
import { deflateRawSync } from 'node:zlib'
import { describe, it, expect, afterEach } from '../testkit/expect.js'
import { db, deleteAllData, setMeta } from '../db/db.js'
import { addImages, processQueue, retryReceipt, saveReceipt, attachReceipt, queueCounts, KEEP_IMAGES_KEY, isReading, subscribeReading } from '../db/receipts.js'
import { draftFromText, possibleDuplicates, extractTime } from '../lib/receiptReview.js'
import { readImagesFromZip, ZIP_LIMITS } from '../lib/zip.js'

const picture = (content, name = `${content}.png`) => new File([content], name, { type: 'image/png' })
const GCASH = 'GCash\nSent via GCash\nTo: JUAN D\nAmount 500.00\nRef No. 9012 345 678901\nDec 11, 2026 3:45 PM'
const read = async () => ({ text: GCASH, confidence: 0.92 })
const form = { amount: '500', date: '2026-12-11', accountId: 1, merchant: 'JUAN D', category: 'Other Expenses' }

afterEach(async () => {
  await deleteAllData()
})

describe('receipt drafts', () => {
  it('reads a wallet screenshot and leaves nothing invented', () => {
    const draft = draftFromText(GCASH, 0.92)
    expect(draft.amount).toBe(50000)
    expect(draft.date).toBe('2026-12-11')
    expect(draft.time).toBe('15:45')
    expect(draft.accountHint).toBe('GCash')
    expect(draft.uncertain).toEqual([])
  })

  it('takes the total, not the subtotal, VAT, cash or change', () => {
    const draft = draftFromText('Aling Nena Store\nSUBTOTAL 151.79\nVAT 12% 18.21\nTOTAL 170.00\nCASH 200.00\nCHANGE 30.00', 0.9)
    expect(draft.amount).toBe(17000)
    expect(draft.date).toBe(null)
    expect(draft.uncertain).toEqual(['date'])
  })

  it('flags everything when recognition was poor', () => {
    expect(draftFromText(GCASH, 0.3).uncertain).toEqual(['amount', 'date', 'merchant'])
  })

  it('flags a date that could be read two ways', () => {
    expect(draftFromText('Store\nTOTAL 10.00\n12/10/2026', 0.95).uncertain).toEqual(['date'])
    expect(draftFromText('Store\nTOTAL 10.00\n25/10/2026', 0.95).uncertain).toEqual([])
  })

  it('reads 12-hour times', () => {
    expect(extractTime('12:05 AM')).toBe('00:05')
    expect(extractTime('no time here')).toBe(null)
  })

  it('warns about the same reference, or the same amount a day apart', () => {
    const txns = [
      { amount: -50000, date: '2026-12-10', reference: '' },
      { amount: -999, date: '2026-10-01', reference: 'AB 12' },
      { amount: -50000, date: '2026-11-01', reference: '' },
    ]
    expect(possibleDuplicates({ amount: 50000, date: '2026-12-11', reference: 'ab12' }, txns).length).toBe(2)
  })
})

describe('receipt queue', () => {
  it('reads each picture, keeps going after a failure, and can retry it', async () => {
    await addImages([picture('one'), picture('two')])
    let calls = 0
    await processQueue(async () => {
      if (++calls === 1) throw new Error('unreadable')
      return read()
    })
    let rows = await db.receipts.orderBy('id').toArray()
    expect(rows.map((r) => r.status)).toEqual(['failed', 'review'])
    expect(queueCounts(rows).failed).toBe(1)
    expect(await db.transactions.count()).toBe(0) // reading never saves

    await retryReceipt(rows[0].id)
    await processQueue(read)
    rows = await db.receipts.orderBy('id').toArray()
    expect(rows.map((r) => r.status)).toEqual(['review', 'review'])
  })

  it('marks a repeated picture without dropping it', async () => {
    const result = await addImages([picture('same'), picture('same', 'copy.png')])
    expect(result).toEqual({ added: 2, repeats: 1 })
  })

  it('saves once, links the entry, and discards the picture by default', async () => {
    await addImages([picture('r')])
    await processQueue(read)
    const [row] = await db.receipts.toArray()
    const saved = await saveReceipt(row.id, form)
    const txn = await db.transactions.where('uid').equals(saved.txnUid).first()
    expect(txn.amount).toBe(-50000)
    expect((await db.receipts.get(row.id)).image).toBe(null)
    expect(Boolean((await saveReceipt(row.id, form)).error)).toBe(true)
    expect(await db.transactions.count()).toBe(1)
  })

  it('attaches to an entry that already exists instead of making a second one', async () => {
    const uid = 'existing-entry'
    await db.transactions.add({ uid, accountId: 1, date: '2026-12-11', amount: -50000, type: 'expense', description: 'From statement' })
    await setMeta(KEEP_IMAGES_KEY, true)
    await addImages([picture('match')])
    await processQueue(read)
    const [row] = await db.receipts.toArray()
    await attachReceipt(row.id, uid)
    const after = await db.receipts.get(row.id)
    expect([after.status, after.txnUid]).toEqual(['saved', uid])
    expect(after.image.size).toBe(5)
    expect(await db.transactions.count()).toBe(1)
    expect(Boolean((await attachReceipt(row.id, 'nope')).error)).toBe(true)
  })

  it('keeps the picture when the user has asked to', async () => {
    await setMeta(KEEP_IMAGES_KEY, true)
    await addImages([picture('keep')])
    await processQueue(read)
    const [row] = await db.receipts.toArray()
    await saveReceipt(row.id, form)
    expect((await db.receipts.get(row.id)).image.size).toBe(4)
  })
})

/** A minimal ZIP writer, enough to exercise the reader. */
function zip(entries) {
  const parts = []
  const central = []
  let offset = 0
  for (const [name, content, method = 8] of entries) {
    const raw = Buffer.from(content)
    const data = method === 8 ? deflateRawSync(raw) : raw
    const nameBytes = Buffer.from(name)
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(method, 8)
    local.writeUInt32LE(data.length, 18)
    local.writeUInt16LE(nameBytes.length, 26)
    const head = Buffer.alloc(46)
    head.writeUInt32LE(0x02014b50, 0)
    head.writeUInt16LE(method, 10)
    head.writeUInt32LE(data.length, 20)
    head.writeUInt32LE(raw.length, 24)
    head.writeUInt16LE(nameBytes.length, 28)
    head.writeUInt32LE(offset, 42)
    parts.push(local, nameBytes, data)
    central.push(head, nameBytes)
    offset += 30 + nameBytes.length + data.length
  }
  const directory = Buffer.concat(central)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(entries.length, 10)
  end.writeUInt32LE(directory.length, 12)
  end.writeUInt32LE(offset, 16)
  return new Blob([Buffer.concat([...parts, directory, end])])
}

describe('ZIP of receipt photos', () => {
  it('returns the pictures and says what it skipped', async () => {
    const { images, skipped } = await readImagesFromZip(zip([
      ['a.jpg', 'x'.repeat(500)], ['folder/b.png', 'bbb', 0], ['notes.txt', 'n'], ['__MACOSX/a.jpg', 'junk'],
    ]))
    expect(images.map((f) => [f.name, f.size, f.type])).toEqual([['a.jpg', 500, 'image/jpeg'], ['b.png', 3, 'image/png']])
    expect(skipped).toEqual([{ name: 'notes.txt', reason: 'not a picture' }])
  })

  it('stops an entry that inflates past the limit', async () => {
    const { images, skipped } = await readImagesFromZip(zip([['big.jpg', 'y'.repeat(5000)]]), { ...ZIP_LIMITS, entryBytes: 1000 })
    expect(images.length).toBe(0)
    expect(skipped[0].reason).toBe('too large')
  })

  it('rejects a file that is not a ZIP', async () => {
    let message = ''
    await readImagesFromZip(new Blob(['not a zip at all, just text'])).catch((e) => { message = e.message })
    expect(message).toBe('This is not a ZIP file.')
  })
})

describe('reading state — visible from any page while pictures are being read', () => {
  it('is on while the queue runs, off afterwards, and tells listeners both times', async () => {
    await addImages([picture('a'), picture('b')])
    const seen = []
    const stop = subscribeReading(() => seen.push(isReading()))
    let duringRead = null
    await processQueue(async () => { duringRead = isReading(); return read() })
    stop()
    expect(duringRead).toBe(true)
    expect(isReading()).toBe(false)
    expect(seen).toEqual([true, false])
  })

  it('goes back off even when reading fails', async () => {
    await addImages([picture('x')])
    await processQueue(async () => { throw new Error('nope') })
    expect(isReading()).toBe(false)
  })

  it('stops notifying after unsubscribe', async () => {
    await addImages([picture('y')])
    let calls = 0
    subscribeReading(() => { calls++ })()
    await processQueue(read)
    expect(calls).toBe(0)
  })
})
