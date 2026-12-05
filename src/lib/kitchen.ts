import type { MenuItem, OrderItem, Snapshot } from './types'

/** progress of one dish, worked out from the server's timestamps */
export function progress(oi: OrderItem, item: MenuItem | undefined, now: number) {
  const stages = item?.stages ?? []
  const total = Math.max(1, stages.reduce((a, s) => a + s.minutes, 0))
  if (oi.status === 'queued') return { pct: 0, left: total, hold: false, total }
  if (oi.status !== 'cooking') return { pct: 1, left: 0, hold: false, total }
  const done = stages.slice(0, oi.stage_index).reduce((a, s) => a + s.minutes, 0)
  const cur = stages[oi.stage_index]?.minutes ?? 0
  const el = oi.stage_started_at ? (now - new Date(oi.stage_started_at).getTime()) / 60000 : 0
  const within = Math.min(el, cur)
  return { pct: Math.min(0.99, (done + within) / total), left: Math.max(0, total - done - within), hold: !oi.auto_stages && el >= cur, total }
}

/** minutes until a queued dish is likely done: its place in line, split across the chefs on shift */
export function estimate(oi: OrderItem, item: MenuItem | undefined, snap: Snapshot, now: number) {
  if (oi.status === 'queued') {
    const ahead = snap.queue[oi.id] ?? 0
    const chefs = Math.max(1, snap.chefs_on)
    return Math.ceil((ahead + snap.cooking * 0.5) / chefs) * 3 + (item?.prep ?? 0)
  }
  return progress(oi, item, now).left
}

/** kitchen line order: by course when the table asked for courses, then by time */
export const queueKey = (oi: OrderItem) => `${oi.course_mode === 'courses' ? oi.course : 0}-${oi.created_at}`
