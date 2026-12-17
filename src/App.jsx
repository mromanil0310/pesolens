import { useState } from 'react'
import { Routes, Route, NavLink, Navigate, useLocation } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  LayoutDashboard, ReceiptText, Wallet, Target, Repeat, Shield, HandCoins, CreditCard, BarChart3, Settings as SettingsIcon,
  HandHelping as ReceivablesIcon, MoreHorizontal, PlusCircle, CalendarDays, CalendarClock, ScanText, Smartphone, Send,
} from 'lucide-react'
import Dashboard from './pages/Dashboard.jsx'
import Transactions from './pages/Transactions.jsx'
import Accounts from './pages/Accounts.jsx'
import Receivables from './pages/Receivables.jsx'
import Dues from './pages/Dues.jsx'
import Budgets from './pages/Budgets.jsx'
import Subscriptions from './pages/Subscriptions.jsx'
import Insurance from './pages/Insurance.jsx'
import Loans from './pages/Loans.jsx'
import CreditCards from './pages/CreditCards.jsx'
import Reports from './pages/Reports.jsx'
import SettingsPage from './pages/Settings.jsx'
import ReceiptInbox from './pages/ReceiptInbox.jsx'
import ImportFromPhone from './pages/ImportFromPhone.jsx'
import SendToComputer from './pages/mobile/SendToComputer.jsx'
import Receipts from './pages/Receipts.jsx'
import QuickAdd from './pages/mobile/QuickAdd.jsx'
import Today from './pages/mobile/Today.jsx'
import MobileSettings from './pages/mobile/MobileSettings.jsx'
import ModeSetup from './components/ModeSetup.jsx'
import { useReminderTicker } from './components/RecordReminder.jsx'
import { getMeta } from './db/db.js'
import { MODE_KEY } from './lib/deviceMode.js'

// Which screens exist depends on the mode chosen for this device — never on the
// window size. A screen that isn't listed for a mode has no route in it.
const DESKTOP_NAV = [
  { to: '/dashboard', label: 'Dashboard', short: 'Home', icon: LayoutDashboard, element: <Dashboard /> },
  { to: '/receipts', label: 'Receipt Inbox', short: 'Inbox', icon: ScanText, element: <ReceiptInbox /> },
  { to: '/from-phone', label: 'From phone', icon: Smartphone, element: <ImportFromPhone /> },
  { to: '/transactions', label: 'Transactions', short: 'Activity', icon: ReceiptText, element: <Transactions /> },
  { to: '/accounts', label: 'Accounts', icon: Wallet, element: <Accounts /> },
  { to: '/receivables', label: 'Receivables', icon: ReceivablesIcon, element: <Receivables /> },
  { to: '/dues', label: 'Financial Dues', icon: CalendarClock, element: <Dues /> },
  { to: '/budgets', label: 'Budgets', icon: Target, element: <Budgets /> },
  { to: '/subscriptions', parent: '/dues', label: 'Subscriptions', icon: Repeat, element: <Subscriptions /> },
  { to: '/insurance', parent: '/dues', label: 'Insurance', icon: Shield, element: <Insurance /> },
  { to: '/loans', parent: '/dues', label: 'Loans', icon: HandCoins, element: <Loans /> },
  { to: '/cards', parent: '/dues', label: 'Credit Cards', icon: CreditCard, element: <CreditCards /> },
  { to: '/reports', label: 'Reports', icon: BarChart3, element: <Reports /> },
  { to: '/settings', label: 'Settings', icon: SettingsIcon, element: <SettingsPage /> },
]

const MOBILE_NAV = [
  { to: '/add', label: 'Add', icon: PlusCircle, element: <QuickAdd /> },
  { to: '/scan', label: 'Scan', icon: ScanText, element: <Receipts /> },
  { to: '/today', label: 'Today', icon: CalendarDays, element: <Today /> },
  { to: '/send', label: 'Send', icon: Send, element: <SendToComputer /> },
  { to: '/settings', label: 'Settings', icon: SettingsIcon, element: <MobileSettings /> },
]

// Primary items in a narrow window's bottom bar; the rest go under "More".
const PRIMARY = ['/dashboard', '/transactions', '/receipts', '/accounts']

const navClass = ({ isActive }) => (isActive ? 'active' : '')

// Entries with a `parent` have routes but no sidebar row of their own; they are reached through the parent. The
// parent stays lit while you are on one of them.
const topLevel = (nav) => nav.filter((n) => !n.parent)
const parentActive = (n, nav, pathname) => nav.some((c) => c.parent === n.to && pathname.startsWith(c.to))

export default function App() {
  const [moreOpen, setMoreOpen] = useState(false)
  const { pathname } = useLocation()
  // undefined while loading, '' when the user hasn't chosen yet.
  const mode = useLiveQuery(() => getMeta(MODE_KEY, ''), [])
  useReminderTicker() // raises the "time to record" pop-up while the app is open (only if the user turned it on)

  if (mode === undefined) return null
  if (!mode) return <ModeSetup />

  const mobile = mode === 'mobile'
  const nav = mobile ? MOBILE_NAV : DESKTOP_NAV
  const home = nav[0].to

  return (
    <div className={`app ${mobile ? 'mobile-mode' : ''}`}>
      {!mobile && (
        <aside className="sidebar">
          <div className="brand">
            <img src="./icons/icon-192.png" alt="" />
            <div>
              <div className="brand-name">PesoLens</div>
              <div className="brand-tag">Your money, in one place</div>
            </div>
          </div>
          <nav className="nav">
            {topLevel(nav).map((n) => (
              <NavLink key={n.to} to={n.to} className={({ isActive }) => navClass({ isActive: isActive || parentActive(n, nav, pathname) })}>
                <n.icon size={18} /> {n.label}
              </NavLink>
            ))}
          </nav>
          <div className="sidebar-foot">
            🔒 Your data stays on this device.<br />No account. No cloud. No tracking.
          </div>
        </aside>
      )}

      <div className="main">
        <header className="topbar">
          <img src="./icons/icon-192.png" alt="" />
          <span className="brand-name">PesoLens</span>
        </header>

        <main className="content">
          <Routes>
            {nav.map((n) => <Route key={n.to} path={n.to} element={n.element} />)}
            {!mobile && <Route path="/import" element={<Navigate to="/receipts?tab=statements" replace />} />}
            <Route path="*" element={<Navigate to={home} replace />} />
          </Routes>
        </main>
      </div>

      {moreOpen && !mobile && (
        <div className="more-sheet">
          {topLevel(nav).filter((n) => !PRIMARY.includes(n.to)).map((n) => (
            <NavLink key={n.to} to={n.to} onClick={() => setMoreOpen(false)} className={({ isActive }) => navClass({ isActive: isActive || parentActive(n, nav, pathname) })}>
              <n.icon size={20} /> {n.label}
            </NavLink>
          ))}
        </div>
      )}
      <nav className="bottomnav">
        {(mobile ? nav : PRIMARY.map((to) => nav.find((n) => n.to === to))).map((n) => (
          <NavLink key={n.to} to={n.to} className={navClass} onClick={() => setMoreOpen(false)}>
            <n.icon size={20} /> {n.short || n.label}
          </NavLink>
        ))}
        {!mobile && (
          <button className={`more-wrap ${moreOpen ? 'active' : ''}`} onClick={() => setMoreOpen((o) => !o)}
>
            <MoreHorizontal size={20} /> More
          </button>
        )}
      </nav>
    </div>
  )
}
