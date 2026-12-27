import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { useLang } from '../lib/i18n'
import { api, errorText } from '../lib/api'
import { useMenu, useStaff } from '../hooks/data'
import { Avatar, DishPhoto, Loading, Stars } from '../components/ui'
import type { Role } from '../lib/types'

/** the guest rates each dish and the people who served them; they can come back and change it */
export default function Rate() {
  const { guestId = '' } = useParams()
  const { t, nm, lang } = useLang()
  const menu = useMenu()
  const staff = useStaff()
  const qc = useQueryClient()
  const sheet = useQuery({ queryKey: ['rating-sheet', guestId], queryFn: () => api.ratingSheet(guestId), retry: false })
  const [food, setFood] = useState<Record<string, number>>({})
  const [ppl, setPpl] = useState<Record<string, number>>({})
  const [others, setOthers] = useState(false)
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (sheet.data) { setFood(sheet.data.food); setPpl(sheet.data.staff) } }, [sheet.data])

  if (sheet.error) return <div className="card max-w-md mx-auto text-center grid gap-3"><p>{errorText(sheet.error, lang)}</p><Link to="/" className="btn">{t('الرئيسية', 'Home')}</Link></div>
  if (!sheet.data || !menu.data || !staff.data) return <Loading />
  const sh = sheet.data
  const roleName = (r: Role) => ({ chef: t('طباخ', 'Chef'), waiter: t('ويتر', 'Waiter'), cashier: t('كاشير', 'Cashier'), driver: t('طيار دليفري', 'Rider'), owner: '', supervisor: '' }[r])
  const rateable = staff.data.filter((p) => p.active && sh.rate_roles.includes(p.role))
  const served = rateable.filter((p) => sh.served_by.includes(p.id))
  const rest = rateable.filter((p) => !sh.served_by.includes(p.id))
  const dishes = sh.items.filter((id) => menu.data!.byId[id])
  const title = sh.session.kind === 'dine' ? `${t('ترابيزة ', 'Table ')}${sh.session.table_label}` : `${sh.session.kind === 'delivery' ? t('ديليفري', 'Delivery') : t('تيك أواي', 'Takeaway')} #${sh.session.order_no}`
  const already = Object.keys(sh.food).length + Object.keys(sh.staff).length > 0

  const send = async () => {
    if (!Object.keys(food).length && !Object.keys(ppl).length) return toast(t('اختار نجوم الأول', 'Pick some stars first'))
    setBusy(true)
    try { await api.rate(guestId, food, ppl); setSent(true); await qc.invalidateQueries({ queryKey: ['rating-sheet', guestId] }); toast.success(t('شكراً على تقييمك', 'Thanks for rating')) }
    catch (e) { toast.error(errorText(e, lang)) } finally { setBusy(false) }
  }

  const person = (p: (typeof rateable)[number], mark: boolean) => (
    <div key={p.id} className={`rounded-2xl bg-soft p-3 grid justify-items-center text-center gap-1 border-2 ${mark ? 'border-herb' : 'border-transparent'}`}>
      <Avatar person={p} size={64} /><b>{nm(p)}</b>
      <span className="text-xs text-mut">{roleName(p.role)}{mark && ` · ${t('خدمك', 'served you')}`}</span>
      <Stars value={ppl[p.id] ?? 0} onChange={(n) => setPpl({ ...ppl, [p.id]: n })} label={nm(p)} />
    </div>
  )

  return (
    <div className="max-w-2xl mx-auto grid gap-5">
      <div>
        <h1 className="text-[40px]">{t('قيّم تجربتك', 'Rate your visit')}</h1>
        <p className="text-mut">{title} · {new Date(sh.session.opened_at).toLocaleDateString(lang === 'en' ? 'en-GB' : 'ar-EG', { dateStyle: 'medium' })}
          {already && ` · ${t('قيّمت قبل كده، وتقدر تغيّر', 'You rated before; you can change it')}`}</p>
      </div>

      <section className="card grid gap-2">
        <h2 className="text-2xl">{t('الأكل', 'The food')}</h2>
        {dishes.length ? dishes.map((id) => (
          <div key={id} className="flex items-center gap-3 border-b border-line last:border-0 py-1.5">
            <DishPhoto path={menu.data!.byId[id].photo_path} className="!w-14" />
            <span className="flex-1">{nm(menu.data!.byId[id])}</span>
            <Stars value={food[id] ?? 0} onChange={(n) => setFood({ ...food, [id]: n })} label={nm(menu.data!.byId[id])} />
          </div>
        )) : <p className="text-sm text-mut">{t('مفيش أطباق باسمك في الأوردر ده', 'No dishes under your name in this order')}</p>}
      </section>

      {rateable.length > 0 && (
        <section className="card grid gap-3">
          <h2 className="text-2xl">{t('مين خدمك؟', 'Who served you?')}</h2>
          {served.length > 0 && <div className="grid gap-2.5" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))' }}>{served.map((p) => person(p, true))}</div>}
          {rest.length > 0 && (served.length && !others
            ? <button className="btn btn-sm justify-self-start" onClick={() => setOthers(true)}>{t('حد تاني خدمك؟', 'Someone else served you?')}</button>
            : <div className="grid gap-2.5" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))' }}>{rest.map((p) => person(p, false))}</div>)}
        </section>
      )}

      <button className="btn btn-pri" disabled={busy} onClick={send}>{already || sent ? t('حدّث التقييم', 'Update rating') : t('ابعت التقييم', 'Send rating')}</button>
      {sent && <p className="text-center text-herb font-semibold">{t('وصلنا تقييمك، شكراً ❤️', 'Got your rating, thank you ❤️')}</p>}
      <Link to="/" className="btn">{t('طلب جديد', 'New order')}</Link>
    </div>
  )
}
