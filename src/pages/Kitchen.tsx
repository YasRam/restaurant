import { useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { useLang } from '../lib/i18n'
import { api, errorText } from '../lib/api'
import { ago, minutes } from '../lib/format'
import { progress, queueKey } from '../lib/kitchen'
import { useLive, useMenu, useNow, useStaff } from '../hooks/data'
import { lineText } from '../components/MenuBrowser'
import { Avatar, Badge, Bar, Loading, Seg, Sheet } from '../components/ui'
import type { Menu, OrderItem, Snapshot } from '../lib/types'

const PRESETS: { body: [string, string]; options: { ar: string; en: string }[] }[] = [
  { body: ['الطلب هيتأخر 5 دقايق، معلش', 'Your order will be 5 minutes late, sorry'], options: [{ ar: 'تمام', en: 'OK' }, { ar: 'الغوه', en: 'Cancel it' }] },
  { body: ['المكون ده خلص، ينفع نحط بديل؟', 'We ran out of an ingredient. OK to substitute?'], options: [{ ar: 'اه ينفع', en: 'Yes' }, { ar: 'لأ', en: 'No' }] },
  { body: ['تحبوه حار ولا عادي؟', 'Spicy or regular?'], options: [{ ar: 'حار', en: 'Spicy' }, { ar: 'عادي', en: 'Regular' }] },
  { body: ['الطلب خلص وجاي لك دلوقتي', 'Ready and on its way'], options: [{ ar: 'شكراً', en: 'Thanks' }] },
]

export function label(snap: Snapshot, sessionId: string, t: (a: string, e: string) => string) {
  const s = snap.sessions.find((x) => x.id === sessionId)
  if (!s) return ''
  return s.kind === 'dine' ? `${t('ترابيزة ', 'Table ')}${s.table_label}` : s.kind === 'takeaway' ? `${t('تيك أواي #', 'Takeaway #')}${s.order_no}` : `${t('ديليفري #', 'Delivery #')}${s.order_no}`
}

export default function Kitchen() {
  const { t, lang } = useLang()
  const live = useLive()
  const menu = useMenu()
  const qc = useQueryClient()
  const now = useNow(live.data?.offset ?? 0)
  const [msgFor, setMsgFor] = useState<OrderItem | null>(null)
  const snap = live.data?.snap

  // when an automatic stage runs out, ask the server to move it on
  useEffect(() => {
    if (!snap || !menu.data) return
    const due = snap.items.some((i) => i.status === 'cooking' && i.auto_stages && i.stage_started_at &&
      (now - new Date(i.stage_started_at).getTime()) / 60000 >= (menu.data!.byId[i.item_id]?.stages[i.stage_index]?.minutes ?? 0))
    if (due) qc.invalidateQueries({ queryKey: ['live'] })
  }, [Math.floor(now / 5000)]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!snap || !menu.data) return <Loading />
  const m = menu.data
  const me = snap.me.staff_id
  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    try { await fn(); if (ok) toast.success(ok); await qc.invalidateQueries({ queryKey: ['live'] }) } catch (e) { toast.error(errorText(e, lang)) }
  }
  // takeaway and delivery wait here until the restaurant confirms them
  const confirmed = new Set(snap.sessions.filter((x) => x.confirmed_at).map((x) => x.id))
  const queued = snap.items.filter((i) => i.status === 'queued' && confirmed.has(i.session_id)).sort((a, b) => queueKey(a).localeCompare(queueKey(b)))
  const mine = snap.items.filter((i) => i.status === 'cooking' && i.chef_id === me)
  const others = snap.items.filter((i) => i.status === 'cooking' && i.chef_id !== me)
  const ready = snap.items.filter((i) => i.status === 'ready')

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <h1 className="text-[40px]">{t('المطبخ', 'Kitchen')}</h1>
        <div className="flex items-center gap-2"><span className="label">{t('نقل المراحل', 'Stage moves')}</span>
          <Seg value={snap.chef_auto ? 'auto' : 'manual'} onChange={(v) => run(() => api.setAuto(v === 'auto'))}
            options={[['auto', t('تلقائي بالوقت', 'Auto by time')], ['manual', t('أنا اللي أحركها', 'Manual')]]} /></div>
      </div>
      <div className="board">
        <section data-tour="k-new" className="col"><h2 className="text-2xl flex justify-between">{t('طلبات جديدة', 'New')}<Badge n={queued.length} /></h2>
          {queued.length ? queued.map((o) => <Ticket key={o.id} o={o} snap={snap} m={m} now={now} kind="queued" run={run} onMsg={setMsgFor} />) : <p className="text-sm text-mut">{t('مفيش طلبات مستنية', 'Nothing waiting')}</p>}</section>
        <section data-tour="k-mine" className="col"><h2 className="text-2xl flex justify-between">{t('شغال معايا', 'On my station')}<Badge n={mine.length} tone="herb" /></h2>
          {mine.length ? mine.map((o) => <Ticket key={o.id} o={o} snap={snap} m={m} now={now} kind="mine" run={run} onMsg={setMsgFor} />) : <p className="text-sm text-mut">{t('اختار طلب وابدأ فيه، وتقدر تشتغل في أكتر من واحد مع بعض.', 'Pick an order to start. You can run several at once.')}</p>}</section>
        <section data-tour="k-other" className="col"><h2 className="text-2xl">{t('مع شيف تاني', 'Other chefs')}</h2>
          {others.length ? others.map((o) => <Ticket key={o.id} o={o} snap={snap} m={m} now={now} kind="other" run={run} onMsg={setMsgFor} />) : <p className="text-sm text-mut">—</p>}
          <h2 className="text-2xl mt-2">{t('جاهز', 'Ready')}</h2>
          {ready.length ? ready.map((o) => <Ticket key={o.id} o={o} snap={snap} m={m} now={now} kind="ready" run={run} onMsg={setMsgFor} />) : <p className="text-sm text-mut">—</p>}</section>
      </div>
      <Sheet open={!!msgFor} onClose={() => setMsgFor(null)} title={t('رسالة للويتر', 'Message the waiter')}>
        {msgFor && <MessageForm onSend={(body, options) => run(async () => { await api.sendMessage(msgFor.id, body, options); setMsgFor(null) }, t('الرسالة وصلت', 'Sent'))} />}
      </Sheet>
      <p className="text-xs text-mut mt-4">{t(`${snap.chefs_on} طباخ داخلين دلوقتي · الوقت المتوقع عند الزبون بيتحسب منهم ومن عدد الطلبات المستنية.`, `${snap.chefs_on} chefs signed in · the guests' estimate uses this and the queue length.`)}</p>
    </div>
  )
}

function MessageForm({ onSend }: { onSend: (body: string, options: { ar: string; en: string }[]) => void }) {
  const { t, lang } = useLang()
  const [txt, setTxt] = useState('')
  return (
    <div className="grid gap-2">
      <p className="text-sm text-mut">{t('الويتر بيكلم الزبون ويرجعلك بالرد.', 'The waiter asks the guest and comes back with the answer.')}</p>
      {PRESETS.map((p, i) => <button key={i} className="btn justify-start text-start" onClick={() => onSend(lang === 'en' ? p.body[1] : p.body[0], p.options)}>{t(p.body[0], p.body[1])}</button>)}
      <label className="grid gap-1.5 mt-2"><span className="label">{t('أو اكتب سؤال (الرد اه أو لأ)', 'Or write a yes/no question')}</span>
        <input className="input" maxLength={200} value={txt} onChange={(e) => setTxt(e.target.value)} /></label>
      <button className="btn btn-pri" disabled={!txt.trim()} onClick={() => onSend(txt.trim(), [{ ar: 'اه', en: 'Yes' }, { ar: 'لأ', en: 'No' }])}>{t('ابعت', 'Send')}</button>
    </div>
  )
}

function Ticket({ o, snap, m, now, kind, run, onMsg }: {
  o: OrderItem; snap: Snapshot; m: Menu; now: number; kind: 'queued' | 'mine' | 'other' | 'ready'
  run: (fn: () => Promise<unknown>, ok?: string) => Promise<void>; onMsg: (o: OrderItem) => void
}) {
  const { t, nm, lang } = useLang()
  const staff = useStaff()
  const it = m.byId[o.item_id]
  const s = snap.sessions.find((x) => x.id === o.session_id)
  const guest = snap.guests.find((g) => g.id === o.guest_id)
  const shares = snap.shares.filter((x) => x.order_item_id === o.id).map((x) => snap.guests.find((g) => g.id === x.guest_id)?.name).filter(Boolean)
  const p = progress(o, it, now)
  const before = o.course_mode === 'courses' ? snap.items.filter((x) => x.session_id === o.session_id && x.course_mode === 'courses' && x.course < o.course && (x.status === 'queued' || x.status === 'cooking')) : []
  const chef = staff.data?.find((x) => x.id === o.chef_id)
  const courses = [t('مشروبات', 'Drinks'), t('مقبلات', 'Starters'), t('أساسي', 'Mains'), t('حلو', 'Dessert')]
  return (
    <article className={`ticket ${kind === 'queued' && now - new Date(o.created_at).getTime() > 5 * 60000 ? 'ticket-hot' : ''}`}>
      <div className="flex justify-between items-baseline"><span className="font-display text-[26px] leading-none">{label(snap, o.session_id, t)}</span><span className="text-xs text-mut">{ago(o.created_at, now, lang)}</span></div>
      <div><b>{o.qty}× {nm(it)}</b> <span className="text-xs text-mut">{t('لـ', 'for')} {guest?.name}{shares.length > 0 && ` + ${shares.join('، ')}`}</span></div>
      {lineText(o, it, nm, t)}
      <div className="flex flex-wrap gap-2 text-xs items-center">
        {s && s.kind !== 'dine' ? <><span className={`pill ${s.kind === 'delivery' ? 'bg-tom text-white' : 'bg-ink text-white'}`}>{s.kind === 'delivery' ? t('ديليفري', 'Delivery') : t('تيك أواي', 'Takeaway')}</span><span className="text-mut">{t('يتغلّف', 'Pack to go')}</span></>
          : o.course_mode === 'courses' ? <span className="pill bg-sun/30">{t('بالترتيب: ', 'Course: ')}{courses[o.course - 1]}</span>
          : <span className="pill bg-soft text-mut">{t('كله مع بعض', 'All together')}</span>}
        {before.length > 0 && <span className="text-mut">{t('قبله: ', 'Before it: ')}{before.map((x) => nm(m.byId[x.item_id])).join('، ')}</span>}
      </div>
      {kind === 'queued' && <div className="flex justify-between items-center"><span className="text-xs text-mut num">{minutes(it?.prep ?? 0, lang)} · {it?.stages.length} {t('مراحل', 'stages')}</span>
        <button className="btn btn-pri btn-sm" onClick={() => run(() => api.accept(o.id))}>{t('ابدأ', 'Start')}</button></div>}
      {(kind === 'mine' || kind === 'other') && (
        <>
          <div className="flex flex-wrap gap-1">{it?.stages.map((st, i) => (
            <span key={st.id} className={`text-xs px-2 py-0.5 rounded-full ${i < o.stage_index ? 'bg-soft text-mut line-through' : i === o.stage_index ? 'bg-herb text-white' : 'bg-soft text-mut'}`}>{nm(st)} {st.minutes}{t('د', 'm')}</span>
          ))}</div>
          <Bar pct={p.pct} />
          <div className="flex justify-between text-xs text-mut"><span>{p.hold ? t('وقت المرحلة خلص', 'Stage time is up') : nm(it?.stages[o.stage_index])}</span><span className="num">{t('باقي ~', 'Left ~')}{minutes(Math.ceil(p.left), lang)}</span></div>
          {kind === 'other' && chef && <div className="flex items-center gap-1.5 text-xs text-mut"><Avatar person={chef} size={22} />{nm(chef)}</div>}
          {kind === 'mine' && (
            <div className="flex flex-wrap gap-2">
              {o.stage_index < (it?.stages.length ?? 1) - 1 && <button className="btn btn-sm" onClick={() => run(() => api.nextStage(o.id))}>{t('المرحلة الجاية', 'Next stage')}</button>}
              <button className="btn btn-sm btn-pri" onClick={() => run(() => api.finish(o.id))}>{t('خلص', 'Done')}</button>
              <button className="btn btn-sm" onClick={() => onMsg(o)}>{t('رسالة للويتر', 'Message waiter')}</button>
            </div>
          )}
          {snap.messages.filter((x) => x.order_item_id === o.id).map((x) => (
            <div key={x.id} className="rounded-xl bg-sun/15 border border-sun p-2 text-xs grid gap-1"><span>{x.body}</span>
              <b>{x.answer == null ? t('مستني رد…', 'Waiting for reply…') : `${t('رد الويتر: ', 'Waiter: ')}${nm(x.options[x.answer])}`}</b></div>
          ))}
        </>
      )}
      {kind === 'ready' && <p className="text-xs text-mut">{s?.kind === 'delivery' ? t('مستني الطيار', 'Waiting for the rider') : s?.kind === 'takeaway' ? t('مستني العميل يستلم', 'Waiting for pickup') : t('مستني الويتر يقدّمه', 'Waiting for the waiter')} · {ago(o.ready_at, now, lang)}</p>}
    </article>
  )
}
