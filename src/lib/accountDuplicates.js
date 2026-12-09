// accountDuplicates.js — detect accounts that look like the same real-world
// account entered more than once (e.g. added twice by mistake, or once as
// "China Bank" and again as "China Bank Savings"). Pure and framework-free,
// like duplicates.js and transfers.js — it only SUGGESTS candidate groups.
// Nothing is merged or deleted here (CLAUDE.md "Don't silently drop data";
// the same "suggest, never auto-confirm" shape as transfer matching and
// transaction duplicate review).

function normalizeName(name) {
  return String(name || '').toLowerCase().replace(/\s+/g, ' ').trim()
}

// Words that describe the KIND of account, not which one it is — stripping
// them lets "China Bank" and "China Bank Savings" both reduce to the same
// core name instead of being compared as unrelated strings.
const ACCOUNT_NAME_FILLER_WORDS = new Set([
  'savings', 'saving', 'checking', 'current', 'account', 'bank', 'card',
  'wallet', 'credit', 'debit', 'main', 'primary', 'personal',
])

function coreNameWords(name) {
  return normalizeName(name)
    .split(/[^a-z0-9]+/)
    .filter((w) => w && !ACCOUNT_NAME_FILLER_WORDS.has(w))
}

/**
 * Whether two account names look like the same real-world account: either
 * identical once case/whitespace is normalized, or one name's meaningful
 * words are all contained in the other's once generic account-kind words
 * (Savings, Checking, Bank, …) are stripped from both. A name that reduces
 * to nothing distinctive (e.g. just "Savings" on its own) never matches —
 * there'd be nothing left to confirm it's the same account rather than a
 * coincidence.
 */
function accountNamesMatch(a, b) {
  const na = normalizeName(a)
  const nb = normalizeName(b)
  if (na === nb) return true
  const coreA = coreNameWords(a)
  const coreB = coreNameWords(b)
  if (coreA.length === 0 || coreB.length === 0) return false
  const setA = new Set(coreA)
  const setB = new Set(coreB)
  return coreA.every((w) => setB.has(w)) || coreB.every((w) => setA.has(w))
}

// Mirrors db.js's isLiability — kept local so this stays pure/framework-free
// like its sibling detectors (duplicates.js, transfers.js), with no
// dependency on the Dexie-backed db module.
function isLiabilityType(type) {
  return type === 'credit' || type === 'loan'
}

/**
 * Group accounts that look like the same real-world account. Only suggests
 * — nothing is merged or deleted here. An archived account, and a pairing
 * across asset vs. liability (e.g. a wallet and a credit card), are never
 * grouped: the first is no longer active, and the second would corrupt the
 * balance sign convention if merged.
 */
export function findAccountMergeCandidates(accounts) {
  const all = (accounts || []).filter((a) => !a.archived)
  const used = new Set()
  const groups = []
  for (let i = 0; i < all.length; i++) {
    if (used.has(all[i].id)) continue
    const group = [all[i]]
    for (let j = i + 1; j < all.length; j++) {
      if (used.has(all[j].id)) continue
      if (isLiabilityType(all[i].type) !== isLiabilityType(all[j].type)) continue
      if (accountNamesMatch(all[i].name, all[j].name)) group.push(all[j])
    }
    if (group.length > 1) {
      for (const a of group) used.add(a.id)
      groups.push(group)
    }
  }
  return groups
}

/** A stable identifier for a merge-candidate group, for React keys and dismissal. */
export function groupId(group) {
  return group.map((a) => a.id).sort((a, b) => a - b).join('-')
}

/** The db.meta key under which "not duplicates — keep all" choices persist. */
export const ACCOUNT_MERGE_DISMISSED_KEY = 'dismissedAccountMergeGroups'
