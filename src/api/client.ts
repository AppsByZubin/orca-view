import createClient from 'openapi-fetch'
import { getSession, setSession } from '@/lib/session'
import type { paths } from './schema'

// Typed client for the ORCA API. Paths and response shapes come from
// src/api/schema.d.ts - regenerate it with `npm run gen:api` after API changes.
// Base URL is empty because Vite's dev server proxies /api to `orca serve`.
export const api = createClient<paths>({ baseUrl: '' })

// Attach the login token to every call; a 401 means it expired or was revoked
// (e.g. the password changed), so drop it and the app falls back to the login page.
api.use({
  onRequest({ request }) {
    const session = getSession()
    if (session) request.headers.set('Authorization', `Bearer ${session.token}`)
    return request
  },
  onResponse({ request, response }) {
    if (response.status === 401 && !request.url.endsWith('/api/session/login') && getSession())
      setSession(null)
    return response
  },
})
