import { Sun, Moon, MonitorSmartphone } from 'lucide-react'
import { THEME_PREFS } from '../lib/theme.js'
import { useThemePref } from '../state/useTheme.js'

const ICONS = { system: MonitorSmartphone, light: Sun, dark: Moon }

/** Match my device / Light / Dark — remembered on this device only. */
export default function ThemePicker() {
  const [pref, setPref] = useThemePref()
  return (
    <div className="segmented" role="radiogroup" aria-label="Appearance">
      {THEME_PREFS.map(({ value, label }) => {
        const Icon = ICONS[value]
        return (
          <button key={value} type="button" role="radio" aria-checked={pref === value}
            className={pref === value ? 'active' : ''} onClick={() => setPref(value)}>
            <Icon size={16} /> {label}
          </button>
        )
      })}
    </div>
  )
}
