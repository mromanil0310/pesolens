import { useState } from 'react'
import { Routes, Route, NavLink, Navigate, useLocation } from 'react-router-dom'
import {
  LayoutDashboard, ReceiptText, Wallet, Target, Repeat, Shield, HandCoins, BarChart3, Settings as SettingsIcon,
  Upload, MoreHorizontal,
} from 'lucide-react'
import Dashboard from './pages/Dashboard.jsx'
import Transactions from './pages/Transactions.jsx'
import Accounts from './pages/Accounts.jsx'
import Budgets from './pages/Budgets.jsx'
import Subscriptions from './pages/Subscriptions.jsx'
import Insurance from './pages/Insurance.jsx'
import Loans from './pages/Loans.jsx'
import Reports from './pages/Reports.jsx'
import SettingsPage from './pages/Settings.jsx'
import Import from './pages/Import.jsx'

const NAV = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/transactions', label: 'Transactions', icon: ReceiptText },
  { to: '/accounts', label: 'Accounts', icon: Wallet },
  { to: '/budgets', label: 'Budgets', icon: Target },
  { to: '/subscriptions', label: 'Subscriptions', icon: Repeat },
  { to: '/insurance', label: 'Insurance', icon: Shield },
  { to: '/loans', label: 'Loans & Cards', icon: HandCoins },
  { to: '/reports', label: 'Reports', icon: BarChart3 },
  { to: '/settings', label: 'Settings', icon: SettingsIcon },
]

// Primary items shown in the mobile bottom bar; the rest go under "More".
const PRIMARY = ['/dashboard', '/transactions', '/import', '/accounts']

export default function App() {
  const [moreOpen, setMoreOpen] = useState(false)
  const location = useLocation()

  return (
    <div className="app">
      {/* Desktop sidebar */}
      <aside className="sidebar">
        <div className="brand">
          <img src="./icons/icon-192.png" alt="" />
          <div>
            <div className="brand-name">PesoLens</div>
            <div className="brand-tag">Your money, in one place</div>
          </div>
        </div>
        <nav className="nav">
          <NavLink to="/import" className={({ isActive }) => (isActive ? 'active' : '')}>
            <Upload size={18} /> Import Statements
          </NavLink>
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} className={({ isActive }) => (isActive ? 'active' : '')}>
              <n.icon size={18} /> {n.label}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-foot">
          🔒 Your data stays on this device.<br />No account. No cloud. No tracking.
        </div>
      </aside>

      {/* Mobile top bar */}
      <div className="main">
        <header className="topbar">
          <img src="./icons/icon-192.png" alt="" />
          <span className="brand-name">PesoLens</span>
        </header>

        <main className="content">
          <Routes>
            <Route path="/" element={<Navigate to="/dashboard" replace />} />
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/transactions" element={<Transactions />} />
            <Route path="/import" element={<Import />} />
            <Route path="/accounts" element={<Accounts />} />
            <Route path="/budgets" element={<Budgets />} />
            <Route path="/subscriptions" element={<Subscriptions />} />
            <Route path="/insurance" element={<Insurance />} />
            <Route path="/loans" element={<Loans />} />
            <Route path="/reports" element={<Reports />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Routes>
        </main>
      </div>

      {/* Mobile bottom navigation */}
      {moreOpen && (
        <div className="more-sheet">
          {NAV.filter((n) => !PRIMARY.includes(n.to)).map((n) => (
            <NavLink key={n.to} to={n.to} onClick={() => setMoreOpen(false)}
              className={({ isActive }) => (isActive ? 'active' : '')}>
              <n.icon size={20} /> {n.label}
            </NavLink>
          ))}
        </div>
      )}
      <nav className="bottomnav">
        <NavLink to="/dashboard" className={({ isActive }) => (isActive ? 'active' : '')} onClick={() => setMoreOpen(false)}>
          <LayoutDashboard size={20} /> Home
        </NavLink>
        <NavLink to="/transactions" className={({ isActive }) => (isActive ? 'active' : '')} onClick={() => setMoreOpen(false)}>
          <ReceiptText size={20} /> Activity
        </NavLink>
        <NavLink to="/import" className={({ isActive }) => (isActive ? 'active' : '')} onClick={() => setMoreOpen(false)}>
          <Upload size={20} /> Import
        </NavLink>
        <NavLink to="/accounts" className={({ isActive }) => (isActive ? 'active' : '')} onClick={() => setMoreOpen(false)}>
          <Wallet size={20} /> Accounts
        </NavLink>
        <button className={`more-wrap ${moreOpen ? 'active' : ''}`} onClick={() => setMoreOpen((o) => !o)}
          style={{ background: 'none', border: 'none', color: moreOpen ? 'var(--teal-600)' : 'var(--muted)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3, fontSize: 10.5, fontWeight: 500, cursor: 'pointer', flex: 1 }}>
          <MoreHorizontal size={20} /> More
        </button>
      </nav>
    </div>
  )
}
