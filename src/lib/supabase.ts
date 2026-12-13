import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const configured = Boolean(url && key)

export const supabase = createClient(url || 'http://localhost:54321', key || 'missing-key', {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: 'sofra-auth' },
  realtime: { params: { eventsPerSecond: 5 } },
})

// Every device gets an anonymous Supabase user on first visit.
// Customers stay anonymous; staff add a PIN on top of it.
let ready: Promise<string> | null = null
export function ensureUser(): Promise<string> {
  if (!ready) {
    ready = (async () => {
      const { data } = await supabase.auth.getSession()
      if (data.session?.user) return data.session.user.id
      const { data: signed, error } = await supabase.auth.signInAnonymously()
      if (error || !signed.user) {
        ready = null
        throw error ?? new Error('sign_in_failed')
      }
      return signed.user.id
    })()
  }
  return ready
}

/** forget the cached user after sign-out, so the next call signs in anonymously again */
export function resetUser() {
  ready = null
}

export function mediaUrl(path: string | null | undefined): string | null {
  if (!path) return null
  if (path.startsWith('/') || path.startsWith('http')) return path
  return supabase.storage.from('media').getPublicUrl(path).data.publicUrl
}
