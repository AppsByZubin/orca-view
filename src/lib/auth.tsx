import { useQueryClient } from '@tanstack/react-query'
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { api } from '@/api/client'
import { getSession, setSession, subscribe, type Session } from './session'

type Auth = {
  session: Session | null
  login: (username: string, password: string) => Promise<void>
  logout: () => void
}

const AuthContext = createContext<Auth | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [session, setState] = useState<Session | null>(getSession)

  useEffect(
    () =>
      subscribe((s) => {
        setState(s)
        // Never let one login's cached data show to the next.
        if (!s) queryClient.clear()
      }),
    [queryClient],
  )

  const login = useCallback(async (username: string, password: string) => {
    const { data, error, response } = await api.POST('/api/session/login', {
      body: { username, password },
    })
    if (!data) {
      const detail = (error as { detail?: unknown } | undefined)?.detail
      throw new Error(
        response.status === 401
          ? 'Invalid username or password'
          : typeof detail === 'string'
            ? detail
            : `Login failed (HTTP ${response.status})`,
      )
    }
    setSession({ token: data.access_token, username: data.username, expiresAt: data.expires_at })
  }, [])

  const logout = useCallback(() => setSession(null), [])

  return <AuthContext.Provider value={{ session, login, logout }}>{children}</AuthContext.Provider>
}

export function useAuth(): Auth {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>')
  return ctx
}
