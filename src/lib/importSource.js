// importSource.js — remembers which bank/wallet and PesoLens account the user last
// imported a statement into, so next month's import starts on "choose file".
// Stored on this device in `meta` (key `importSource`); nothing leaves it.

export const IMPORT_SOURCE_KEY = 'importSource'

/** Record a finished import. A not-yet-created account ('new') isn't remembered. */
export function rememberSource(saved, institution, accountId) {
  const accounts = { ...(saved?.accounts || {}) }
  if (typeof accountId === 'number' && Number.isFinite(accountId)) accounts[institution] = accountId
  return { last: institution, accounts }
}

/** The remembered account for a bank, as a <select> value, or '' if it no longer exists. */
export function accountFor(saved, institution, accounts) {
  const id = saved?.accounts?.[institution]
  return id != null && (accounts || []).some((a) => a.id === id) ? String(id) : ''
}

/** What the source step should start with. */
export function initialSource(saved, accounts) {
  const institution = saved?.last || ''
  return { institution, accountId: institution ? accountFor(saved, institution, accounts) : '' }
}
