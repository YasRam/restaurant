import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase, ensureUser } from '../lib/supabase'
import { rpc } from '../lib/api'
import type { Category, Ingredient, Menu, MenuItem, Modifier, Settings, Snapshot, Stage, StaffPublic, Zone } from '../lib/types'

async function table<T>(name: string, order = 'id'): Promise<T[]> {
  await ensureUser()
  const { data, error } = await supabase.from(name).select('*').order(order)
  if (error) throw error
  return (data ?? []) as T[]
}

/** the whole menu with each dish's stages, ingredients and add-ons */
export function useMenu() {
  return useQuery({
    queryKey: ['menu'],
    staleTime: 60_000,
    queryFn: async (): Promise<Menu> => {
      const [settings, zones, categories, items, stages, ings, mods] = await Promise.all([
        table<Settings>('settings'), table<Zone>('zones', 'sort'), table<Category>('categories', 'sort'),
        table<Omit<MenuItem, 'stages' | 'ingredients' | 'modifiers' | 'prep'>>('menu_items', 'sort'),
        table<Stage>('item_stages', 'sort'), table<Ingredient>('item_ingredients', 'sort'), table<Modifier>('item_modifiers', 'sort'),
      ])
      const full: MenuItem[] = items.map((it) => {
        const st = stages.filter((s) => s.item_id === it.id)
        return {
          ...it, price: Number(it.price),
          stages: st, ingredients: ings.filter((i) => i.item_id === it.id),
          modifiers: mods.filter((m) => m.item_id === it.id).map((m) => ({ ...m, price: Number(m.price) })),
          prep: st.reduce((a, s) => a + s.minutes, 0),
        }
      })
      const s = settings[0]
      return {
        settings: { ...s, vat_pct: Number(s.vat_pct), service_pct: Number(s.service_pct) },
        zones: zones.map((z) => ({ ...z, fee: Number(z.fee), max_km: z.max_km == null ? null : Number(z.max_km) })), categories, items: full,
        byId: Object.fromEntries(full.map((i) => [i.id, i])),
      }
    },
  })
}

export function useStaff() {
  return useQuery({
    queryKey: ['staff'],
    staleTime: 60_000,
    queryFn: () => table<StaffPublic>('staff_public', 'name_ar'),
  })
}

/**
 * Everything live for this screen. Realtime events only trigger a refetch;
 * a slow poll covers missed events and changes this device cannot subscribe to.
 */
export function useLive() {
  const qc = useQueryClient()
  const q = useQuery({
    queryKey: ['live'],
    queryFn: async () => {
      const t0 = Date.now()
      const snap = await rpc<Snapshot>('live_snapshot')
      const t1 = Date.now()
      // server clock minus local clock, so timers agree across devices
      const offset = new Date(snap.now).getTime() - (t0 + t1) / 2
      return { snap: normalize(snap), offset }
    },
    refetchInterval: 15_000,
    refetchOnWindowFocus: true,
  })

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const bump = () => {
      clearTimeout(timer)
      timer = setTimeout(() => qc.invalidateQueries({ queryKey: ['live'] }), 250)
    }
    const ch = supabase.channel('live-' + Math.random().toString(36).slice(2))
    for (const t of ['sessions', 'guests', 'order_items', 'order_item_shares', 'kitchen_messages', 'waiter_calls', 'payments']) {
      ch.on('postgres_changes', { event: '*', schema: 'public', table: t }, bump)
    }
    ch.on('postgres_changes', { event: '*', schema: 'public', table: 'menu_items' }, () => qc.invalidateQueries({ queryKey: ['menu'] }))
    ch.on('postgres_changes', { event: '*', schema: 'public', table: 'settings' }, () => qc.invalidateQueries({ queryKey: ['menu'] }))
    ensureUser().then(() => ch.subscribe()).catch(() => undefined)
    return () => {
      clearTimeout(timer)
      supabase.removeChannel(ch)
    }
  }, [qc])

  return q
}

function normalize(s: Snapshot): Snapshot {
  const num = (x: unknown) => Number(x ?? 0)
  return {
    ...s,
    sessions: s.sessions.map((x) => ({
      ...x, zone_fee: x.zone_fee == null ? null : num(x.zone_fee), distance_km: x.distance_km == null ? null : num(x.distance_km), paid_total: num(x.paid_total),
      bill: {
        ...x.bill, subtotal: num(x.bill.subtotal), vat: num(x.bill.vat), service: num(x.bill.service), fee: num(x.bill.fee), total: num(x.bill.total),
        guests: Object.fromEntries(Object.entries(x.bill.guests ?? {}).map(([k, v]) => [k, { sub: num(v.sub), share: num(v.share) }])),
      },
    })),
    items: s.items.map((i) => ({ ...i, unit_price: num(i.unit_price) })),
    payments: s.payments.map((p) => ({ ...p, amount: num(p.amount) })),
    debts: Object.fromEntries(Object.entries(s.debts ?? {}).map(([k, v]) => [k, num(v)])),
  }
}

/** a clock that ticks, corrected to the server's time */
export function useNow(offset = 0, every = 1000) {
  const [now, setNow] = useState(() => Date.now() + offset)
  const off = useRef(offset)
  off.current = offset
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now() + off.current), every)
    return () => clearInterval(id)
  }, [every])
  return now
}

/** a cart per order, kept on this device until it is sent */
export function useCart(sessionId: string | undefined) {
  const key = 'sofra-cart-' + (sessionId ?? 'none')
  const [lines, setLines] = useState<import('../lib/types').CartLine[]>(() => {
    try { return JSON.parse(localStorage.getItem(key) || '[]') } catch { return [] }
  })
  useEffect(() => {
    try { setLines(JSON.parse(localStorage.getItem(key) || '[]')) } catch { setLines([]) }
  }, [key])
  const save = (next: import('../lib/types').CartLine[]) => {
    setLines(next)
    try { localStorage.setItem(key, JSON.stringify(next)) } catch { /* private mode */ }
  }
  return useMemo(() => ({
    lines,
    add: (l: import('../lib/types').CartLine) => save([...lines, l]),
    update: (k: string, patch: Partial<import('../lib/types').CartLine>) => save(lines.map((l) => (l.key === k ? { ...l, ...patch } : l))),
    remove: (k: string) => save(lines.filter((l) => l.key !== k)),
    clear: () => save([]),
  }), [lines, key]) // eslint-disable-line react-hooks/exhaustive-deps
}
