// duplicates.js — detect transactions that look like duplicates: same
// account, date, category and description. Pure and framework-free, like
// transfers.js's findTransferCandidates — it only SUGGESTS candidate groups.
// Nothing is deleted here. Deletion happens in the UI only after the user
// reviews a group and picks which row(s) to remove, per the project's rule
// against silently dropping or merging data (CLAUDE.md "Don't silently drop
// data"; the same "suggest, never auto-confirm" shape as transfer matching).

function normalizeDescription(description) {
  return String(description || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

/** The grouping key: account + date + category + normalized description. */
export function duplicateKey(t) {
  return `${t.accountId}|${t.date}|${t.category}|${normalizeDescription(t.description)}`
}

/**
 * Group transactions that share the same account, date, category, and
 * (normalized) description. Returns only groups with 2+ members — those are
 * the candidate duplicates. Sample/demo data is excluded: it isn't real data
 * to clean up (use "Remove sample data" for that), and mixing the two would
 * make this list confusing. A confirmed transfer leg is included like any
 * other transaction — two transactions that are genuinely identical-looking
 * transfers are still worth surfacing for the user to look at, not silently
 * assumed to be fine.
 *
 * Deliberately does NOT compare `amount`: two rows can be entered with a
 * typo'd amount and still be the same real-world duplicate, and the amount
 * of every candidate is shown in the review UI so the user can see for
 * themselves before deciding.
 */
export function findDuplicateGroups(transactions) {
  const groups = new Map()
  for (const t of transactions || []) {
    if (t.isSample) continue
    const key = duplicateKey(t)
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(t)
  }
  return [...groups.values()].filter((g) => g.length > 1)
}
