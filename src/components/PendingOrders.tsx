import { useLang } from '../lib/i18n'
import { api } from '../lib/api'
import { ago, money } from '../lib/format'
import { whatsapp } from './HandCard'
import { Badge } from './ui'
import type { Menu, Snapshot } from '../lib/types'

/** takeaway and delivery orders waiting for someone to call the customer and confirm */
export function PendingOrders({ snap, menu, now, run }: { snap: Snapshot; menu: Menu; now: number; run: (fn: () => Promise<unknown>, ok?: string) => Promise<void> }) {
  const { t, nm, lang } = useLang()
  const list = snap.sessions.filter((s) => s.kind !== 'dine' && !s.confirmed_at && snap.items.some((i) => i.session_id === s.id && i.status !== 'cancelled'))
  return (
    <section data-tour="confirm" className="col"><h2 className="text-2xl flex justify-between">{t('أوردرات محتاجة تأكيد', 'To confirm')}<Badge n={list.length} /></h2>
      {list.length ? list.map((s) => {
        const its = snap.items.filter((i) => i.session_id === s.id && i.status !== 'cancelled')
        return (
          <article key={s.id} className="ticket ticket-hot">
            <div className="flex justify-between items-baseline">
              <span className="font-display text-[24px] leading-none">{s.kind === 'delivery' ? t('ديليفري #', 'Delivery #') : t('تيك أواي #', 'Takeaway #')}{s.order_no}</span>
              <span className="text-xs text-mut">{ago(s.opened_at, now, lang)}</span>
            </div>
            <div className="text-sm"><b>{s.customer_name}</b> · <span className="num" dir="ltr">{s.customer_phone}</span></div>
            {s.address && <div className="text-sm">{s.address}</div>}
            <div className="text-xs text-mut">{its.map((i) => `${i.qty}× ${nm(menu.byId[i.item_id])}`).join('، ')} · <b className="num">{money(s.bill.total, lang)}</b></div>
            {s.customer_phone && <div className="flex gap-2">
              <a className="btn btn-sm" href={`tel:${s.customer_phone}`}>{t('اتصال', 'Call')}</a>
              <a className="btn btn-sm" target="_blank" rel="noreferrer" href={whatsapp(s.customer_phone, t(`أهلاً ${s.customer_name}، بنأكد أوردرك رقم ${s.order_no}.`, `Hi ${s.customer_name}, confirming your order #${s.order_no}.`))}>{t('واتساب', 'WhatsApp')}</a>
            </div>}
            <div className="flex flex-wrap gap-2">
              <button className="btn btn-sm btn-pri" onClick={() => run(() => api.confirmOrder(s.id), t('اتبعت للمطبخ', 'Sent to the kitchen'))}>{t('اتأكد، ابعته للمطبخ', 'Confirmed, send to kitchen')}</button>
              <button className="btn btn-sm" onClick={() => run(() => api.rejectOrder(s.id, false), t('الأوردر اتلغى', 'Order cancelled'))}>{t('إلغاء', 'Cancel')}</button>
              <button className="btn btn-sm btn-acc" onClick={() => run(() => api.rejectOrder(s.id, true, 'fake order'), t('اتلغى والرقم اتحظر', 'Cancelled and number blocked'))}>{t('وهمي: إلغاء وحظر الرقم', 'Fake: cancel and block')}</button>
            </div>
          </article>
        )
      }) : <p className="text-sm text-mut">—</p>}
    </section>
  )
}
