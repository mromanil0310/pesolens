// loanService.js — loans as every page and service should see them: with `installmentsPaid` worked out from the
// payments recorded against each loan (see src/lib/loans.js). A loan row read straight from the table has no such
// figure, so nothing outside this file, the due service and the sample-data cleanup reads one raw.

import { db } from './db.js'
import { deriveLoans } from '../lib/loans.js'

/** Every loan with `installmentsPaid` derived. Reactive when called from inside a live query. */
export async function loadDerivedLoans(database = db) {
  const [loans, txns] = await Promise.all([
    database.loans.toArray(),
    database.transactions.filter((t) => t.loanId != null).toArray(),
  ])
  return deriveLoans(loans, txns)
}
