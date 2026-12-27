import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { useLang } from '../lib/i18n'
import { api, errorText } from '../lib/api'
import { useLive, useStaff } from '../hooks/data'
import { HOME } from '../components/Shell'
import { Avatar, Loading } from '../components/ui'
import type { Role, StaffPublic } from '../lib/types'

/** one sign-in for everyone: pick yourself, type the PIN, land on your own app */
export default function StaffLogin() {
  const { t, nm, lang } = useLang()
  const staff = useStaff()
  const live = useLive()
  const qc = useQueryClient()
  const [who, setWho] = useState<StaffPublic | null>(null)
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(false)
  // first sign-in: the person types a new PIN, then types it again
  const [first, setFirst] = useState<string | null>(null)
  const signedIn = live.data?.snap.me.real_staff_id ? live.data.snap.me.real_role : null
  // already signed in on this device: straight to their own app
  if (signedIn) { location.replace(HOME[signedIn as Role]); return <Loading /> }
  if (staff.isLoading || live.isLoading) return <Loading />
  const role = (r: Role) => ({ owner: t('صاحب المطعم', 'Owner'), supervisor: t('مشرف التجربة', 'Demo supervisor'), chef: t('طباخ', 'Chef'), waiter: t('ويتر', 'Waiter'), cashier: t('كاشير', 'Cashier'), driver: t('طيار دليفري', 'Rider') }[r])

  const min = who?.role === 'owner' ? 6 : 4
  const submit = async (p: string) => {
    if (!who || p.length < min) return
    if (who.needs_pin && first == null) { setFirst(p); setPin(''); return }
    if (who.needs_pin && first !== p) { setFirst(null); setPin(''); toast.error(t('الرقمين مش زي بعض، ابدأ تاني', 'The two PINs differ; start again')); return }
    setBusy(true)
    try {
      const r = who.needs_pin ? await api.setFirstPin(who.id, p) : await api.login(who.id, p)
      if (!r.ok) { setPin(''); toast.error(t(`الـ PIN غلط، فاضل ${(r as { attempts_left?: number }).attempts_left} محاولات`, `Wrong PIN, ${(r as { attempts_left?: number }).attempts_left} tries left`)); return }
      await qc.invalidateQueries()
      location.href = HOME[r.role as Role]
    } catch (e) { setPin(''); setFirst(null); toast.error(errorText(e, lang)); await qc.invalidateQueries({ queryKey: ['staff'] }) } finally { setBusy(false) }
  }
  const press = (d: string) => { const p = (pin + d).slice(0, 8); setPin(p); if (p.length === 8) submit(p) }
  const reset = () => { setWho(null); setPin(''); setFirst(null) }
  // people the owner lets in without a PIN: one tap
  const enter = async (p: StaffPublic) => {
    setBusy(true)
    try { const r = await api.login(p.id, ''); await qc.invalidateQueries(); location.href = HOME[r.role as Role] }
    catch (e) { toast.error(errorText(e, lang)) } finally { setBusy(false) }
  }

  if (!who) return (
    <div>
      <h1 className="text-[40px] mb-4">{t('مين بيدخل؟', 'Who is signing in?')}</h1>
      <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))' }}>
        {staff.data?.filter((p) => p.active).map((p) => (
          <button key={p.id} onClick={() => (p.pin_required === false ? enter(p) : setWho(p))} disabled={busy} className="card grid justify-items-center gap-1.5 hover:border-herb">
            <Avatar person={p} size={72} /><b>{nm(p)}</b><span className="text-xs text-mut">{role(p.role)}</span>
            {p.needs_pin && <span className="pill bg-sun/30 text-xs">{t('أول دخول', 'First sign-in')}</span>}
            {p.pin_required === false && <span className="pill bg-herb-soft text-xs">{t('من غير PIN', 'No PIN')}</span>}
          </button>
        ))}
      </div>
    </div>
  )

  return (
    <div className="max-w-xs mx-auto grid gap-4 justify-items-center">
      <Avatar person={who} size={84} />
      <h1 className="text-3xl">{nm(who)}</h1>
      {who.needs_pin && <p className="text-center">
        <b>{first == null ? t('أول مرة تدخل: اختار PIN ليك', 'First sign-in: choose your PIN') : t('اكتب نفس الـ PIN تاني للتأكيد', 'Type the same PIN again')}</b>
        <span className="block text-xs text-mut">{t(`من ${min} لـ 8 أرقام، ومتقولهوش لحد`, `${min} to 8 digits; keep it to yourself`)}</span></p>}
      <div className="flex gap-2 h-6" dir="ltr" aria-label={t('الأرقام المكتوبة', 'Digits entered')}>
        {Array.from({ length: Math.max(4, pin.length) }).map((_, i) => <i key={i} className={`w-3.5 h-3.5 rounded-full ${i < pin.length ? 'bg-ink' : 'bg-line'}`} />)}
      </div>
      <div className="grid grid-cols-3 gap-3 w-full" dir="ltr">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => <button key={d} className="btn h-16 text-2xl" disabled={busy} onClick={() => press(d)}>{d}</button>)}
        <button className="btn h-16" onClick={() => setPin(pin.slice(0, -1))} aria-label={t('امسح', 'Delete')}>⌫</button>
        <button className="btn h-16 text-2xl" disabled={busy} onClick={() => press('0')}>0</button>
        <button className="btn btn-pri h-16" disabled={busy || pin.length < min} onClick={() => submit(pin)}>{who.needs_pin && first == null ? t('التالي', 'Next') : t('دخول', 'Enter')}</button>
      </div>
      <button className="text-mut underline underline-offset-4" onClick={reset}>{t('مش أنا', 'Not me')}</button>
    </div>
  )
}
