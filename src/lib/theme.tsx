import { useEffect, useState, type ReactNode } from 'react'
import { PrefsContext, THEMES, type Theme } from './prefs'

// localStorage can be missing or throw (private windows, blocked storage),
// so every access is guarded and the app falls back to defaults.
function load<T extends string>(key: string, fallback: T, allowed: readonly string[]): T {
  try {
    const v = localStorage.getItem(key)
    return v && allowed.includes(v) ? (v as T) : fallback
  } catch {
    return fallback
  }
}

function save(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    /* preference just won't persist */
  }
}

export function PrefsProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>(() => load('orca.theme', 'dark', THEMES))
  const [privacy, setPrivacy] = useState(() => load<'on' | 'off'>('orca.privacy', 'off', ['on', 'off']) === 'on')

  useEffect(() => {
    const root = document.documentElement
    root.dataset.theme = theme
    root.classList.toggle('dark', theme !== 'light')
    save('orca.theme', theme)
  }, [theme])

  useEffect(() => {
    document.documentElement.classList.toggle('privacy', privacy)
    save('orca.privacy', privacy ? 'on' : 'off')
  }, [privacy])

  return (
    <PrefsContext.Provider value={{ theme, setTheme, privacy, setPrivacy }}>
      {children}
    </PrefsContext.Provider>
  )
}
