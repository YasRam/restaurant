import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { useLang } from '../lib/i18n'
import { api, errorText } from '../lib/api'
import { ago, money } from '../lib/format'
import { useLive, useMenu, useNow, useStaff } from '../hooks/data'
import { BillPanel } from '../components/BillPanel'
import { CashQueue } from '../components/CashQueue'
import { PendingOrders } from '../components/PendingOrders'
import { HandCard } from '../components/HandCard'
import { stepOf } from '../components/Shell'
import { Avatar, Badge, Loading, Sheet } from '../components/ui'

export default function Cashier() {
  const { t, nm, lang } = useLang()
  const live = useLive()
  const menu = useMenu()
  const staff = useStaff()
  const qc = useQueryClient()
  const now = useNow(live.data?.offset ?? 0, 15000)
  const [open, setOpen] = useState<string | null>(null)
  const snap = live.data?.snap
  if (!snap || !menu.data) return <Loading />
  const me = snap.me.staff_id!
  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    try { await fn(); if (ok) toast.success(ok); await qc.invalidateQueries({ queryKey: ['live'] }) } catch (e) { toast.error(errorText(e, lang)) }
  }
  if (snap.cash_handler !== 'cashier' && snap.me.role !== 'owner') {
    return <div className="card max-w-md mx-auto text-center mt-10"><h1 className="text-3xl mb-2">{t('الكاش مع الويترز دلوقتي', 'Waiters collect cash right now')}</h1>
      <p className="text-mut">{t('صاحب المطعم يقدر يحوّل التحصيل للكاشير من الإعدادات.', 'The owner can switch collection to the cashier in Settings.')}</p></div>
  }
  const dine = snap.sessions.filter((s) => s.kind === 'dine')
  const wanting = dine.filter((s) => s.bill_requested || s.fully_paid || snap.payments.some((p) => p.session_id === s.id && p.status === 'pending'))
  const otherOpen = dine.filter((s) => !wanting.includes(s) && s.bill.total > 0)
  const takes = snap.sessions.filter((s) => s.kind === 'takeaway' && s.confirmed_at && stepOf(snap, s.id) >= 0).sort((a, b) => stepOf(snap, b.id) - stepOf(snap, a.id))
  const riders = (staff.data ?? []).filter((p) => p.role === 'driver' && (snap.debts[p.id] ?? 0) > 0)
  const current = dine.find((s) => s.id === open)

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <h1 className="text-[40px]">{t('الكاشير', 'Cashier')}</h1>
        <div className="card flex items-center gap-3 py-2"><span className="label">{t('الكاش معاك (دين عليك)', 'Cash on you (owed)')}</span><span className="font-display text-3xl text-tom num">{money(snap.debts[me] ?? 0, lang)}</span></div>
      </div>
      <div className="board">
        <section data-tour="c-bill" className="col"><h2 className="text-2xl flex justify-between">{t('طالبين الحساب', 'Asking for the bill')}<Badge n={wanting.length} /></h2>
          {wanting.length ? wanting.map((s) => (
            <article key={s.id} className={`ticket ${s.fully_paid ? '' : 'ticket-hot'}`}>
              <div className="flex justify-between items-baseline"><span className="font-display text-[26px] leading-none">{t('ترابيزة ', 'Table ')}{s.table_label}</span><span className="text-xs text-mut">{ago(s.opened_at, now, lang)}</span></div>
              <div className="flex justify-between text-sm"><span>{snap.guests.filter((g) => g.session_id === s.id).length} {t('أشخاص', 'guests')}</span><b className="num">{money(s.bill.total, lang)}</b></div>
              {s.fully_paid && <span className="pill bg-herb-soft text-herb justify-self-start">{t('مدفوع، اقفلها', 'Paid, close it')}</span>}
              <button className="btn btn-sm btn-pri" onClick={() => setOpen(s.id)}>{t('افتح الحساب', 'Open bill')}</button>
            </article>
          )) : <p className="text-sm text-mut">—</p>}
        </section>
        <PendingOrders snap={snap} menu={menu.data!} now={now} run={run} />
        <CashQueue snap={snap} run={run} />
        <section data-tour="c-take" className="col"><h2 className="text-2xl flex justify-between">{t('تيك أواي', 'Takeaway')}<Badge n={takes.filter((s) => stepOf(snap, s.id) === 2).length} /></h2>
          {takes.length ? takes.map((s) => <HandCard key={s.id} s={s} snap={snap} menu={menu.data!} now={now} run={run} as="cashier" />) : <p className="text-sm text-mut">—</p>}
        </section>
        <section data-tour="c-riders" className="col"><h2 className="text-2xl">{t('كاش الطيارين', 'Riders’ cash')}</h2>
          {riders.length ? riders.map((p) => (
            <article key={p.id} className="ticket">
              <div className="flex items-center gap-2"><Avatar person={p} size={40} /><b>{nm(p)}</b><span className="ms-auto font-display text-2xl text-tom num">{money(snap.debts[p.id], lang)}</span></div>
              <button className="btn btn-sm btn-pri" onClick={() => run(() => api.settle(p.id), t('اتسجل عليك', 'Now on your cash'))}>{t('استلمت منه', 'Received')}</button>
            </article>
          )) : <p className="text-sm text-mut">{t('مفيش كاش مع الطيارين', 'No cash with riders')}</p>}
        </section>
      </div>
      {otherOpen.length > 0 && (
        <section data-tour="c-tables" className="mt-8"><h2 className="text-[26px] mb-3">{t('ترابيزات مفتوحة', 'Open tables')}</h2>
          <div className="flex flex-wrap gap-2">{otherOpen.map((s) => (
            <button key={s.id} className="btn" onClick={() => setOpen(s.id)}>{t('ترابيزة ', 'Table ')}{s.table_label} · <span className="num">{money(s.bill.total, lang)}</span></button>
          ))}</div>
        </section>
      )}
      {current && (
        <Sheet open onClose={() => setOpen(null)} title={`${t('ترابيزة ', 'Table ')}${current.table_label}`}>
          <BillPanel s={current} snap={snap} canCollect run={run} onClosed={() => setOpen(null)} />
        </Sheet>
      )}
    </div>
  )
}
