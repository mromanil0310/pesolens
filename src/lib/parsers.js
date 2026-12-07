// parsers.js — turn an uploaded statement file into an array of raw row objects.
// CSV via Papa Parse, Excel via SheetJS, PDF via PDF.js. All parsing happens
// in the browser; files are never uploaded anywhere.

import Papa from 'papaparse'

/** Detect a file's kind from its name. */
export function fileKind(file) {
  const name = (file.name || '').toLowerCase()
  if (name.endsWith('.csv') || name.endsWith('.txt')) return 'csv'
  if (name.endsWith('.xlsx') || name.endsWith('.xls') || name.endsWith('.xlsm')) return 'excel'
  if (name.endsWith('.pdf')) return 'pdf'
  return 'unknown'
}

/** Parse a CSV file into {headers, rows}. rows are arrays of cell strings. */
export function parseCSV(file) {
  return new Promise((resolve, reject) => {
    Papa.parse(file, {
      skipEmptyLines: 'greedy',
      complete: (res) => {
        const data = res.data.filter((r) => r.some((c) => String(c).trim() !== ''))
        resolve(gridToTable(data))
      },
      error: reject,
    })
  })
}

/** Parse an Excel file (first sheet) into {headers, rows}. */
export async function parseExcel(file) {
  const XLSX = await import('xlsx')
  const buf = await file.arrayBuffer()
  const wb = XLSX.read(buf, { type: 'array', cellDates: false, raw: false })
  const sheetName = wb.SheetNames[0]
  const sheet = wb.Sheets[sheetName]
  const grid = XLSX.utils.sheet_to_json(sheet, { header: 1, blankrows: false, defval: '' })
  const data = grid.filter((r) => r.some((c) => String(c).trim() !== ''))
  return gridToTable(data)
}

/**
 * Parse a text-based PDF statement. Returns {headers, rows} best-effort, plus a
 * `rawText` field. PDF layouts vary wildly, so we return rows split by line and
 * let the mapping/preview step help the user. Scanned (image) PDFs yield no
 * text — the caller explains the user must provide a text PDF or CSV/Excel.
 */
export async function parsePDF(file, password) {
  const pdfjs = await import('pdfjs-dist')
  // Use the worker shipped with the package (bundled by Vite).
  pdfjs.GlobalWorkerOptions.workerSrc = (
    await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
  ).default

  const buf = await file.arrayBuffer()
  let doc
  try {
    doc = await pdfjs.getDocument({ data: buf, password }).promise
  } catch (err) {
    if (err && err.name === 'PasswordException') {
      const e = new Error('This PDF is password-protected.')
      e.code = 'password'
      throw e
    }
    throw err
  }

  const lines = []
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p)
    const content = await page.getTextContent()
    // Group text items by their vertical position to reconstruct lines.
    const byLine = new Map()
    for (const item of content.items) {
      if (!item.str) continue
      const y = Math.round(item.transform[5])
      if (!byLine.has(y)) byLine.set(y, [])
      byLine.get(y).push({ x: item.transform[4], str: item.str })
    }
    const ys = [...byLine.keys()].sort((a, b) => b - a) // top to bottom
    for (const y of ys) {
      const parts = byLine.get(y).sort((a, b) => a.x - b.x)
      const text = parts.map((p) => p.str).join(' ').replace(/\s+/g, ' ').trim()
      if (text) lines.push(text)
    }
  }

  const rawText = lines.join('\n')
  // Try to extract rows that start with a date. This is heuristic.
  const rows = []
  for (const line of lines) {
    if (/\d{1,4}[/\-.]\d{1,2}[/\-.]\d{1,4}/.test(line) || /\b\d{1,2}\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i.test(line)) {
      rows.push([line])
    }
  }
  return {
    headers: ['Statement line'],
    rows: rows.length ? rows : lines.map((l) => [l]),
    rawText,
    isPDF: true,
  }
}

/** Convert a 2-D grid (first row = headers) into {headers, rows}. */
function gridToTable(grid) {
  if (!grid.length) return { headers: [], rows: [] }
  const headers = grid[0].map((h) => String(h).trim())
  const rows = grid.slice(1).map((r) => r.map((c) => (c == null ? '' : String(c))))
  return { headers, rows }
}

/** Parse any supported file, choosing the right parser. */
export async function parseFile(file, { password } = {}) {
  const kind = fileKind(file)
  if (kind === 'csv') return { ...(await parseCSV(file)), kind }
  if (kind === 'excel') return { ...(await parseExcel(file)), kind }
  if (kind === 'pdf') return { ...(await parsePDF(file, password)), kind }
  throw new Error('Unsupported file type. Please use CSV, Excel (.xlsx/.xls), or a text-based PDF.')
}
