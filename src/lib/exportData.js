// exportData.js — export transactions and reports to CSV or Excel for the user
// to keep or open in a spreadsheet. Generated entirely on-device.

import Papa from 'papaparse'
import { toPesos } from './money.js'
import { formatDate } from './format.js'

/** Download a Blob with a filename. */
export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function txnRows(txns, accounts) {
  const names = new Map(accounts.map((a) => [a.id, a.name]))
  return txns.map((t) => ({
    Date: t.date,
    Account: names.get(t.accountId) || '',
    Description: t.originalDescription || t.description,
    Category: t.category,
    Type: t.type,
    'Amount (PHP)': toPesos(t.amount).toFixed(2),
    Reference: t.reference || '',
    Notes: t.notes || '',
  }))
}

export function exportTransactionsCSV(txns, accounts, filename = 'pesolens-transactions.csv') {
  const csv = Papa.unparse(txnRows(txns, accounts))
  downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), filename)
}

export async function exportTransactionsExcel(txns, accounts, filename = 'pesolens-transactions.xlsx') {
  const XLSX = await import('xlsx')
  const ws = XLSX.utils.json_to_sheet(txnRows(txns, accounts))
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Transactions')
  XLSX.writeFile(wb, filename)
}

/** Export a generic array of objects as CSV (used by Reports). */
export function exportRowsCSV(rows, filename) {
  const csv = Papa.unparse(rows)
  downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), filename)
}

export async function exportReportExcel(sheets, filename = 'pesolens-report.xlsx') {
  const XLSX = await import('xlsx')
  const wb = XLSX.utils.book_new()
  for (const { name, rows } of sheets) {
    const ws = XLSX.utils.json_to_sheet(rows)
    XLSX.utils.book_append_sheet(wb, ws, name.slice(0, 31))
  }
  XLSX.writeFile(wb, filename)
}

export { formatDate }
