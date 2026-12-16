// dueStatus.js — the one rule that says whether a due is paid, part paid, overdue or still ahead.
//
// Every kind of due (subscription, insurance premium, loan installment, card statement) is judged the same way,
// so a Subscriptions page, a Financial Dues page and a Dashboard can never disagree about it. Pure; centavos only.
//
//   paid      the payments reach the amount (or there is nothing to pay)
//   overdue   something is still owed and the due date has passed — even if part was paid; `remaining` says how much
//   partial   part is paid and the due date has not passed yet
//   upcoming  nothing paid yet and the due date has not passed (the due date itself still counts as upcoming)

/** The size of each payment, added up. Payments are money out of an account (negative) or into a card (positive). */
export function sumPaid(payments) {
  return (payments || []).reduce((total, t) => total + Math.abs(t.amount || 0), 0)
}

/** @returns {{ status: 'paid'|'overdue'|'partial'|'upcoming', paid: number, remaining: number }} */
export function dueStatus({ dueDate, amount, paid }, today) {
  const owed = amount > 0 ? amount : 0
  const remaining = Math.max(0, owed - (paid || 0))
  if (remaining === 0) return { status: 'paid', paid: paid || 0, remaining: 0 }
  if (dueDate && dueDate < today) return { status: 'overdue', paid: paid || 0, remaining }
  return { status: paid > 0 ? 'partial' : 'upcoming', paid: paid || 0, remaining }
}
