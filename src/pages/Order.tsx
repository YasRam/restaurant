import { useMemo, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { useLang } from '../lib/i18n'
import { api, errorText } from '../lib/api'
import { money, minutes, initial } from '../lib/format'
import { estimate, progress } from '../lib/kitchen'
import { useCart, useLive, useMenu, useNow, useStaff } from '../hooks/data'
import { stepOf } from '../components/Shell'
import { DishSheet, MenuBrowser, lineText } from '../components/MenuBrowser'
import { Avatar, Bar, DishPhoto, Empty, Loading, Seg, Sheet, Stars, StatusPill } from '../components/ui'
import type { Guest, KitchenMessage, Menu, MenuItem, Session, Snapshot } from '../lib/types'

type Tab = 'menu' | 'orders' | 'bill'

export default function Order() {
  const { id = '' } = useParams()
  const [sp] = useSearchParams()
  const { t, lang } = useLang()
  const live = useLive()
  const menu = useMenu()
  const qc = useQueryClient()
  const cart = useCart(id)
  const [tab, setTab] = useState<Tab>('menu')
  const [pick, setPick] = useState<MenuItem | null>(null)
  const [cartOpen, setCartOpen] = useState(false)
  const [callOpen, setCallOpen] = useState(false)
  const now = useNow(live.data?.offset ?? 0)

  if (live.isLoading || menu.isLoading) return <Loading />
  const snap = live.data?.snap
  const m = menu.data
  const s = snap?.sessions.find((x) => x.id === id)
  if (!snap || !m || !s) return <Empty title={t('الأوردر ده مش موجود أو اتقفل', 'This order is closed or not found')} hint={t('ارجع للصفحة الأولى وابدأ من جديد.', 'Go back and start again.')} />

  const canImpersonate = snap.me.real_role === 'owner' || snap.me.real_role === 'supervisor'
  const guests = snap.guests.filter((g) => g.session_id === s.id)
  const asId = sp.get('as')
  const me = (canImpersonate && asId ? guests.find((g) => g.id === asId) : undefined) ?? guests.find((g) => g.mine)
  if (!me) return <Empty title={t('إنت مش على الترابيزة دي', 'You are not at this table')} hint={t('امسح الكود من على الترابيزة.', 'Scan the code on the table.')} />

  const refresh = () => qc.invalidateQueries({ queryKey: ['live'] })
  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    try { await fn(); if (ok) toast.success(ok); await refresh() } catch (e) { toast.error(errorText(e, lang)) }
  }

  if (s.status !== 'open') return <Thanks s={s} me={me} snap={snap} menu={m} />

  const pending = snap.messages.filter((x) => x.session_id === s.id && x.answer == null)
  const dine = s.kind === 'dine'
  const cartTotal = cart.lines.reduce((a, l) => {
    const it = m.byId[l.item_id]
    return a + ((it?.price ?? 0) + (it?.modifiers.filter((x) => l.modifier_ids.includes(x.id)).reduce((b, x) => b + x.price, 0) ?? 0)) * l.qty
  }, 0)

  return (
    <div>
      {canImpersonate && asId && <p className="mb-3 rounded-xl bg-sunk text-[#ffe7b0] px-3 py-2 text-sm">{t('إنت شايف الشاشة دي كأنك ', 'You are viewing this as ')}<b>{me.name}</b>. <a className="underline" href="/owner/view">{t('رجوع للزباين', 'Back to customers')}</a></p>}
      <Header s={s} guests={guests} me={me} snap={snap} now={now} menu={m} />
      <div className="mt-3"><Seg value={tab} onChange={setTab} options={[
        ['menu', t('المنيو', 'Menu')],
        ['orders', <span key="o">{dine ? t('طلبات الترابيزة', 'Table orders') : t('طلبي', 'My order')}{pending.length > 0 && <span className="inline-grid place-items-center min-w-5 h-5 px-1.5 rounded-full text-xs text-white bg-tom ms-1.5">{pending.length}</span>}</span>],
        ['bill', dine ? t('الحساب', 'Bill') : t('الدفع', 'Payment')],
      ]} /></div>
      {tab !== 'orders' && pending.length > 0 && <div className="grid gap-2 mt-3">{pending.map((x) => <MessageCard key={x.id} m={x} snap={snap} menu={m} onAnswer={(i) => run(() => api.answer(me.id, x.id, i))} />)}</div>}

      {tab === 'menu' && <MenuBrowser menu={m} onPick={setPick} />}
      {tab === 'orders' && <Orders s={s} snap={snap} menu={m} guests={guests} me={me} now={now} onAnswer={(mid, i) => run(() => api.answer(me.id, mid, i))} />}
      {tab === 'bill' && <BillTab s={s} snap={snap} menu={m} guests={guests} me={me} run={run} />}

      <DishSheet item={pick} menu={m} others={guests.filter((g) => g.id !== me.id)} onClose={() => setPick(null)}
        onAdd={(l) => { cart.add(l); setPick(null); toast(t('اتضاف للسلة', 'Added to cart')) }} />

      {tab === 'menu' && cart.lines.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 p-4 pb-[max(16px,env(safe-area-inset-bottom))] bg-gradient-to-t from-white via-white/95 to-transparent z-30">
          <button className="btn btn-pri w-full max-w-xl mx-auto flex justify-between min-h-[56px] text-lg" onClick={() => setCartOpen(true)}>
            <span>{t('السلة', 'Cart')} · {cart.lines.reduce((a, l) => a + l.qty, 0)}</span><span className="num">{money(cartTotal, lang)}</span>
          </button>
        </div>
      )}
      <CartSheet open={cartOpen} onClose={() => setCartOpen(false)} s={s} menu={m} guests={guests} cart={cart} total={cartTotal}
        onSend={(mode, note) => run(async () => { await api.placeOrder(me.id, note ? cart.lines.map((l) => ({ ...l, note: [l.note, note].filter(Boolean).join(' · ') })) : cart.lines, mode); cart.clear(); setCartOpen(false); setTab('orders') }, t('الطلب وصل المطبخ', 'Sent to the kitchen'))} />

      {dine && <button className="btn btn-acc fixed bottom-24 end-4 z-20 rounded-full shadow-lg" onClick={() => setCallOpen(true)}>{t('نادي الويتر', 'Call waiter')}</button>}
      <Sheet open={callOpen} onClose={() => setCallOpen(false)} title={t('محتاج إيه؟', 'What do you need?')}>
        <div className="grid gap-2">
          {([['help', 'محتاج مساعدة', 'Need help'], ['order', 'عايز أطلب من الويتر', 'Order with a waiter'], ['water', 'مياه ومناديل', 'Water & napkins'], ['bill', 'الحساب', 'The bill']] as const).map(([k, a, b]) => (
            <button key={k} className="btn" onClick={() => { setCallOpen(false); run(() => api.callWaiter(me.id, k), t('الويتر جاي', 'A waiter is coming')) }}>{t(a, b)}</button>
          ))}
        </div>
      </Sheet>
    </div>
  )
}

function Header({ s, guests, me, snap, now, menu }: { s: Session; guests: Guest[]; me: Guest; snap: Snapshot; now: number; menu: Menu }) {
  const { t, nm, lang } = useLang()
  const staff = useStaff()
  if (s.kind === 'dine') {
    const calls = snap.calls.filter((c) => c.session_id === s.id)
    return (
      <div>
        <h1 className="text-[40px]">{t('ترابيزة ', 'Table ')}{s.table_label}</h1>
        <div className="flex flex-wrap items-center gap-2 mt-2">
          {guests.map((g) => (
            <span key={g.id} className={`inline-flex items-center gap-1.5 bg-soft border rounded-full ps-1 pe-3 py-0.5 text-sm ${g.id === me.id ? 'border-herb' : 'border-line'}`}>
              <i className="w-6 h-6 rounded-full bg-herb text-white grid place-items-center not-italic font-bold text-xs">{initial(g.name)}</i>
              {g.name}{g.id === me.id && <span className="text-mut text-xs">({t('إنت', 'you')})</span>}
            </span>
          ))}
          <span className="text-xs text-mut num">{guests.filter((g) => !g.by_staff).length}/{menu.settings.max_devices} {t('أجهزة', 'devices')}</span>
        </div>
        {calls.length > 0 && <div className="flex flex-wrap gap-2 mt-2">{calls.map((c) => {
          const w = staff.data?.find((p) => p.id === c.waiter_id)
          return <span key={c.id} className={`pill ${c.status === 'ack' ? 'bg-herb-soft text-herb' : 'bg-sun/30'}`}>
            {c.status === 'ack' && w ? `${nm(w)} ${t('جاي لكم', 'is coming')}` : t('النداء وصل للويتر', 'Waiter called')}</span>
        })}</div>}
      </div>
    )
  }
  const step = stepOf(snap, s.id)
  const its = snap.items.filter((i) => i.session_id === s.id && i.status !== 'cancelled')
  let left = Math.max(0, ...its.map((i) => estimate(i, menu.byId[i.item_id], snap, now)))
  if (s.kind === 'delivery') {
    const drive = s.drive_min ?? 15
    left += s.out_at ? Math.max(0, drive - (now - new Date(s.out_at).getTime()) / 60000) : drive
  }
  const rider = staff.data?.find((p) => p.id === s.rider_id)
  const steps = s.kind === 'delivery'
    ? [t('اتبعت للمطبخ', 'Sent'), t('بيتحضّر', 'Cooking'), t('جاهز', 'Ready'), t('مع الطيار', 'On the way'), t('وصل', 'Delivered')]
    : [t('اتبعت للمطبخ', 'Sent'), t('بيتحضّر', 'Cooking'), t('جاهز للاستلام', 'Ready for pickup'), t('اتسلّم', 'Picked up')]
  return (
    <div>
      <h1 className="text-[38px]">{s.kind === 'delivery' ? t('ديليفري #', 'Delivery #') : t('تيك أواي #', 'Takeaway #')}{s.order_no}</h1>
      <p className="text-sm text-mut">{s.customer_name} · <span className="num" dir="ltr">{s.customer_phone}</span>{s.address && <> · {s.address}</>}
        {s.pickup_offset > 0 && <> · {t('الاستلام بعد ', 'Pickup in ')}{minutes(s.pickup_offset, lang)}</>}</p>
      {step >= 0 && (
        <div className="card mt-3">
          <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0,1fr))` }}>
            {steps.map((x, i) => (
              <div key={i} className={`grid gap-1.5 text-center text-[13px] ${i < step ? 'text-ink' : i === step ? 'text-ink font-bold' : 'text-mut'}`}>
                <i className={`h-1.5 rounded-full ${i < step ? 'bg-herb' : i === step ? 'bg-sun' : 'bg-line'}`} />{x}
              </div>
            ))}
          </div>
          <div className="flex justify-between items-center mt-3 text-sm">
            <b>{s.kind === 'delivery' ? (s.rider_id ? t('الطيار في الطريق ليك', 'Your rider is on the way') : t('هيوصلك خلال', 'Arrives in'))
              : step === 2 ? t('الأوردر جاهز، تعالى استلمه', 'Ready to pick up') : t('هيبقى جاهز خلال', 'Ready in')}</b>
            {!(s.kind === 'takeaway' && step === 2) && <span className="num">~{minutes(Math.ceil(left), lang)}</span>}
          </div>
          {rider && <div className="flex items-center gap-2 mt-2 text-sm"><Avatar person={rider} size={34} /><b>{nm(rider)}</b></div>}
        </div>
      )}
    </div>
  )
}

function MessageCard({ m, snap, menu, onAnswer }: { m: KitchenMessage; snap: Snapshot; menu: Menu; onAnswer: (i: number) => void }) {
  const { t, nm } = useLang()
  const staff = useStaff()
  const chef = staff.data?.find((p) => p.id === m.chef_id)
  const oi = snap.items.find((i) => i.id === m.order_item_id)
  return (
    <div className="rounded-2xl border-[1.5px] border-sun bg-sun/15 p-3 grid gap-2">
      <div className="flex items-center gap-2"><Avatar person={chef} size={34} /><b>{chef ? nm(chef) : t('المطبخ', 'Kitchen')}</b>
        {oi && <span className="text-xs text-mut">{t('بخصوص ', 'about ')}{nm(menu.byId[oi.item_id])}</span>}</div>
      <p>{m.body}</p>
      <div className="flex flex-wrap gap-2">{m.options.map((o, i) => <button key={i} className={`btn btn-sm ${i ? '' : 'btn-pri'}`} onClick={() => onAnswer(i)}>{nm(o)}</button>)}</div>
    </div>
  )
}

function Orders({ s, snap, menu, guests, me, now, onAnswer }: { s: Session; snap: Snapshot; menu: Menu; guests: Guest[]; me: Guest; now: number; onAnswer: (mid: string, i: number) => void }) {
  const { t, nm, lang } = useLang()
  const staff = useStaff()
  const its = snap.items.filter((i) => i.session_id === s.id)
  const pending = snap.messages.filter((x) => x.session_id === s.id && x.answer == null)
  if (!its.length) return <div className="mt-4"><Empty title={t('لسه مفيش طلبات', 'No orders yet')} hint={t('اختار من المنيو وابعت الطلب للمطبخ.', 'Pick from the menu and send it.')} /></div>
  return (
    <div className="grid gap-3 mt-4">
      {pending.map((x) => <MessageCard key={x.id} m={x} snap={snap} menu={menu} onAnswer={(i) => onAnswer(x.id, i)} />)}
      {guests.map((g) => {
        const mine = its.filter((i) => i.guest_id === g.id)
        if (!mine.length) return null
        return (
          <div key={g.id} className="card">
            <div className="flex justify-between"><b>{g.name}{g.id === me.id && <span className="text-xs text-mut"> ({t('إنت', 'you')})</span>}</b><span className="text-xs text-mut">{mine.length} {t('صنف', 'items')}</span></div>
            {mine.map((oi) => {
              const it = menu.byId[oi.item_id]
              const p = progress(oi, it, now)
              const chef = staff.data?.find((x) => x.id === oi.chef_id)
              const sharedWith = snap.shares.filter((x) => x.order_item_id === oi.id).map((x) => guests.find((gg) => gg.id === x.guest_id)?.name).filter(Boolean)
              const stageText = oi.status === 'queued' ? `${t('مستني طباخ يبدأ · دوره ', 'Waiting for a chef · #')}${(snap.queue[oi.id] ?? 0) + 1}`
                : oi.status === 'cooking' ? `${nm(it?.stages[oi.stage_index])}${p.hold ? t(' · خلص وقتها، مستني الشيف ينقلها', ' · time up, chef will move it') : ''}`
                : oi.status === 'ready' ? (s.kind === 'dine' ? t('جاهز، الويتر جايبه', 'Ready, the waiter is bringing it') : t('جاهز وبيتغلّف', 'Ready and being packed'))
                : t('اتقدّم، بالهنا', 'Served, enjoy')
              return (
                <div key={oi.id} className="grid grid-cols-[64px_minmax(0,1fr)] gap-3 py-3 border-b border-line last:border-0">
                  <DishPhoto path={it?.photo_path ?? null} />
                  <div>
                    <div className="flex justify-between gap-2"><b>{oi.qty}× {nm(it)}</b><StatusPill s={oi.status} /></div>
                    {lineText(oi, it, nm, t)}
                    {sharedWith.length > 0 && <p className="text-xs text-mut">{t('متقسم مع ', 'Shared with ')}{sharedWith.join('، ')}</p>}
                    {oi.course_mode === 'courses' && <p className="text-xs text-mut">{t('بالترتيب: ', 'Course: ')}{[t('مشروبات', 'Drinks'), t('مقبلات', 'Starters'), t('أساسي', 'Mains'), t('حلو', 'Dessert')][oi.course - 1]}</p>}
                    <Bar pct={p.pct} />
                    <div className="flex justify-between text-xs text-mut mt-1"><span>{stageText}</span>
                      {(oi.status === 'queued' || oi.status === 'cooking') && <span className="num">{oi.status === 'queued' ? t('متوقع ~', 'ETA ~') : t('باقي ~', 'Left ~')}{minutes(Math.ceil(estimate(oi, it, snap, now)), lang)}</span>}</div>
                    {chef && <div className="flex items-center gap-1.5 text-xs text-mut mt-1"><Avatar person={chef} size={22} />{nm(chef)}</div>}
                  </div>
                </div>
              )
            })}
          </div>
        )
      })}
    </div>
  )
}

function CartSheet({ open, onClose, s, menu, guests, cart, total, onSend }: {
  open: boolean; onClose: () => void; s: Session; menu: Menu; guests: Guest[]; cart: ReturnType<typeof useCart>; total: number; onSend: (mode: 'together' | 'courses', note: string) => void
}) {
  const { t, nm, lang } = useLang()
  const [mode, setMode] = useState<'together' | 'courses'>('together')
  const [orderNote, setOrderNote] = useState('')
  const courses = [t('مشروبات', 'Drinks'), t('مقبلات', 'Starters'), t('أساسي', 'Mains'), t('حلو', 'Dessert')]
  return (
    <Sheet open={open} onClose={onClose} title={t('السلة', 'Your cart')}>
      {cart.lines.length === 0 ? <Empty title={t('السلة فاضية', 'Your cart is empty')} /> : cart.lines.map((l) => {
        const it = menu.byId[l.item_id]
        const unit = (it?.price ?? 0) + (it?.modifiers.filter((x) => l.modifier_ids.includes(x.id)).reduce((a, x) => a + x.price, 0) ?? 0)
        return (
          <div key={l.key} className="grid grid-cols-[64px_minmax(0,1fr)] gap-3 py-3 border-b border-line">
            <DishPhoto path={it?.photo_path ?? null} />
            <div>
              <div className="flex justify-between"><b>{l.qty}× {nm(it)}</b><span className="num">{money(unit * l.qty, lang)}</span></div>
              {lineText(l, it, nm, t)}
              {l.share_with.length > 0 && <p className="text-xs text-mut">{t('متقسم مع ', 'Shared with ')}{l.share_with.map((id) => guests.find((g) => g.id === id)?.name).join('، ')}</p>}
              <div className="flex gap-2 mt-2">
                {s.kind === 'dine' && mode === 'courses' && (
                  <select className="input !w-auto !min-h-[38px] text-sm" value={l.course} onChange={(e) => cart.update(l.key, { course: +e.target.value })} aria-label={t('الترتيب', 'Course')}>
                    {courses.map((c, i) => <option key={i} value={i + 1}>{i + 1}. {c}</option>)}
                  </select>
                )}
                <button className="btn btn-sm" onClick={() => cart.remove(l.key)}>{t('شيل', 'Remove')}</button>
              </div>
            </div>
          </div>
        )
      })}
      {s.kind === 'dine' && (
        <>
          <p className="label mt-4">{t('المطبخ يبدأ إزاي؟', 'How should the kitchen start?')}</p>
          <div className="my-2"><Seg value={mode} onChange={setMode} options={[['together', t('كله مع بعض', 'All together')], ['courses', t('بالترتيب', 'In courses')]]} /></div>
          <p className="text-xs text-mut">{mode === 'courses' ? t('رتّب كل صنف: المشروبات الأول وبعدين المقبلات وبعدين الأساسي والحلو.', 'Set a course for each item.') : t('الطباخ يبدأ في أي حاجة فاضي لها.', 'The chef starts whatever he is free for.')}</p>
        </>
      )}
      <label className="grid gap-1.5 mt-4"><span className="label">{t('ملاحظة على الأوردر كله', 'Note for the whole order')}</span>
        <input className="input" maxLength={80} value={orderNote} onChange={(e) => setOrderNote(e.target.value)} placeholder={t('مثلاً: عيد ميلاد، هاتوا شمعة', 'e.g. birthday, bring a candle')} /></label>
      <div className="flex justify-between items-center mt-4"><span className="text-sm text-mut">{t('الضريبة والخدمة بتتحسب في الحساب', 'Tax and service are added on the bill')}</span><b className="num">{money(total, lang)}</b></div>
      <button className="btn btn-pri w-full mt-3" disabled={!cart.lines.length} onClick={() => { onSend(mode, orderNote.trim()); setOrderNote('') }}>{t('ابعت للمطبخ', 'Send to kitchen')}</button>
    </Sheet>
  )
}

function BillTab({ s, snap, menu, guests, me, run }: { s: Session; snap: Snapshot; menu: Menu; guests: Guest[]; me: Guest; run: (fn: () => Promise<unknown>, ok?: string) => Promise<void> }) {
  const { t, nm, lang } = useLang()
  const [payOpen, setPayOpen] = useState(false)
  const b = s.bill
  const lines = snap.items.filter((i) => i.session_id === s.id && i.status !== 'cancelled')
  if (!lines.length) return <div className="mt-4"><Empty title={t('مفيش حساب لسه', 'Nothing to pay yet')} /></div>
  const pays = snap.payments.filter((p) => p.session_id === s.id)
  const paid = (g: string | null) => pays.find((p) => p.status === 'paid' && (p.guest_id == null || p.guest_id === g))
  const pend = (g: string | null) => pays.find((p) => p.status === 'pending' && (p.guest_id === g || p.guest_id == null))
  const whole = s.split_mode === 'together'
  const due = whole ? b.total - pays.filter((p) => p.status === 'paid').reduce((a, p) => a + p.amount, 0) : (b.guests[me.id]?.share ?? 0)
  const mePaid = whole ? s.fully_paid : !!paid(me.id)
  const dine = s.kind === 'dine'
  const started = pays.length > 0

  return (
    <div className="grid gap-3 mt-4">
      {dine && (
        <div className="card grid gap-3">
          <div className="flex flex-wrap justify-between items-center gap-2"><span className="label">{t('طريقة الحساب', 'Split')}</span>
            <Seg value={s.split_mode} onChange={(v) => !started && run(() => api.billOptions(s.id, v, s.tax_split))}
              options={[['together', t('مجمّع', 'One bill')], ['each', t('كل واحد لوحده', 'Each pays')]]} /></div>
          {s.split_mode === 'each' && <div className="flex flex-wrap justify-between items-center gap-2"><span className="label">{t('الضريبة والخدمة', 'Tax & service')}</span>
            <Seg value={s.tax_split} onChange={(v) => !started && run(() => api.billOptions(s.id, s.split_mode, v))}
              options={[['by_order', t('حسب الطلبات', 'By order')], ['equal', t('بالتساوي', 'Equally')]]} /></div>}
          {started && <p className="text-xs text-mut">{t('الدفع بدأ، فالتقسيم اتثبت.', 'Payment has started, so the split is fixed.')}</p>}
        </div>
      )}
      <div className="card">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1">
          {lines.map((l) => <Row key={l.id} a={`${l.qty}× ${nm(menu.byId[l.item_id])}`} b={money(l.unit_price * l.qty, lang)} />)}
          <Row a={t('المجموع', 'Subtotal')} b={money(b.subtotal, lang)} muted top />
          <Row a={`${t('ضريبة', 'VAT')}`} b={money(b.vat, lang)} muted />
          {b.service > 0 && <Row a={`${t('خدمة', 'Service')} ${menu.settings.service_pct}%`} b={money(b.service, lang)} muted />}
          {b.fee > 0 && <Row a={t('توصيل', 'Delivery')} b={money(b.fee, lang)} muted />}
          <span className="font-display text-3xl mt-1">{t('الإجمالي', 'Total')}</span><span className="font-display text-3xl num mt-1">{money(b.total, lang)}</span>
        </div>
        {!dine && <p className="text-xs text-mut mt-2">{t('مفيش خدمة على التيك أواي والديليفري.', 'No service charge on takeaway and delivery.')}</p>}
      </div>
      {dine && s.split_mode === 'each' && (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm"><thead><tr className="text-mut text-start"><th className="text-start py-1">{t('الاسم', 'Name')}</th><th className="text-end">{t('طلباته', 'Items')}</th><th className="text-end">{t('عليه', 'Owes')}</th><th className="text-start ps-2">{t('الحالة', 'Status')}</th></tr></thead>
            <tbody>{guests.map((g) => {
              const sh = b.guests[g.id]?.share ?? 0
              const p = paid(g.id)
              return <tr key={g.id} className="border-t border-line"><td className="py-2">{g.name}{g.id === me.id && <span className="text-mut text-xs"> ({t('إنت', 'you')})</span>}</td>
                <td className="text-end num">{money(b.guests[g.id]?.sub ?? 0, lang)}</td><td className="text-end num font-bold">{money(sh, lang)}</td>
                <td className="ps-2">{sh < 0.01 ? '—' : p ? <span className="pill bg-herb-soft text-herb">{t('دفع', 'Paid')} · {p.method === 'cash' ? t('كاش', 'cash') : t('أونلاين', 'online')}</span>
                  : pend(g.id) ? <span className="pill bg-sun/30">{(snap.cash_handler === 'cashier' ? t('كاش مستني الكاشير', 'Cash pending') : t('كاش مستني الويتر', 'Cash pending'))}</span> : <span className="pill bg-soft text-mut">{t('لسه', 'Unpaid')}</span>}</td></tr>
            })}</tbody></table>
        </div>
      )}
      {s.fully_paid ? <Note title={t('الحساب اتدفع كله، شكراً!', 'All paid, thank you!')} sub={dine ? t('الويتر هيقفل الترابيزة.', 'The waiter will close the table.') : undefined} />
        : mePaid ? <Note title={t('إنت دفعت نصيبك', 'You paid your share')} sub={t('مستنيين الباقي.', 'Waiting for the others.')} />
        : pend(whole ? null : me.id) ? (
          <div className="rounded-2xl border-[1.5px] border-sun bg-sun/15 p-3 grid gap-2">
            <b>{dine ? (snap.cash_handler === 'cashier' ? t('ادفع للكاشير', 'Pay at the cashier') : t('مستنيين الويتر يستلم الكاش', 'Waiting for the waiter to collect')) : s.kind === 'delivery' ? t('هتدفع كاش للطيار', 'Cash to the rider') : t('هتدفع كاش عند الاستلام', 'Cash at pickup')}: <span className="num">{money(pend(whole ? null : me.id)!.amount, lang)}</span></b>
            <button className="btn btn-sm btn-pri justify-self-start" onClick={() => setPayOpen(true)}>{t('ادفع أونلاين بدل الكاش', 'Pay online instead')}</button>
          </div>
        ) : due > 0.009 && (
          <div className="card grid gap-3">
            <div className="flex justify-between items-center"><span className="label">{whole ? t('المطلوب', 'Amount due') : t('نصيبك', 'Your share')}</span><span className="font-display text-3xl num">{money(due, lang)}</span></div>
            <div className="flex gap-2">
              <button className="btn btn-pri flex-1" onClick={() => setPayOpen(true)}>{t('ادفع من الموبايل', 'Pay on phone')}</button>
              <button className="btn flex-1" onClick={() => run(() => api.requestCash(me.id, whole), dine ? (snap.cash_handler === 'cashier' ? t('الكاشير عنده حسابك', 'The cashier has your bill') : t('الويتر جاي يستلم الكاش', 'A waiter is coming for the cash')) : undefined)}>
                {dine ? (snap.cash_handler === 'cashier' ? t('كاش للكاشير', 'Cash at the cashier') : t('كاش للويتر', 'Cash to waiter')) : s.kind === 'delivery' ? t('كاش للطيار', 'Cash to rider') : t('كاش عند الاستلام', 'Cash at pickup')}</button>
            </div>
          </div>
        )}
      {(s.fully_paid || mePaid) && <RateCard sessionId={s.id} me={me} snap={snap} menu={menu} />}
      <PaySheet open={payOpen} amount={pend(whole ? null : me.id)?.amount ?? due} onClose={() => setPayOpen(false)}
        onPay={() => run(async () => { await api.payOnline(me.id, whole); setPayOpen(false) }, t('تم الدفع', 'Payment done'))} />
    </div>
  )
}

function Row({ a, b, muted, top }: { a: string; b: string; muted?: boolean; top?: boolean }) {
  const c = `${muted ? 'text-mut' : ''} ${top ? 'border-t border-line pt-1.5 mt-1' : ''}`
  return <><span className={c}>{a}</span><span className={`num ${c}`}>{b}</span></>
}
function Note({ title, sub }: { title: string; sub?: string }) {
  return <div className="rounded-2xl border-[1.5px] border-sun bg-sun/15 p-3"><b>{title}</b>{sub && <p className="text-sm">{sub}</p>}</div>
}

function PaySheet({ open, amount, onClose, onPay }: { open: boolean; amount: number; onClose: () => void; onPay: () => Promise<void> }) {
  const { t, lang } = useLang()
  const [method, setMethod] = useState<'card' | 'wallet' | 'instapay'>('card')
  const [busy, setBusy] = useState(false)
  return (
    <Sheet open={open} onClose={onClose} title={t('الدفع من الموبايل', 'Pay on phone')}>
      <p className="font-display text-4xl num my-2">{money(amount, lang)}</p>
      <div className="my-3"><Seg value={method} onChange={setMethod} options={[['card', t('بطاقة', 'Card')], ['wallet', t('محفظة موبايل', 'Mobile wallet')], ['instapay', 'InstaPay']]} /></div>
      <div className="rounded-xl border-[1.5px] border-sun bg-sun/15 p-3 text-sm">{t('ده دفع تجريبي: مفيش بيانات بتتطلب ومفيش فلوس بتتخصم. لما تركّب Paymob هنا هتفتح صفحة الدفع الحقيقية.', 'Demo payment: nothing is asked or charged. With Paymob connected, the real payment page opens here.')}</div>
      <button className="btn btn-pri w-full mt-4" disabled={busy} onClick={async () => { setBusy(true); await onPay(); setBusy(false) }}>
        {busy ? t('جاري الدفع…', 'Processing…') : `${t('ادفع ', 'Pay ')}${money(amount, lang)}`}</button>
    </Sheet>
  )
}

function RateCard({ sessionId, me, snap, menu }: { sessionId: string; me: Guest; snap: Snapshot; menu: Menu }) {
  const { t, nm } = useLang()
  const staff = useStaff()
  const key = `sofra-rated-${me.id}`
  const [done, setDone] = useState(() => localStorage.getItem(key) === '1')
  const [food, setFood] = useState<Record<string, number>>({})
  const [ppl, setPpl] = useState<Record<string, number>>({})
  const s = snap.sessions.find((x) => x.id === sessionId)
  const items = useMemo(() => [...new Set(snap.items.filter((i) => i.session_id === sessionId && (s?.split_mode === 'together' || i.guest_id === me.id
    || snap.shares.some((x) => x.order_item_id === i.id && x.guest_id === me.id))).map((i) => i.item_id))], [snap, sessionId, me.id, s?.split_mode])
  const involved = new Set<string>([
    ...snap.items.filter((i) => i.session_id === sessionId).flatMap((i) => [i.chef_id, i.ordered_by_staff]),
    ...snap.calls.filter((c) => c.session_id === sessionId).map((c) => c.waiter_id),
    ...snap.payments.filter((p) => p.session_id === sessionId).map((p) => p.collected_by),
    s?.rider_id ?? null,
  ].filter(Boolean) as string[])
  if (done) return <Note title={t('وصلنا تقييمك، شكراً', 'Thanks for your rating')} />
  const people = (staff.data ?? []).filter((p) => p.active && ['chef', 'waiter', 'driver'].includes(p.role))
    .sort((a, b) => Number(involved.has(b.id)) - Number(involved.has(a.id)))
  const role = (r: string) => (r === 'chef' ? t('طباخ', 'Chef') : r === 'waiter' ? t('ويتر', 'Waiter') : t('طيار دليفري', 'Rider'))
  const send = async () => {
    if (!Object.keys(food).length && !Object.keys(ppl).length) return toast(t('اختار نجوم الأول', 'Pick some stars first'))
    try { await api.rate(me.id, food, ppl); localStorage.setItem(key, '1'); setDone(true); toast.success(t('شكراً على تقييمك', 'Thanks for rating')) }
    catch (e) { toast.error(errorText(e, 'ar')) }
  }
  return (
    <div className="card grid gap-3">
      <h2 className="text-[26px]">{t('قيّم تجربتك', 'Rate your visit')}</h2>
      <div>{items.map((id) => <div key={id} className="flex justify-between items-center border-b border-line py-1"><span>{nm(menu.byId[id])}</span><Stars value={food[id] ?? 0} onChange={(n) => setFood({ ...food, [id]: n })} label={nm(menu.byId[id])} /></div>)}</div>
      <p className="label">{t('مين خدمك؟ اختار من الصور أو بالاسم', 'Who served you? Pick by photo or name')}</p>
      <div className="grid gap-2.5" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))' }}>
        {people.map((p) => (
          <div key={p.id} className={`rounded-2xl bg-soft p-3 grid justify-items-center text-center gap-1 border-2 ${involved.has(p.id) ? 'border-herb' : 'border-transparent'}`}>
            <Avatar person={p} size={60} /><b>{nm(p)}</b>
            <span className="text-xs text-mut">{role(p.role)}{involved.has(p.id) && ` · ${t('خدمك', 'served you')}`}</span>
            <Stars value={ppl[p.id] ?? 0} onChange={(n) => setPpl({ ...ppl, [p.id]: n })} label={nm(p)} />
          </div>
        ))}
      </div>
      <button className="btn btn-pri" onClick={send}>{t('ابعت التقييم', 'Send rating')}</button>
    </div>
  )
}

function Thanks({ s, me, snap, menu }: { s: Session; me: Guest; snap: Snapshot; menu: Menu }) {
  const { t, lang } = useLang()
  return (
    <div className="max-w-2xl mx-auto grid gap-4">
      <div><h1 className="text-[44px]">{t('شكراً لزيارتكم', 'Thanks for visiting')}</h1>
        <p className="text-mut">{s.kind === 'dine' ? `${t('ترابيزة ', 'Table ')}${s.table_label}` : `#${s.order_no}`} · <span className="num">{money(s.total ?? s.bill.total, lang)}</span></p></div>
      <RateCard sessionId={s.id} me={me} snap={snap} menu={menu} />
      <Link to="/" className="btn">{t('طلب جديد', 'New order')}</Link>
    </div>
  )
}
