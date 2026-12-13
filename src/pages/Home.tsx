import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { useLang } from '../lib/i18n'
import { api, errorText } from '../lib/api'
import { money } from '../lib/format'
import { useMenu } from '../hooks/data'
import { useAccount } from '../lib/account'
import { Seg } from '../components/ui'

const WHEN: [number, string, string][] = [[0, 'أقرب وقت', 'As soon as possible'], [30, 'بعد نص ساعة', 'In 30 minutes'], [60, 'بعد ساعة', 'In 1 hour']]

export default function Home() {
  const { t, nm, lang } = useLang()
  const nav = useNavigate()
  const menu = useMenu()
  const [ch, setCh] = useState<'dine' | 'takeaway' | 'delivery'>('dine')
  const [code, setCode] = useState('')
  const [f, setF] = useState({ name: '', phone: '', address: '', zone: 0, when: 0 })
  const [busy, setBusy] = useState(false)
  const zones = menu.data?.zones.filter((z) => z.active) ?? []
  const acc = useAccount()
  const saved = acc.data?.profile
  // a signed-in customer starts with their saved name, phone and first address
  useEffect(() => {
    if (!saved) return
    const first = saved.addresses?.[0]
    setF((x) => ({ ...x, name: x.name || saved.name || '', phone: x.phone || saved.phone || '',
      address: x.address || first?.address || '', zone: x.zone || first?.zone_id || 0 }))
  }, [saved])

  const start = async () => {
    setBusy(true)
    try {
      const r = await api.startOrder(ch as 'takeaway' | 'delivery', f.name, f.phone, ch === 'delivery' ? f.address : null,
        ch === 'delivery' ? (f.zone || zones[0]?.id) : null, ch === 'takeaway' ? f.when : 0)
      nav(`/o/${r.session_id}`)
    } catch (e) { toast.error(errorText(e, lang)) } finally { setBusy(false) }
  }

  return (
    <div className="max-w-xl mx-auto">
      <div className="mb-5"><Seg value={ch} onChange={setCh} options={[['dine', t('في المطعم', 'Dine in')], ['takeaway', t('تيك أواي', 'Takeaway')], ['delivery', t('ديليفري', 'Delivery')]]} /></div>
      {ch === 'dine' ? (
        <>
          <h1 className="text-[40px] mb-2">{t('امسح الكود اللي على الترابيزة', 'Scan the code on your table')}</h1>
          <p className="text-mut mb-5">{t('افتح كاميرا الموبايل ووجّهها على الـ QR اللي على الترابيزة، والمنيو هتفتح لوحدها.', 'Point your phone camera at the QR on the table and the menu opens.')}</p>
          <form className="card grid gap-3" onSubmit={(e) => { e.preventDefault(); const c = code.trim().split('/').pop(); if (c) nav(`/t/${c}`) }}>
            <label className="grid gap-1.5"><span className="label">{t('أو اكتب الكود المكتوب تحت الـ QR', 'Or type the code printed under the QR')}</span>
              <input className="input" dir="ltr" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" /></label>
            <button className="btn btn-pri" disabled={!code.trim()}>{t('افتح الترابيزة', 'Open table')}</button>
          </form>
        </>
      ) : (
        <>
          <h1 className="text-[40px] mb-2">{ch === 'takeaway' ? t('اطلب واستلم من المطعم', 'Order ahead, pick it up') : t('اطلب ويوصلك لحد البيت', 'Order to your door')}</h1>
          <p className="text-mut mb-5">{ch === 'takeaway' ? t('ابعت طلبك دلوقتي وهنقولك أول ما يجهز.', 'Send your order and we will tell you when it is ready.') : t('رسوم التوصيل حسب المسافة، ومفيش خدمة على الديليفري.', 'Delivery fee depends on distance. No service charge.')}</p>
          <form className="card grid gap-3" onSubmit={(e) => { e.preventDefault(); start() }}>
            <label className="grid gap-1.5"><span className="label">{t('الاسم', 'Name')}</span>
              <input className="input" required maxLength={40} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoComplete="name" /></label>
            <label className="grid gap-1.5"><span className="label">{t('الموبايل', 'Mobile')}</span>
              <input className="input" required dir="ltr" inputMode="tel" maxLength={16} value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} autoComplete="tel" placeholder="01x xxxx xxxx" /></label>
            {ch === 'delivery' ? (
              <>
                {(saved?.addresses?.length ?? 0) > 0 && (
                  <div className="flex flex-wrap gap-2">{saved!.addresses!.map((ad, i) => (
                    <button key={i} type="button" className={`btn btn-sm ${f.address === ad.address ? 'btn-pri' : ''}`}
                      onClick={() => setF({ ...f, address: ad.address, zone: ad.zone_id ?? f.zone })}>{ad.label || ad.address.slice(0, 18)}</button>
                  ))}</div>
                )}
                <label className="grid gap-1.5"><span className="label">{t('العنوان بالتفصيل', 'Full address')}</span>
                  <input className="input" required maxLength={160} value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} autoComplete="street-address" placeholder={t('الشارع، رقم العمارة، الدور، الشقة', 'Street, building, floor, flat')} /></label>
                <label className="grid gap-1.5"><span className="label">{t('المسافة من المطعم', 'Distance from us')}</span>
                  <select className="input" value={f.zone || zones[0]?.id || 0} onChange={(e) => setF({ ...f, zone: +e.target.value })}>
                    {zones.map((z) => <option key={z.id} value={z.id}>{nm(z)} · {money(z.fee, lang)}</option>)}
                  </select></label>
              </>
            ) : (
              <label className="grid gap-1.5"><span className="label">{t('هتستلم إمتى؟', 'When will you pick up?')}</span>
                <select className="input" value={f.when} onChange={(e) => setF({ ...f, when: +e.target.value })}>
                  {WHEN.map(([v, a, b]) => <option key={v} value={v}>{t(a, b)}</option>)}
                </select></label>
            )}
            <button className="btn btn-pri" disabled={busy}>{t('ابدأ الطلب', 'Start order')}</button>
          </form>
        </>
      )}
      <p className="text-center mt-10"><Link to="/staff" className="text-mut underline underline-offset-4">{t('دخول العاملين', 'Staff sign in')}</Link></p>
    </div>
  )
}
