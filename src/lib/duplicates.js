// duplicates.js — detect transactions that look like duplicates. Pure and
// framework-free, like transfers.js's findTransferCandidates — it only
// SUGGESTS candidate groups. Nothing is deleted here. Deletion happens in
// the UI only after the user reviews a group and picks which row(s) to
// remove, per the project's rule against silently dropping or merging data
// (CLAUDE.md "Don't silently drop data"; the same "suggest, never
// auto-confirm" shape as transfer matching).

function normalizeDescription(description) {
  return String(description || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

/** The OTHER account in a transfer pair, or null if `t` isn't a linked transfer leg. */
function counterpartAccountId(t, allTransactions) {
  if (!t.transferGroupId) return null
  const sibling = allTransactions.find((o) => o.transferGroupId === t.transferGroupId && o.id !== t.id)
  return sibling ? sibling.accountId : null
}

/**
 * The structural grouping key for one transaction: what makes two
 * transactions *candidates* for being the same duplicate. For an ordinary
 * expense/income row this already includes description. For a transfer it
 * deliberately does NOT: a manually-worded transfer ("Money transfer from
 * Chinabank to GCash" vs. "Fund transfer from Chinabank to GCash" for the
 * exact same movement) can be reworded between entries, so a `type:
 * 'transfer'` row is first bucketed by its OTHER account, the amount, and
 * the date — the description is checked separately (see
 * transferDescriptionsMatch) before two transfers in the same bucket are
 * actually considered duplicates of each other. `allTransactions` is needed
 * to look up a transfer's sibling leg.
 */
export function duplicateKey(t, allTransactions = []) {
  if (t.type === 'transfer') {
    return `transfer|${t.accountId}|${counterpartAccountId(t, allTransactions)}|${t.date}|${Math.abs(t.amount || 0)}`
  }
  return `${t.accountId}|${t.date}|${t.category}|${normalizeDescription(t.description)}`
}

// Words that carry no identifying information in a transfer's description —
// stripping them leaves just what actually distinguishes one transfer from
// another (typically the account/bank names involved).
const TRANSFER_FILLER_WORDS = new Set([
  'account', 'fund', 'funds', 'money', 'transfer', 'transferred', 'payment',
  'pay', 'paid', 'send', 'sent', 'from', 'to', 'the', 'a', 'an', 'and', 'via',
  'thru', 'through', 'deposit', 'withdrawal', 'internal',
])

function significantWords(description) {
  return normalizeDescription(description)
    .split(/[^a-z0-9]+/)
    .filter((w) => w && !TRANSFER_FILLER_WORDS.has(w))
}

/**
 * Whether two transfer descriptions look like the same real movement rather
 * than two unrelated transfers that happen to share an account/amount/date.
 * "Money transfer from Chinabank to GCash" and "Fund transfer from
 * Chinabank to GCash" both reduce to the same significant words (chinabank,
 * gcash) and match. A generic, un-customized description like "Account
 * transfer" reduces to nothing — it carries no information that it's
 * THIS specific transfer — so it only matches another equally generic one,
 * never a specifically-worded one it happens to share a date/amount with.
 */
function transferDescriptionsMatch(a, b) {
  const wordsA = significantWords(a)
  const wordsB = significantWords(b)
  if (wordsA.length === 0 && wordsB.length === 0) return normalizeDescription(a) === normalizeDescription(b)
  if (wordsA.length === 0 || wordsB.length === 0) return false
  const setA = new Set(wordsA)
  return wordsB.some((w) => setA.has(w))
}

/**
 * Group transactions that look like duplicates of each other. Returns only
 * groups with 2+ members — those are the candidate duplicates. Sample/demo
 * data is excluded: it isn't real data to clean up (use "Remove sample
 * data" for that), and mixing the two would make this list confusing.
 *
 * For an ordinary expense/income row, "duplicate" means the same account,
 * date, category and (normalized) description — deliberately NOT the
 * amount: two rows can be entered with a typo'd amount and still be the
 * same real-world duplicate, and the amount of every candidate is shown in
 * the review UI so the user can see for themselves before deciding.
 *
 * A transfer row is first bucketed structurally (see duplicateKey), then
 * split further within that bucket by transferDescriptionsMatch, so two
 * differently-worded entries of the SAME transfer still group together,
 * but a distinct transfer that merely shares the same accounts/amount/date
 * does not get swept in just because its description was left generic.
 */
export function findDuplicateGroups(transactions) {
  const all = transactions || []
  const buckets = new Map()
  for (const t of all) {
    if (t.isSample) continue
    if (t.receivableId != null) continue // two ₱500 collections on one day are two real payments, not a duplicate
    const key = duplicateKey(t, all)
    if (!buckets.has(key)) buckets.set(key, [])
    buckets.get(key).push(t)
  }

  const groups = []
  for (const bucket of buckets.values()) {
    if (bucket.length < 2) continue
    if (bucket[0].type !== 'transfer') {
      groups.push(bucket)
      continue
    }
    const clusters = []
    for (const t of bucket) {
      const cluster = clusters.find((c) => transferDescriptionsMatch(c[0].description, t.description))
      if (cluster) cluster.push(t)
      else clusters.push([t])
    }
    for (const cluster of clusters) {
      if (cluster.length > 1) groups.push(cluster)
    }
  }
  return groups
}

/** A stable identifier for a duplicate group, for React keys and dismiss-tracking. */
export function groupId(group) {
  return group.map((t) => t.id).sort((a, b) => a - b).join('-')
}

/** The db.meta key under which "not duplicates — keep all" choices persist. */
export const DUPLICATE_TRANSACTIONS_DISMISSED_KEY = 'dismissedDuplicateTransactionGroups'
