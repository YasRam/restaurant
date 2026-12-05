import { useEffect, type ReactNode } from 'react'
import { useLang } from '../lib/i18n'
import { initial } from '../lib/format'
import { mediaUrl } from '../lib/supabase'
import type { ItemStatus, StaffPublic } from '../lib/types'

export function Seg<T extends string>({ value, options, onChange }: { value: T; options: [T, ReactNode][]; onChange: (v: T) => void }) {
  return (
    <div className="inline-flex flex-wrap gap-1 p-1 bg-soft border border-line rounded-xl" role="group">
      {options.map(([v, label]) => (
        <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)}
          className={`min-h-[38px] px-3 rounded-lg font-semibold text-sm ${value === v ? 'bg-white text-ink shadow-sm' : 'text-mut'}`}>
          {label}
        </button>
      ))}
    </div>
  )
}

export function Sheet({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    addEventListener('keydown', k)
    return () => removeEventListener('keydown', k)
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-end md:items-center justify-center" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" className={`bg-white w-full ${wide ? 'md:max-w-3xl' : 'md:max-w-xl'} max-h-[92svh] overflow-auto rounded-t-3xl md:rounded-3xl p-5`}>
        <div className="flex items-center justify-between gap-3 mb-3">
          <h2 className="text-3xl">{title}</h2>
          <button className="w-11 h-11 rounded-full bg-soft text-2xl leading-none shrink-0" onClick={onClose} aria-label="close">×</button>
        </div>
        {children}
      </div>
    </div>
  )
}

const AV_BG = ['#f6d7a7', '#cfe7d6', '#d7e3f4', '#f7d6cf', '#efe3c4', '#dfe9d2']
export function Avatar({ person, size = 44 }: { person: Pick<StaffPublic, 'id' | 'name_ar' | 'photo_path' | 'role'> | null | undefined; size?: number }) {
  if (!person) return null
  const url = mediaUrl(person.photo_path)
  if (url) return <img src={url} alt="" width={size} height={size} className="rounded-full object-cover shrink-0" style={{ width: size, height: size }} />
  const h = [...person.id].reduce((a, c) => a + c.charCodeAt(0), 0)
  return (
    <span className="rounded-full grid place-items-center shrink-0 font-display" style={{ width: size, height: size, background: AV_BG[h % AV_BG.length], fontSize: size * 0.45 }}>
      {initial(person.name_ar)}
    </span>
  )
}

export function Stars({ value, onChange, label }: { value: number; onChange: (n: number) => void; label: string }) {
  return (
    <span className="inline-flex" dir="ltr" role="group" aria-label={label}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" onClick={() => onChange(n)} aria-label={`${n}`}
          className={`text-[26px] leading-none min-w-[34px] min-h-[42px] ${n <= value ? 'text-sun' : 'text-line'}`}>★</button>
      ))}
    </span>
  )
}

export function Bar({ pct }: { pct: number }) {
  return (
    <div className="h-2.5 rounded-full bg-soft border border-line overflow-hidden mt-1.5">
      <i className="block h-full bg-herb rounded-full transition-[width] duration-700 ease-linear motion-reduce:transition-none" style={{ width: `${Math.round(pct * 100)}%` }} />
    </div>
  )
}

export function StatusPill({ s }: { s: ItemStatus }) {
  const { t } = useLang()
  const map: Record<ItemStatus, [string, string]> = {
    queued: ['bg-sun/30 text-ink', t('في الانتظار', 'Waiting')],
    cooking: ['bg-herb-soft text-herb', t('بيتحضّر', 'Cooking')],
    ready: ['bg-tom text-white', t('جاهز', 'Ready')],
    served: ['bg-soft text-mut', t('اتقدّم', 'Served')],
    cancelled: ['bg-soft text-mut line-through', t('اتلغى', 'Cancelled')],
  }
  return <span className={`pill ${map[s][0]}`}>{map[s][1]}</span>
}

export function Empty({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="card text-center py-8">
      <h3 className="text-2xl">{title}</h3>
      {hint && <p className="text-mut text-sm mt-1">{hint}</p>}
    </div>
  )
}

export function Badge({ n, tone = 'tom' }: { n: number; tone?: 'tom' | 'herb' }) {
  if (!n) return null
  return <span className={`inline-grid place-items-center min-w-5 h-5 px-1.5 rounded-full text-xs text-white ms-1.5 ${tone === 'tom' ? 'bg-tom' : 'bg-herb'}`}>{n}</span>
}

export function Loading() {
  const { t } = useLang()
  return <div className="py-20 text-center text-mut">{t('بيحمّل…', 'Loading…')}</div>
}

export function DishPhoto({ path, className = '' }: { path: string | null; className?: string }) {
  const url = mediaUrl(path)
  return url ? <img src={url} alt="" className={`ph ${className}`} loading="lazy" /> : <div className={`ph ${className}`} />
}
