import { useLang } from '../lib/i18n'
import { api } from '../lib/api'
import { money } from '../lib/format'
import { Seg } from './ui'
import type { Session, Snapshot } from '../lib/types'

/** a dine-in table's bill for staff: split options, who paid, cash collection and closing */
export function BillPanel({ s, snap, canCollect, run, onClosed }: {
  s: Session; snap: Snapshot; canCollect: boolean
  run: (fn: () => Promise<unknown>, ok?: string) => Promise<void>; onClosed?: () => void
}) {
  const { t, lang } = useLang()
  const guests = snap.guests.filter((g) => g.session_id === s.id)
  const pays = snap.payments.filter((p) => p.session_id === s.id)
  const paidFor = (g: string | null) => pays.find((p) => p.status === 'paid' && (p.guest_id == null || p.guest_id === g))
  const pendingFor = (g: string | null) => pays.find((p) => p.status === 'pending' && (p.guest_id === g || p.guest_id == null))
  const parts = s.split_parts
  const paidParts = s.parts_paid ?? []
  const openParts = parts ? parts - paidParts.length : 0
  const left = Math.max(0, Math.round((s.bill.total - s.paid_total) * 100) / 100)
  const partDue = openParts > 0 ? Math.round(left / openParts * 100) / 100 : 0
  const mode = parts ? 'parts' : s.split_mode
  const rows: [string | null, string, number][] = s.split_mode === 'together'
    ? [[null, t('الحساب كله', 'Whole bill'), s.bill.total]]
    : guests.map((g) => [g.id, g.name, s.bill.guests[g.id]?.share ?? 0])
  const handler = snap.cash_handler === 'cashier' ? t('الكاشير', 'the cashier') : t('الويتر', 'the waiter')
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap justify-between items-center gap-2"><b>{t('الحساب', 'Bill')}</b>
        <Seg value={mode} onChange={(v) => run(() => v === 'parts' ? api.setSplitParts(s.id, Math.max(2, guests.length)) : api.billOptions(s.id, v, s.tax_split))}
          options={[['together', t('مجمّع', 'One bill')], ['each', t('كل واحد', 'Each')], ['parts', t('على عدد', 'Into parts')]]} /></div>
      {parts && <div className="flex flex-wrap justify-between items-center gap-2"><span className="text-sm">{t('قسّم الشيك على', 'Split the check into')}</span>
        <span className="inline-flex items-center border-[1.5px] border-line rounded-xl">
          <button className="w-10 h-10 text-xl" disabled={parts <= Math.max(2, paidParts.length + 1)} onClick={() => run(() => api.setSplitParts(s.id, parts - 1))} aria-label="-">−</button>
          <b className="min-w-8 text-center num">{parts}</b>
          <button className="w-10 h-10 text-xl" disabled={parts >= 30} onClick={() => run(() => api.setSplitParts(s.id, parts + 1))} aria-label="+">+</button>
        </span></div>}
      {s.split_mode === 'each' && <div className="flex flex-wrap justify-between items-center gap-2"><span className="text-xs text-mut">{t('الضريبة والخدمة', 'Tax & service')}</span>
        <Seg value={s.tax_split} onChange={(v) => run(() => api.billOptions(s.id, s.split_mode, v))} options={[['by_order', t('حسب الطلبات', 'By order')], ['equal', t('بالتساوي', 'Equally')]]} /></div>}
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 text-sm">
        <span className="text-mut">{t('المجموع', 'Subtotal')}</span><span className="num text-mut">{money(s.bill.subtotal, lang)}</span>
        <span className="text-mut">{t('ضريبة وخدمة', 'VAT + service')}</span><span className="num text-mut">{money(s.bill.vat + s.bill.service, lang)}</span>
        <span className="font-display text-2xl">{t('الإجمالي', 'Total')}</span><span className="font-display text-2xl num">{money(s.bill.total, lang)}</span>
      </div>
      {parts ? <table className="w-full text-sm"><tbody>{Array.from({ length: parts }, (_, i) => i + 1).map((n) => {
        const paid = paidParts.includes(n)
        return <tr key={n} className="border-t border-line"><td className="py-2">{t('جزء ', 'Part ')}<span className="num">{n}</span></td>
          <td className="text-end num">{paid ? '' : money(partDue, lang)}</td>
          <td className="ps-2">{paid ? <span className="pill bg-herb-soft text-herb">{t('دفع', 'Paid')}</span> : <span className="pill bg-soft text-mut">{t('لسه', 'Unpaid')}</span>}</td>
          <td className="text-end">{canCollect && !paid && partDue > 0 && <button className="btn btn-sm" onClick={() => run(() => api.collectPart(s.id, n), t('اتسجل على حسابك', 'Recorded on your cash'))}>{t('حصّلت كاش', 'Got cash')}</button>}</td></tr>
      })}</tbody></table> : <table className="w-full text-sm"><tbody>{rows.map(([g, name, amt]) => {
        const p = paidFor(g)
        return <tr key={g ?? 'all'} className="border-t border-line"><td className="py-2">{name}</td><td className="text-end num">{money(amt, lang)}</td>
          <td className="ps-2">{amt < 0.01 ? '—' : p ? <span className="pill bg-herb-soft text-herb">{t('دفع', 'Paid')} · {p.method === 'cash' ? t('كاش', 'cash') : t('أونلاين', 'online')}</span>
            : pendingFor(g) ? <span className="pill bg-sun/30">{t('كاش مستني', 'Cash pending')}</span> : <span className="pill bg-soft text-mut">{t('لسه', 'Unpaid')}</span>}</td>
          <td className="text-end">{canCollect && amt > 0.009 && !p && <button className="btn btn-sm" onClick={() => run(() => api.collectCash(s.id, g), t('اتسجل على حسابك', 'Recorded on your cash'))}>{t('حصّلت كاش', 'Got cash')}</button>}</td></tr>
      })}</tbody></table>}
      <p className="text-xs text-mut">{canCollect
        ? t('أي كاش تحصّله بيتسجل دين عليك لحد ما تسلّمه.', 'Cash you collect is recorded as owed by you until you hand it over.')
        : `${t('الكاش بيحصّله ', 'Cash is collected by ')}${handler}.`}</p>
      <button className="btn btn-acc" disabled={!s.fully_paid} onClick={() => run(async () => { await api.closeSession(s.id); onClosed?.() }, t('الترابيزة اتقفلت', 'Table closed'))}>
        {s.fully_paid ? t('اقفل الترابيزة', 'Close table') : t('لسه في فلوس مش مدفوعة', 'Unpaid balance left')}</button>
    </div>
  )
}
