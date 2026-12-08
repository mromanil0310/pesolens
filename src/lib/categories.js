// categories.js — default categories and the built-in keyword rules used by the
// local categorization engine. All matching happens on-device; nothing is sent
// anywhere.

export const INCOME_CATEGORIES = [
  'Salary',
  'Business Income',
  'Freelance Income',
  'Remittances Received',
  'Interest',
  'Other Income',
]

export const EXPENSE_CATEGORIES = [
  'Food and Dining',
  'Groceries',
  'Transportation',
  'Fuel',
  'Shopping',
  'Utilities',
  'Rent',
  'Healthcare',
  'Education',
  'Entertainment',
  'Travel',
  'Subscriptions',
  'Family Support',
  'Insurance',
  'Debt Payments',
  'Other Expenses',
]

// Special system categories.
export const TRANSFER_CATEGORY = 'Internal Transfer'
export const UNCATEGORIZED = 'Uncategorized'

export function defaultCategories() {
  const now = Date.now()
  const build = (names, kind) =>
    names.map((name) => ({ name, kind, system: 1, createdAt: now }))
  return [
    ...build(INCOME_CATEGORIES, 'income'),
    ...build(EXPENSE_CATEGORIES, 'expense'),
    { name: TRANSFER_CATEGORY, kind: 'transfer', system: 1, createdAt: now },
    { name: UNCATEGORIZED, kind: 'expense', system: 1, createdAt: now },
  ]
}

// Built-in merchant/keyword rules. Each rule: if the transaction description
// contains `match` (case-insensitive), apply `category`. Rules for expenses
// only apply to money-out transactions; income rules to money-in.
// These are *suggestions* — the user can always override, and user rules win.
export const BUILTIN_RULES = [
  // Transport
  { match: 'grab', category: 'Transportation' },
  { match: 'angkas', category: 'Transportation' },
  { match: 'joyride', category: 'Transportation' },
  { match: 'move it', category: 'Transportation' },
  { match: 'beep', category: 'Transportation' },
  { match: 'lrt', category: 'Transportation' },
  { match: 'mrt', category: 'Transportation' },
  { match: 'autosweep', category: 'Transportation' },
  { match: 'easytrip', category: 'Transportation' },
  { match: 'grabcar', category: 'Transportation' },
  // Fuel
  { match: 'petron', category: 'Fuel' },
  { match: 'shell', category: 'Fuel' },
  { match: 'caltex', category: 'Fuel' },
  { match: 'seaoil', category: 'Fuel' },
  { match: 'phoenix', category: 'Fuel' },
  { match: 'unioil', category: 'Fuel' },
  // Food & dining
  { match: 'grabfood', category: 'Food and Dining' },
  { match: 'foodpanda', category: 'Food and Dining' },
  { match: 'jollibee', category: 'Food and Dining' },
  { match: 'mcdo', category: 'Food and Dining' },
  { match: 'mcdonald', category: 'Food and Dining' },
  { match: 'chowking', category: 'Food and Dining' },
  { match: 'starbucks', category: 'Food and Dining' },
  { match: 'kfc', category: 'Food and Dining' },
  { match: 'mang inasal', category: 'Food and Dining' },
  { match: 'greenwich', category: 'Food and Dining' },
  { match: 'max', category: 'Food and Dining' },
  { match: 'coffee', category: 'Food and Dining' },
  { match: 'cafe', category: 'Food and Dining' },
  { match: 'restaurant', category: 'Food and Dining' },
  // Groceries
  { match: 'sm supermarket', category: 'Groceries' },
  { match: 'sm hypermarket', category: 'Groceries' },
  { match: 'savemore', category: 'Groceries' },
  { match: 'puregold', category: 'Groceries' },
  { match: 'robinsons supermarket', category: 'Groceries' },
  { match: 'waltermart', category: 'Groceries' },
  { match: 'landers', category: 'Groceries' },
  { match: 's&r', category: 'Groceries' },
  { match: 'metro supermarket', category: 'Groceries' },
  { match: 'rustan', category: 'Groceries' },
  { match: 'grocery', category: 'Groceries' },
  { match: 'palengke', category: 'Groceries' },
  // Utilities
  { match: 'meralco', category: 'Utilities' },
  { match: 'maynilad', category: 'Utilities' },
  { match: 'manila water', category: 'Utilities' },
  { match: 'pldt', category: 'Utilities' },
  { match: 'globe', category: 'Utilities' },
  { match: 'converge', category: 'Utilities' },
  { match: 'sky cable', category: 'Utilities' },
  { match: 'smart', category: 'Utilities' },
  { match: 'dito', category: 'Utilities' },
  { match: 'prepaid load', category: 'Utilities' },
  { match: 'electric', category: 'Utilities' },
  // Subscriptions
  { match: 'netflix', category: 'Subscriptions' },
  { match: 'spotify', category: 'Subscriptions' },
  { match: 'youtube premium', category: 'Subscriptions' },
  { match: 'disney', category: 'Subscriptions' },
  { match: 'hbo', category: 'Subscriptions' },
  { match: 'viu', category: 'Subscriptions' },
  { match: 'icloud', category: 'Subscriptions' },
  { match: 'google one', category: 'Subscriptions' },
  { match: 'apple.com/bill', category: 'Subscriptions' },
  { match: 'canva', category: 'Subscriptions' },
  { match: 'adobe', category: 'Subscriptions' },
  { match: 'microsoft 365', category: 'Subscriptions' },
  { match: 'notion', category: 'Subscriptions' },
  { match: 'openai', category: 'Subscriptions' },
  { match: 'chatgpt', category: 'Subscriptions' },
  // Shopping
  { match: 'lazada', category: 'Shopping' },
  { match: 'shopee', category: 'Shopping' },
  { match: 'zalora', category: 'Shopping' },
  { match: 'uniqlo', category: 'Shopping' },
  { match: 'sm store', category: 'Shopping' },
  { match: 'ace hardware', category: 'Shopping' },
  { match: 'national book', category: 'Shopping' },
  { match: 'mercury drug', category: 'Healthcare' },
  { match: 'watsons', category: 'Healthcare' },
  { match: 'rose pharmacy', category: 'Healthcare' },
  { match: 'hospital', category: 'Healthcare' },
  { match: 'clinic', category: 'Healthcare' },
  // Education
  { match: 'tuition', category: 'Education' },
  { match: 'school', category: 'Education' },
  { match: 'university', category: 'Education' },
  // Entertainment
  { match: 'cinema', category: 'Entertainment' },
  { match: 'sm cinema', category: 'Entertainment' },
  { match: 'steam', category: 'Entertainment' },
  { match: 'playstation', category: 'Entertainment' },
  // Insurance
  { match: 'insurance', category: 'Insurance' },
  { match: 'philhealth', category: 'Insurance' },
  { match: 'pru life', category: 'Insurance' },
  { match: 'sun life', category: 'Insurance' },
  { match: 'manulife', category: 'Insurance' },
  { match: 'philamlife', category: 'Insurance' },
  { match: 'axa', category: 'Insurance' },
  { match: 'fwd life', category: 'Insurance' },
  { match: 'insular life', category: 'Insurance' },
  { match: 'cocolife', category: 'Insurance' },
  { match: 'maxicare', category: 'Insurance' },
  { match: 'intellicare', category: 'Insurance' },
  { match: 'medicard', category: 'Insurance' },
  { match: 'philcare', category: 'Insurance' },
  { match: 'valucare', category: 'Insurance' },
  { match: 'malayan insurance', category: 'Insurance' },
  { match: 'standard insurance', category: 'Insurance' },
  { match: 'pgaguaranty', category: 'Insurance' },
  { match: 'stronghold insurance', category: 'Insurance' },
  { match: 'cocogen', category: 'Insurance' },
  // Debt
  { match: 'loan payment', category: 'Debt Payments' },
  { match: 'credit card payment', category: 'Debt Payments' },
  { match: 'home credit', category: 'Debt Payments' },
  // Income
  { match: 'salary', category: 'Salary', kind: 'income' },
  { match: 'payroll', category: 'Salary', kind: 'income' },
  { match: 'sweldo', category: 'Salary', kind: 'income' },
  { match: 'remittance', category: 'Remittances Received', kind: 'income' },
  { match: 'western union', category: 'Remittances Received', kind: 'income' },
  { match: 'interest', category: 'Interest', kind: 'income' },
  { match: 'upwork', category: 'Freelance Income', kind: 'income' },
  { match: 'fiverr', category: 'Freelance Income', kind: 'income' },
]

// Hints that a description is a transfer between the user's own accounts.
export const TRANSFER_HINTS = [
  'transfer',
  'fund transfer',
  'instapay',
  'pesonet',
  'send money',
  'cash in',
  'cash-in',
  'cashin',
  'bank transfer',
  'to gcash',
  'to maya',
  'to savings',
  'own account',
  'self',
]
