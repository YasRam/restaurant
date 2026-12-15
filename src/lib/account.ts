import { useQuery } from '@tanstack/react-query'
import { supabase, ensureUser, resetUser } from './supabase'
import { rpc } from './api'
import type { Kind } from './types'

export interface Address { label: string; address: string; lat?: number | null; lng?: number | null }
export interface Profile { name?: string | null; phone?: string | null; addresses?: Address[] }
export interface PastOrder {
  session_id: string; guest_id: string; kind: Kind; order_no: number; status: 'open' | 'closed' | 'cancelled'
  table_label: number | null; opened_at: string; closed_at: string | null; total: number; items: { item_id: string; qty: number }[]
}

/** Egyptian local numbers (01x...) to the +20 form Supabase expects */
export function e164(phone: string) {
  let d = phone.replace(/\D/g, '')
  if (d.startsWith('00')) d = d.slice(2)
  else if (d.startsWith('0')) d = '20' + d.slice(1)
  else if (d.length === 10 && d.startsWith('1')) d = '20' + d
  return '+' + d
}

export function useAccount() {
  return useQuery({
    queryKey: ['account'],
    queryFn: async () => {
      await ensureUser()
      const { data } = await supabase.auth.getUser()
      const u = data.user
      const profile = await rpc<Profile>('my_profile')
      return {
        anonymous: !u || u.is_anonymous !== false,
        email: u?.email ?? null,
        phone: u?.phone ? '+' + u.phone.replace(/^\+/, '') : null,
        profile: { name: profile.name ?? null, phone: profile.phone ?? null, addresses: profile.addresses ?? [] } as Profile,
      }
    },
  })
}

export function useMyOrders() {
  return useQuery({ queryKey: ['my-orders'], queryFn: () => rpc<PastOrder[]>('my_orders', { p_limit: 30 }) })
}

export const saveProfile = (p: Profile) => rpc('save_profile', { p })

/**
 * Google: an anonymous visitor links Google to the same user, so the open table and past orders stay.
 * If that Google account already belongs to someone, sign in to it instead.
 * Needs "Allow manual linking" and the Google provider turned on in Supabase.
 */
export async function signInGoogle() {
  await ensureUser()
  const redirectTo = location.href
  const { data } = await supabase.auth.getUser()
  if (data.user?.is_anonymous) {
    const linked = await supabase.auth.linkIdentity({ provider: 'google', options: { redirectTo } })
    if (!linked.error) return
  }
  const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo } })
  if (error) throw error
}

/**
 * Phone: sends an SMS code. An anonymous visitor adds the phone to the same user;
 * a phone that already has an account signs in to that account.
 * Needs an SMS provider set up in Supabase (Twilio, MessageBird or Vonage).
 */
export async function sendPhoneCode(phone: string): Promise<'phone_change' | 'sms'> {
  await ensureUser()
  const p = e164(phone)
  const { data } = await supabase.auth.getUser()
  if (data.user?.is_anonymous) {
    const { error } = await supabase.auth.updateUser({ phone: p })
    if (!error) return 'phone_change'
  }
  const { error } = await supabase.auth.signInWithOtp({ phone: p })
  if (error) throw error
  return 'sms'
}

export async function verifyPhoneCode(phone: string, token: string, type: 'phone_change' | 'sms') {
  const { error } = await supabase.auth.verifyOtp({ phone: e164(phone), token, type })
  if (error) throw error
}

export async function signOut() {
  await supabase.auth.signOut()
  resetUser()
  await ensureUser()
}
