import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { useLang } from '../lib/i18n'
import { ApiError, errorText } from '../lib/api'
import { money } from '../lib/format'
import { saveProfile, sendPhoneCode, signInGoogle, signOut, useAccount, useMyOrders, verifyPhoneCode, type Address } from '../lib/account'
import { useMenu } from '../hooks/data'
import { MapPicker } from '../components/MapPicker'
import { Loading } from '../components/ui'

export default function Account() {
  const { t, nm, lang } = useLang()
  const acc = useAccount()
  const orders = useMyOrders()
  const menu = useMenu()
  const qc = useQueryClient()
  const [phone, setPhone] = useState('')
  const [code, setCode] = useState('')
  const [otpType, setOtpType] = useState<'phone_change' | 'sms' | null>(null)
  const [busy, setBusy] = useState(false)
  const [mapFor, setMapFor] = useState<number | null>(null)
  const [form, setForm] = useState({ name: '', phone: '', addresses: [] as Address[] })
  useEffect(() => {
    if (acc.data) setForm({ name: acc.data.profile.name ?? '', phone: acc.data.profile.phone ?? acc.data.phone ?? '', addresses: acc.data.profile.addresses ?? [] })
  }, [acc.data])
  if (acc.isLoading || !menu.data) return <Loading />
  const a = acc.data!
  const kindName = (k: string) => (k === 'dine' ? t('في المطعم', 'Dine in') : k === 'takeaway' ? t('تيك أواي', 'Takeaway') : t('ديليفري', 'Delivery'))
  const act = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true)
    try { await fn(); if (ok) toast.success(ok); await qc.invalidateQueries() }
    catch (e) { toast.error(e instanceof ApiError || !(e instanceof Error) ? errorText(e, lang) : `${t('ماعرفناش نكمل: ', 'Could not continue: ')}${e.message}`) }
    finally { setBusy(false) }
  }

  return (
    <div className="grid gap-5 max-w-2xl mx-auto">
      <h1 className="text-[40px]">{t('حسابي', 'My account')}</h1>

      {a.anonymous ? (
        <div className="card grid gap-3">
          <h2 className="text-2xl">{t('سجّل عشان نحفظ بياناتك', 'Sign in to keep your details')}</h2>
          <p className="text-sm text-mut">{t('اسمك وموبايلك وعناوينك وأوردراتك القديمة هيفضلوا معاك على أي موبايل. لو مش عايز، تقدر تطلب عادي من غير حساب.', 'Your name, phone, addresses and past orders follow you to any phone. Or keep ordering without an account.')}</p>
          <button className="btn btn-pri" disabled={busy} onClick={() => act(signInGoogle)}>{t('ادخل بجوجل', 'Continue with Google')}</button>
          <div className="grid gap-2 border-t border-line pt-3">
            <label className="grid gap-1.5"><span className="label">{t('أو برقم الموبايل', 'Or with your mobile number')}</span>
              <input className="input" dir="ltr" inputMode="tel" autoComplete="tel" placeholder="01x xxxx xxxx" value={phone} onChange={(e) => setPhone(e.target.value)} disabled={!!otpType} /></label>
            {!otpType ? (
              <button className="btn" disabled={busy || phone.replace(/\D/g, '').length < 10} onClick={() => act(async () => setOtpType(await sendPhoneCode(phone)), t('بعتنالك كود في رسالة', 'We sent you a code'))}>{t('ابعتلي كود', 'Send me a code')}</button>
            ) : (
              <>
                <label className="grid gap-1.5"><span className="label">{t('الكود اللي وصلك', 'The code you got')}</span>
                  <input className="input" dir="ltr" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} /></label>
                <div className="flex gap-2">
                  <button className="btn btn-pri flex-1" disabled={busy || code.length < 6} onClick={() => act(async () => { await verifyPhoneCode(phone, code, otpType); setOtpType(null); setCode('') }, t('اتسجلت', 'Signed in'))}>{t('تأكيد', 'Confirm')}</button>
                  <button className="btn" onClick={() => { setOtpType(null); setCode('') }}>{t('غيّر الرقم', 'Change number')}</button>
                </div>
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="card grid gap-3">
          <div className="flex justify-between items-center gap-2"><h2 className="text-2xl">{t('بياناتي', 'My details')}</h2>
            <span className="text-xs text-mut" dir="ltr">{a.email ?? a.phone}</span></div>
          <label className="grid gap-1.5"><span className="label">{t('الاسم', 'Name')}</span><input className="input" maxLength={40} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          <label className="grid gap-1.5"><span className="label">{t('الموبايل', 'Mobile')}</span><input className="input" dir="ltr" inputMode="tel" maxLength={20} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></label>
          <span className="label">{t('عناويني', 'My addresses')}</span>
          {form.addresses.map((ad, i) => (
            <div key={i} className="grid gap-2 sm:grid-cols-[8em_minmax(0,1fr)_auto] items-center border-b border-line pb-2">
              <input className="input" placeholder={t('البيت', 'Home')} value={ad.label} onChange={(e) => setForm({ ...form, addresses: form.addresses.map((x, j) => j === i ? { ...x, label: e.target.value } : x) })} />
              <input className="input" placeholder={t('العنوان بالتفصيل', 'Full address')} value={ad.address} onChange={(e) => setForm({ ...form, addresses: form.addresses.map((x, j) => j === i ? { ...x, address: e.target.value } : x) })} />
              <div className="flex gap-2">
                <button className={`btn btn-sm ${ad.lat != null ? '' : 'btn-acc'}`} onClick={() => setMapFor(mapFor === i ? null : i)}>{ad.lat != null ? t('📍 المكان', '📍 Spot') : t('📍 حدد المكان', '📍 Set spot')}</button>
                <button className="btn btn-sm" aria-label={t('امسح', 'Remove')} onClick={() => { setMapFor(null); setForm({ ...form, addresses: form.addresses.filter((_, j) => j !== i) }) }}>×</button>
              </div>
              {mapFor === i && <div className="sm:col-span-3"><MapPicker value={ad.lat != null && ad.lng != null ? { lat: ad.lat, lng: ad.lng } : null} height={220}
                home={menu.data.settings.restaurant_lat != null && menu.data.settings.restaurant_lng != null ? { lat: menu.data.settings.restaurant_lat, lng: menu.data.settings.restaurant_lng } : null}
                onChange={(pin) => setForm((f) => ({ ...f, addresses: f.addresses.map((x, j) => j === i ? { ...x, ...pin } : x) }))} /></div>}
            </div>
          ))}
          <button className="btn btn-sm justify-self-start" disabled={form.addresses.length >= 10} onClick={() => setForm({ ...form, addresses: [...form.addresses, { label: '', address: '', lat: null, lng: null }] })}>{t('+ عنوان', '+ Address')}</button>
          <div className="flex gap-2">
            <button className="btn btn-pri flex-1" disabled={busy} onClick={() => act(() => saveProfile({ ...form, addresses: form.addresses.filter((x) => x.address.trim()) }), t('اتحفظ', 'Saved'))}>{t('احفظ', 'Save')}</button>
            <button className="btn" disabled={busy} onClick={() => act(signOut)}>{t('خروج', 'Sign out')}</button>
          </div>
        </div>
      )}

      <section>
        <h2 className="text-[26px] mb-3">{t('أوردراتي', 'My orders')}</h2>
        {!orders.data?.length ? <p className="text-mut">{t('لسه مفيش أوردرات.', 'No orders yet.')}</p> : (
          <div className="grid gap-2.5">
            {orders.data.map((o) => (
              <div key={o.session_id} className="card grid gap-1">
                <div className="flex justify-between gap-2"><b>{kindName(o.kind)} {o.kind === 'dine' ? `· ${t('ترابيزة ', 'Table ')}${o.table_label}` : `#${o.order_no}`}</b><span className="num font-bold">{money(Number(o.total), lang)}</span></div>
                <span className="text-xs text-mut">{new Date(o.opened_at).toLocaleString(lang === 'en' ? 'en-GB' : 'ar-EG', { dateStyle: 'medium', timeStyle: 'short' })}</span>
                <span className="text-sm">{o.items.map((i) => `${i.qty}× ${nm(menu.data!.byId[i.item_id])}`).join(t('، ', ', ')) || t('من غير أصناف باسمك', 'No dishes under your name')}</span>
                <div className="flex gap-2">
                  {o.status === 'open' && <Link to={`/o/${o.session_id}`} className="btn btn-sm btn-pri">{t('افتح الأوردر', 'Open order')}</Link>}
                  {o.items.length > 0 && <Link to={`/rate/${o.guest_id}`} className="btn btn-sm">{t('⭐ قيّم', '⭐ Rate')}</Link>}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
