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
 * The grouping key for one transaction.
 *
 * A manually-worded transfer ("Money transfer from Chinabank to GCash" vs.
 * "Fund transfer from Chinabank to GCash" for the exact same movement of
 * money) makes free-text description an unreliable match for transfers —
 * unlike an ordinary expense/income row, where the description is usually
 * precise. So a `type: 'transfer'` row is matched by what actually makes two
 * transfers the same movement — its OTHER account, the amount, and the date
 * — instead of by description. `allTransactions` is needed to look up the
 * transfer's sibling leg.
 */
export function duplicateKey(t, allTransactions = []) {
  if (t.type === 'transfer') {
    return `transfer|${t.accountId}|${counterpartAccountId(t, allTransactions)}|${t.date}|${Math.abs(t.amount || 0)}`
  }
  return `${t.accountId}|${t.date}|${t.category}|${normalizeDescription(t.description)}`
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
 * the review UI so the user can see for themselves before deciding. A
 * transfer row is matched differently — see duplicateKey.
 */
export function findDuplicateGroups(transactions) {
  const all = transactions || []
  const groups = new Map()
  for (const t of all) {
    if (t.isSample) continue
    const key = duplicateKey(t, all)
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(t)
  }
  return [...groups.values()].filter((g) => g.length > 1)
}

/** A stable identifier for a duplicate group, for React keys and dismiss-tracking. */
export function groupId(group) {
  return group.map((t) => t.id).sort((a, b) => a - b).join('-')
}
