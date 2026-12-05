import { useLang } from '../lib/i18n'
import { api } from '../lib/api'
import { ago, money, minutes } from '../lib/format'
import { estimate } from '../lib/kitchen'
import { useStaff } from '../hooks/data'
import { stepOf } from './Shell'
import { Avatar } from './ui'
import type { Menu, Session, Snapshot } from '../lib/types'

/** a takeaway or delivery order as the waiter or rider sees it */
export function HandCard({ s, snap, menu, now, run, as }: {
  s: Session; snap: Snapshot; menu: Menu; now: number; as: 'waiter' | 'driver'
  run: (fn: () => Promise<unknown>, ok?: string) => Promise<void>
}) {
  const { t, nm, lang } = useLang()
  const staff = useStaff()
  const step = stepOf(snap, s.id)
  const its = snap.items.filter((i) => i.session_id === s.id && i.status !== 'cancelled')
  const done = its.filter((i) => i.status === 'ready' || i.status === 'served').length
  const left = Math.max(0, ...its.map((i) => estimate(i, menu.byId[i.item_id], snap, now)))
  const paid = s.fully_paid
  const mine = s.rider_id && s.rider_id === snap.me.staff_id
  const rider = staff.data?.find((p) => p.id === s.rider_id)
  const due = s.bill.total - snap.payments.filter((p) => p.session_id === s.id && p.status === 'paid').reduce((a, p) => a + p.amount, 0)
  return (
    <article className={`ticket ${step === 2 || mine ? 'ticket-hot' : ''}`}>
      <div className="flex justify-between items-baseline">
        <span className="font-display text-[26px] leading-none">{s.kind === 'delivery' ? t('ديليفري #', 'Delivery #') : t('تيك أواي #', 'Takeaway #')}{s.order_no}</span>
        <span className="text-xs text-mut">{ago(s.out_at ?? s.opened_at, now, lang)}</span>
      </div>
      <div className="text-sm"><b>{s.customer_name}</b> · <a className="num underline" dir="ltr" href={`tel:${s.customer_phone}`}>{s.customer_phone}</a></div>
      {s.kind === 'delivery' && <div className="text-sm">{s.address} <span className="text-xs text-mut">· {nm(menu.zones.find((z) => z.id === s.zone_id))}</span></div>}
      {s.kind === 'takeaway' && s.pickup_offset > 0 && <div className="text-xs text-mut">{t('الاستلام بعد ', 'Pickup in ')}{minutes(s.pickup_offset, lang)} {t('من الطلب', 'from ordering')}</div>}
      <div className="text-xs text-mut">{its.map((i) => `${i.qty}× ${nm(menu.byId[i.item_id])}`).join('، ')}</div>
      <div className="flex justify-between items-center text-sm gap-2">
        <span>{step < 2 ? <>{t('في المطبخ ', 'In kitchen ')}<span className="num">{done}/{its.length} · ~{minutes(Math.ceil(left), lang)}</span></>
          : step === 2 ? <span className="pill bg-tom text-white">{t('جاهز', 'Ready')}</span> : <span className="pill bg-herb-soft text-herb">{t('في الطريق', 'On the way')}</span>}</span>
        <span className="num"><b>{money(s.bill.total, lang)}</b> {paid ? <span className="pill bg-herb-soft text-herb">{t('مدفوع', 'Paid')}</span> : <span className="pill bg-sun/30">{t('كاش', 'Cash')}</span>}</span>
      </div>
      {as === 'waiter' && s.kind === 'takeaway' && step === 2 && (
        <button className="btn btn-pri btn-sm" onClick={() => run(() => api.handover(s.id), t('اتسلّم', 'Handed over'))}>
          {paid ? t('اتسلّم للعميل', 'Handed to customer') : `${t('حصّلت ', 'Collected ')}${money(due, lang)}${t(' واتسلّم', ' and handed over')}`}</button>
      )}
      {as === 'driver' && s.kind === 'delivery' && step === 2 && (
        <button className="btn btn-pri btn-sm" onClick={() => run(() => api.riderPickup(s.id), t('بالتوفيق، العنوان عندك', 'Safe ride'))}>{t('استلمته وخارج', 'Picked up, heading out')}</button>
      )}
      {as === 'driver' && mine && (
        <button className="btn btn-acc btn-sm" onClick={() => run(() => api.handover(s.id), t('اتسلّم', 'Delivered'))}>
          {paid ? t('وصل للعميل', 'Delivered') : `${t('حصّلت ', 'Collected ')}${money(due, lang)}${t(' ووصل', ' and delivered')}`}</button>
      )}
      {s.rider_id && !mine && rider && <div className="flex items-center gap-1.5 text-xs text-mut"><Avatar person={rider} size={22} />{nm(rider)}</div>}
    </article>
  )
}
