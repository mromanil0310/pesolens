import { useSyncExternalStore } from 'react'
import { getThemePref, getResolvedTheme, subscribeTheme, setThemePref, chartPalette } from '../lib/theme.js'

/** The stored choice ('system' | 'light' | 'dark') and a setter. */
export function useThemePref() {
  const pref = useSyncExternalStore(subscribeTheme, getThemePref, () => 'system')
  return [pref, setThemePref]
}

/** The theme on screen right now, so charts can pick matching colours. */
export function useResolvedTheme() {
  return useSyncExternalStore(subscribeTheme, getResolvedTheme, () => 'light')
}

export function useChartPalette() {
  return chartPalette(useResolvedTheme())
}
