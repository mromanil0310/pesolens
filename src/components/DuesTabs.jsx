// DuesTabs.jsx — the way around Financial Dues. Subscriptions, Insurance and Loans & Cards are not in the
// sidebar: they are the three places a due comes from, so they are reached from here, and this bar is shown on
// Financial Dues and on each of them. It links to exactly those four screens and nothing else.
import { NavLink } from 'react-router-dom'

const TABS = [
  { to: '/dues', label: 'Overview', end: true },
  { to: '/subscriptions', label: 'Subscriptions' },
  { to: '/insurance', label: 'Insurance' },
  { to: '/loans', label: 'Loans & Cards' },
]

export default function DuesTabs() {
  return (
    <nav className="chips mb" aria-label="Financial Dues">
      {TABS.map((t) => (
        <NavLink key={t.to} to={t.to} end={t.end} className={({ isActive }) => `chip ${isActive ? 'active' : ''}`}>{t.label}</NavLink>
      ))}
    </nav>
  )
}
