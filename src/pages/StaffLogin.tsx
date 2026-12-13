import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { useLang } from '../lib/i18n'
import { api, errorText } from '../lib/api'
import { useStaff } from '../hooks/data'
import { APP_ROLES, HOME, type AppKey } from '../components/Shell'
import { Avatar, Loading } from '../components/ui'
import type { Role, StaffPublic } from '../lib/types'

export default function StaffLogin({ app }: { app: AppKey }) {
  const { t, nm, lang } = useLang()
  const staff = useStaff()
  const qc = useQueryClient()
  const [who, setWho] = useState<StaffPublic | null>(null)
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(false)
  if (staff.isLoading) return <Loading />
  const role = (r: Role) => ({ owner: t('صاحب المطعم', 'Owner'), supervisor: t('مشرف التجربة', 'Demo supervisor'), chef: t('طباخ', 'Chef'), waiter: t('ويتر', 'Waiter'), cashier: t('كاشير', 'Cashier'), driver: t('طيار دليفري', 'Rider') }[r])

  const submit = async (p: string) => {
    if (!who || p.length < 4) return
    setBusy(true)
    try {
      const r = await api.login(who.id, p)
      if (!r.ok) { setPin(''); toast.error(t(`الـ PIN غلط، فاضل ${r.attempts_left} محاولات`, `Wrong PIN, ${r.attempts_left} tries left`)); return }
      await qc.invalidateQueries()
      // land on this app when the role belongs here, otherwise on the person's own app
      location.href = APP_ROLES[app].includes(r.role as Role) ? (app === 'owner' && r.role === 'supervisor' ? '/owner/view' : `/${app}/`) : HOME[r.role as Role]
    } catch (e) { setPin(''); toast.error(errorText(e, lang)) } finally { setBusy(false) }
  }
  const press = (d: string) => { const p = (pin + d).slice(0, 8); setPin(p); if (p.length === 8) submit(p) }

  if (!who) return (
    <div>
      <h1 className="text-[40px] mb-4">{t('مين بيدخل؟', 'Who is signing in?')}</h1>
      <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))' }}>
        {staff.data?.filter((p) => p.active && (APP_ROLES[app].includes(p.role) || p.role === 'supervisor')).map((p) => (
          <button key={p.id} onClick={() => setWho(p)} className="card grid justify-items-center gap-1.5 hover:border-herb">
            <Avatar person={p} size={72} /><b>{nm(p)}</b><span className="text-xs text-mut">{role(p.role)}</span>
          </button>
        ))}
      </div>
    </div>
  )

  return (
    <div className="max-w-xs mx-auto grid gap-4 justify-items-center">
      <Avatar person={who} size={84} />
      <h1 className="text-3xl">{nm(who)}</h1>
      <div className="flex gap-2 h-6" dir="ltr" aria-label={t('الأرقام المكتوبة', 'Digits entered')}>
        {Array.from({ length: Math.max(4, pin.length) }).map((_, i) => <i key={i} className={`w-3.5 h-3.5 rounded-full ${i < pin.length ? 'bg-ink' : 'bg-line'}`} />)}
      </div>
      <div className="grid grid-cols-3 gap-3 w-full" dir="ltr">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => <button key={d} className="btn h-16 text-2xl" disabled={busy} onClick={() => press(d)}>{d}</button>)}
        <button className="btn h-16" onClick={() => setPin(pin.slice(0, -1))} aria-label={t('امسح', 'Delete')}>⌫</button>
        <button className="btn h-16 text-2xl" disabled={busy} onClick={() => press('0')}>0</button>
        <button className="btn btn-pri h-16" disabled={busy || pin.length < 4} onClick={() => submit(pin)}>{t('دخول', 'Enter')}</button>
      </div>
      <button className="text-mut underline underline-offset-4" onClick={() => { setWho(null); setPin('') }}>{t('مش أنا', 'Not me')}</button>
    </div>
  )
}
