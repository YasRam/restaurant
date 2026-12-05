import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { useLang } from '../lib/i18n'
import { api, errorText } from '../lib/api'
import { supabase } from '../lib/supabase'
import { ago, money, initial } from '../lib/format'
import { useLive, useMenu, useNow, useStaff } from '../hooks/data'
import { HandCard } from '../components/HandCard'
import { stepOf } from '../components/Shell'
import { Avatar, Badge, DishPhoto, Loading, Seg, Sheet } from '../components/ui'
import type { CartLine, Menu, Session, Snapshot } from '../lib/types'

interface DiningTable { id: number; label: number; seats: number; area_ar: string; area_en: string; code: string; active: boolean }
const REASON: Record<string, [string, string]> = { help: ['محتاج مساعدة', 'Needs help'], order: ['عايز يطلب', 'Wants to order'], water: ['مياه ومناديل', 'Water & napkins'], bill: ['الحساب', 'The bill'] }

export function useTables() {
  return useQuery({
    queryKey: ['tables'],
    queryFn: async () => {
      const { data, error } = await supabase.from('dining_tables').select('*').order('label')
      if (error) throw error
      return data as DiningTable[]
    },
  })
}

export default function Floor() {
  const { t, nm, lang } = useLang()
  const live = useLive()
  const menu = useMenu()
  const tables = useTables()
  const staff = useStaff()
  const qc = useQueryClient()
  const now = useNow(live.data?.offset ?? 0, 15000)
  const [open, setOpen] = useState<number | null>(null)
  const snap = live.data?.snap
  if (!snap || !menu.data) return <Loading />
  const m = menu.data
  const me = snap.me.staff_id!
  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    try { await fn(); if (ok) toast.success(ok); await qc.invalidateQueries({ queryKey: ['live'] }) } catch (e) { toast.error(errorText(e, lang)) }
  }
  const dineIds = new Set(snap.sessions.filter((s) => s.kind === 'dine').map((s) => s.id))
  const tableOf = (sid: string) => snap.sessions.find((s) => s.id === sid)?.table_label
  const calls = [...snap.calls].sort((a, b) => (a.status === 'open' ? 0 : 1) - (b.status === 'open' ? 0 : 1) || a.created_at.localeCompare(b.created_at))
  const ready = snap.items.filter((i) => i.status === 'ready' && dineIds.has(i.session_id))
  const cash = snap.payments.filter((p) => p.status === 'pending' && dineIds.has(p.session_id))
  const takes = snap.sessions.filter((s) => s.kind === 'takeaway' && stepOf(snap, s.id) >= 0).sort((a, b) => stepOf(snap, b.id) - stepOf(snap, a.id))

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <h1 className="text-[40px]">{t('الصالة', 'Floor')}</h1>
        <div className="card flex items-center gap-3 py-2"><span className="label">{t('كاش معاك (دين عليك)', 'Cash on you (owed)')}</span><span className="font-display text-3xl text-tom num">{money(snap.debts[me] ?? 0, lang)}</span></div>
      </div>
      <div className="board">
        <section className="col"><h2 className="text-2xl flex justify-between">{t('النداءات', 'Calls')}<Badge n={calls.filter((c) => c.status === 'open').length} /></h2>
          {calls.length ? calls.map((c) => {
            const w = staff.data?.find((p) => p.id === c.waiter_id)
            const tb = tables.data?.find((x) => x.label === tableOf(c.session_id))
            return (
              <article key={c.id} className={`ticket ${c.status === 'open' ? 'ticket-hot' : ''}`}>
                <div className="flex justify-between items-baseline"><span className="font-display text-[26px] leading-none">{t('ترابيزة ', 'Table ')}{tableOf(c.session_id)}</span><span className="text-xs text-mut">{ago(c.created_at, now, lang)}</span></div>
                <div><b>{t(...REASON[c.reason])}</b> <span className="text-xs text-mut">{snap.guests.find((g) => g.id === c.guest_id)?.name}</span></div>
                {c.status === 'ack' && w && <div className="flex items-center gap-1.5 text-xs text-mut"><Avatar person={w} size={22} />{nm(w)} {t('رايح', 'on it')}</div>}
                <div className="flex flex-wrap gap-2">
                  {c.status === 'open' && <button className="btn btn-sm btn-pri" onClick={() => run(() => api.ackCall(c.id))}>{t('أنا رايح', 'On my way')}</button>}
                  <button className="btn btn-sm" onClick={() => run(() => api.doneCall(c.id))}>{t('تم', 'Done')}</button>
                  {c.reason === 'bill' && tb && <button className="btn btn-sm" onClick={() => setOpen(tb.id)}>{t('افتح الحساب', 'Open bill')}</button>}
                </div>
              </article>
            )
          }) : <p className="text-sm text-mut">{t('مفيش نداءات', 'No calls')}</p>}
        </section>
        <section className="col"><h2 className="text-2xl flex justify-between">{t('جاهز للتقديم', 'Ready to serve')}<Badge n={ready.length} /></h2>
          {ready.length ? ready.map((o) => (
            <article key={o.id} className="ticket">
              <div className="flex justify-between items-baseline"><span className="font-display text-[26px] leading-none">{t('ترابيزة ', 'Table ')}{tableOf(o.session_id)}</span><span className="text-xs text-mut">{ago(o.ready_at, now, lang)}</span></div>
              <div><b>{o.qty}× {nm(m.byId[o.item_id])}</b> <span className="text-xs text-mut">{t('لـ', 'for')} {snap.guests.find((g) => g.id === o.guest_id)?.name}</span></div>
              <button className="btn btn-sm btn-pri" onClick={() => run(() => api.serve(o.id))}>{t('اتقدّم', 'Served')}</button>
            </article>
          )) : <p className="text-sm text-mut">—</p>}
        </section>
        <section className="col"><h2 className="text-2xl flex justify-between">{t('كاش مستني تحصيل', 'Cash to collect')}<Badge n={cash.length} /></h2>
          {cash.length ? cash.map((p) => {
            const g = snap.guests.find((x) => x.id === p.guest_id)
            return (
              <article key={p.id} className="ticket ticket-hot">
                <div className="flex justify-between items-baseline"><span className="font-display text-[26px] leading-none">{t('ترابيزة ', 'Table ')}{tableOf(p.session_id)}</span><b className="num">{money(p.amount, lang)}</b></div>
                <div className="text-xs text-mut">{g ? g.name : t('الحساب كله', 'Whole bill')}</div>
                <button className="btn btn-sm btn-pri" onClick={() => run(() => api.collectCash(p.session_id, p.guest_id), t('اتسجل على حسابك', 'Recorded on your cash'))}>{t('استلمت الكاش', 'Collected')}</button>
              </article>
            )
          }) : <p className="text-sm text-mut">—</p>}
        </section>
        <section className="col"><h2 className="text-2xl flex justify-between">{t('تيك أواي', 'Takeaway')}<Badge n={takes.filter((s) => stepOf(snap, s.id) === 2).length} /></h2>
          {takes.length ? takes.map((s) => <HandCard key={s.id} s={s} snap={snap} menu={m} now={now} run={run} as="waiter" />) : <p className="text-sm text-mut">—</p>}
        </section>
      </div>

      <section className="mt-8"><h2 className="text-[26px] mb-3">{t('الترابيزات', 'Tables')}</h2>
        <div className="grid gap-2.5" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(124px, 1fr))' }}>
          {tables.data?.filter((x) => x.active).map((tb) => {
            const s = snap.sessions.find((x) => x.table_id === tb.id && x.kind === 'dine')
            const call = s && snap.calls.some((c) => c.session_id === s.id && c.status === 'open')
            const bill = s && (s.bill_requested || snap.payments.some((p) => p.session_id === s.id && p.status === 'pending'))
            const cls = !s ? 'border-line' : call ? 'border-tom bg-tom-soft' : bill ? 'border-sun bg-sun/15' : 'border-herb'
            return (
              <button key={tb.id} onClick={() => setOpen(tb.id)} className={`border-2 rounded-2xl p-3 min-h-[104px] text-start grid content-start gap-0.5 bg-white ${cls}`}>
                <b className="font-display font-normal text-3xl leading-none">{tb.label}</b>
                <span className="text-xs text-mut">{lang === 'en' ? tb.area_en : tb.area_ar} · {tb.seats} {t('كراسي', 'seats')}</span>
                <span className="text-sm">{s ? <>{snap.guests.filter((g) => g.session_id === s.id).length} {t('أشخاص', 'guests')} · {ago(s.opened_at, now, lang)}</> : t('فاضية', 'Free')}</span>
                {s?.fully_paid ? <span className="pill bg-herb-soft text-herb">{t('مدفوع، اقفلها', 'Paid, close it')}</span> : call ? <span className="pill bg-tom text-white">{t('بتنادي', 'Calling')}</span> : bill ? <span className="pill bg-sun/40">{t('طالبين الحساب', 'Wants bill')}</span> : null}
              </button>
            )
          })}
        </div>
      </section>
      {open != null && <TableSheet tableId={open} tables={tables.data ?? []} snap={snap} menu={m} onClose={() => setOpen(null)} run={run} />}
    </div>
  )
}

function TableSheet({ tableId, tables, snap, menu, onClose, run }: {
  tableId: number; tables: DiningTable[]; snap: Snapshot; menu: Menu; onClose: () => void; run: (fn: () => Promise<unknown>, ok?: string) => Promise<void>
}) {
  const { t, nm, lang } = useLang()
  const [ordering, setOrdering] = useState(false)
  const tb = tables.find((x) => x.id === tableId)
  const s = snap.sessions.find((x) => x.table_id === tableId && x.kind === 'dine')
  const title = `${t('ترابيزة ', 'Table ')}${tb?.label ?? ''}`
  if (!s) return (
    <Sheet open onClose={onClose} title={title}>
      <p className="text-mut mb-4">{t('الترابيزة فاضية. لو زبون قعد من غير ما يمسح الكود افتحها له.', 'Free. Open it for a guest who did not scan.')}</p>
      <button className="btn btn-pri w-full" onClick={() => run(() => api.openWalkin(tableId), t('الترابيزة اتفتحت', 'Table opened'))}>{t('افتح الترابيزة', 'Open table')}</button>
    </Sheet>
  )
  if (ordering) return <WaiterOrder s={s} snap={snap} menu={menu} title={title} onClose={() => setOrdering(false)} run={run} />
  const guests = snap.guests.filter((g) => g.session_id === s.id)
  const its = snap.items.filter((i) => i.session_id === s.id && i.status !== 'cancelled')
  const pays = snap.payments.filter((p) => p.session_id === s.id)
  const paidFor = (g: string | null) => pays.find((p) => p.status === 'paid' && (p.guest_id == null || p.guest_id === g))
  const rows: [string | null, string, number][] = s.split_mode === 'together'
    ? [[null, t('الحساب كله', 'Whole bill'), s.bill.total]]
    : guests.map((g) => [g.id, g.name, s.bill.guests[g.id]?.share ?? 0])
  return (
    <Sheet open onClose={onClose} title={title}>
      <div className="flex flex-wrap gap-2 mb-3">{guests.map((g) => (
        <span key={g.id} className="inline-flex items-center gap-1.5 bg-soft border border-line rounded-full ps-1 pe-3 py-0.5 text-sm">
          <i className="w-6 h-6 rounded-full bg-herb text-white grid place-items-center not-italic font-bold text-xs">{initial(g.name)}</i>{g.name}</span>))}</div>
      <button className="btn btn-pri w-full" onClick={() => setOrdering(true)}>{t('اطلب للترابيزة', 'Order for this table')}</button>
      <div className="card mt-3">{its.length ? its.map((i) => (
        <div key={i.id} className="flex justify-between gap-2 py-1"><span>{i.qty}× {nm(menu.byId[i.item_id])} <span className="text-xs text-mut">{guests.find((g) => g.id === i.guest_id)?.name}</span></span>
          <span className={`pill ${i.status === 'ready' ? 'bg-tom text-white' : i.status === 'served' ? 'bg-soft text-mut' : 'bg-sun/30'}`}>{({ queued: t('مستني', 'Waiting'), cooking: t('بيتحضّر', 'Cooking'), ready: t('جاهز', 'Ready'), served: t('اتقدّم', 'Served'), cancelled: '' } as const)[i.status]}</span></div>
      )) : <p className="text-sm text-mut">{t('مفيش طلبات', 'No orders')}</p>}</div>
      {its.length > 0 && (
        <div className="card mt-3 grid gap-3">
          <div className="flex flex-wrap justify-between items-center gap-2"><b>{t('الحساب', 'Bill')}</b>
            <Seg value={s.split_mode} onChange={(v) => run(() => api.billOptions(s.id, v, s.tax_split))} options={[['together', t('مجمّع', 'One bill')], ['each', t('كل واحد', 'Each')]]} /></div>
          {s.split_mode === 'each' && <div className="flex flex-wrap justify-between items-center gap-2"><span className="text-xs text-mut">{t('الضريبة والخدمة', 'Tax & service')}</span>
            <Seg value={s.tax_split} onChange={(v) => run(() => api.billOptions(s.id, s.split_mode, v))} options={[['by_order', t('حسب الطلبات', 'By order')], ['equal', t('بالتساوي', 'Equally')]]} /></div>}
          <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 text-sm">
            <span className="text-mut">{t('المجموع', 'Subtotal')}</span><span className="num text-mut">{money(s.bill.subtotal, lang)}</span>
            <span className="text-mut">{t('ضريبة وخدمة', 'VAT + service')}</span><span className="num text-mut">{money(s.bill.vat + s.bill.service, lang)}</span>
            <span className="font-display text-2xl">{t('الإجمالي', 'Total')}</span><span className="font-display text-2xl num">{money(s.bill.total, lang)}</span>
          </div>
          <table className="w-full text-sm"><tbody>{rows.map(([g, name, amt]) => {
            const p = paidFor(g)
            return <tr key={g ?? 'all'} className="border-t border-line"><td className="py-2">{name}</td><td className="text-end num">{money(amt, lang)}</td>
              <td className="ps-2">{amt < 0.01 ? '—' : p ? <span className="pill bg-herb-soft text-herb">{t('دفع', 'Paid')} · {p.method === 'cash' ? t('كاش', 'cash') : t('أونلاين', 'online')}</span> : <span className="pill bg-soft text-mut">{t('لسه', 'Unpaid')}</span>}</td>
              <td className="text-end">{amt > 0.009 && !p && <button className="btn btn-sm" onClick={() => run(() => api.collectCash(s.id, g), t('اتسجل على حسابك', 'Recorded on your cash'))}>{t('حصّلت كاش', 'Got cash')}</button>}</td></tr>
          })}</tbody></table>
          <p className="text-xs text-mut">{t('أي كاش تحصّله بيتسجل دين عليك لحد ما تسلّمه لصاحب المطعم.', 'Cash you collect is recorded as owed by you until you hand it to the owner.')}</p>
          <button className="btn btn-acc" disabled={!s.fully_paid} onClick={() => run(async () => { await api.closeSession(s.id); onClose() }, t('الترابيزة اتقفلت', 'Table closed'))}>
            {s.fully_paid ? t('اقفل الترابيزة', 'Close table') : t('لسه في فلوس مش مدفوعة', 'Unpaid balance left')}</button>
        </div>
      )}
    </Sheet>
  )
}

function WaiterOrder({ s, snap, menu, title, onClose, run }: { s: Session; snap: Snapshot; menu: Menu; title: string; onClose: () => void; run: (fn: () => Promise<unknown>, ok?: string) => Promise<void> }) {
  const { t, nm, lang } = useLang()
  const guests = snap.guests.filter((g) => g.session_id === s.id)
  const [who, setWho] = useState<string>(guests[0]?.id ?? '__new')
  const [newName, setNewName] = useState('')
  const [qty, setQty] = useState<Record<string, number>>({})
  const [note, setNote] = useState('')
  const lines: CartLine[] = Object.entries(qty).filter(([, n]) => n > 0).map(([id, n]) => ({
    key: id, item_id: id, qty: n, modifier_ids: [], removed_ids: [], note, share_with: [], course: 3,
  }))
  return (
    <Sheet open onClose={onClose} title={`${t('طلب لـ', 'Order for ')}${title}`}>
      <label className="grid gap-1.5"><span className="label">{t('لمين؟', 'For whom?')}</span>
        <select className="input" value={who} onChange={(e) => setWho(e.target.value)}>
          {guests.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
          <option value="__new">{t('ضيف جديد…', 'New guest…')}</option>
        </select></label>
      {who === '__new' && <label className="grid gap-1.5 mt-2"><span className="label">{t('اسم الضيف', 'Guest name')}</span><input className="input" maxLength={40} value={newName} onChange={(e) => setNewName(e.target.value)} /></label>}
      {menu.categories.filter((c) => c.active).map((c) => (
        <div key={c.id}><p className="label mt-4">{nm(c)}</p>
          {menu.items.filter((i) => i.category_id === c.id && i.active).map((i) => (
            <div key={i.id} className={`flex items-center gap-3 py-2 border-b border-line ${i.available ? '' : 'opacity-50'}`}>
              <DishPhoto path={i.photo_path} className="!w-14" />
              <span className="flex-1">{nm(i)}<br /><span className="text-xs text-mut num">{money(i.price, lang)}{!i.available && ` · ${t('خلص', 'sold out')}`}</span></span>
              <span className="inline-flex items-center border-[1.5px] border-line rounded-xl">
                <button className="w-10 h-10 text-xl" disabled={!i.available} onClick={() => setQty({ ...qty, [i.id]: Math.max(0, (qty[i.id] ?? 0) - 1) })} aria-label="-">−</button>
                <b className="min-w-7 text-center num">{qty[i.id] ?? 0}</b>
                <button className="w-10 h-10 text-xl" disabled={!i.available} onClick={() => setQty({ ...qty, [i.id]: (qty[i.id] ?? 0) + 1 })} aria-label="+">+</button>
              </span>
            </div>
          ))}
        </div>
      ))}
      <label className="grid gap-1.5 mt-3"><span className="label">{t('ملاحظة', 'Note')}</span><input className="input" maxLength={120} value={note} onChange={(e) => setNote(e.target.value)} /></label>
      <button className="btn btn-pri w-full mt-4" disabled={!lines.length}
        onClick={() => run(async () => { await api.waiterOrder(s.id, who === '__new' ? null : who, who === '__new' ? newName : null, lines); onClose() }, t('الطلب وصل المطبخ', 'Sent to the kitchen'))}>
        {t('ابعت للمطبخ', 'Send to kitchen')}</button>
    </Sheet>
  )
}
