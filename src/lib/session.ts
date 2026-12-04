// The dashboard login token, kept outside React so the API client's middleware
// can read it on every request. Persisted in localStorage so a reload keeps
// you signed in until the token expires (ORCA_AUTH_TOKEN_TTL_HOURS).

export type Session = { token: string; username: string; expiresAt: number }

const KEY = 'orca.session'
type Listener = (s: Session | null) => void
const listeners = new Set<Listener>()

function read(): Session | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const s = JSON.parse(raw) as Session
    if (!s.token || s.expiresAt * 1000 <= Date.now()) return null
    return s
  } catch {
    return null
  }
}

let current: Session | null = read()

export function getSession(): Session | null {
  // Drop a token the moment it expires rather than waiting for a 401.
  if (current && current.expiresAt * 1000 <= Date.now()) setSession(null)
  return current
}

export function setSession(s: Session | null) {
  current = s
  try {
    if (s) localStorage.setItem(KEY, JSON.stringify(s))
    else localStorage.removeItem(KEY)
  } catch {
    /* session just won't survive a reload */
  }
  listeners.forEach((l) => l(s))
}

export function subscribe(l: Listener): () => void {
  listeners.add(l)
  return () => listeners.delete(l)
}
