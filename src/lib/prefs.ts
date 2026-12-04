import { createContext, useContext } from 'react'

export type Theme = 'dark' | 'charcoal' | 'light'
export const THEMES: Theme[] = ['dark', 'charcoal', 'light']

export type Prefs = {
  theme: Theme
  setTheme: (t: Theme) => void
  privacy: boolean
  setPrivacy: (on: boolean) => void
}

export const PrefsContext = createContext<Prefs | null>(null)

/** Theme + privacy-mode preferences. Provided by <PrefsProvider> (theme.tsx). */
export function usePrefs(): Prefs {
  const ctx = useContext(PrefsContext)
  if (!ctx) throw new Error('usePrefs must be used inside <PrefsProvider>')
  return ctx
}
