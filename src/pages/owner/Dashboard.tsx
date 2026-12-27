import { useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { useLang } from '../../lib/i18n'
import { api, errorText } from '../../lib/api'
import { money, minutes, ago } from '../../lib/format'
import { useLive, useMenu, useStaff } from '../../hooks/data'
import { Avatar, DishPhoto, Loading, Seg } from '../../components/ui'

type Period = 'today' | 'week' | 'month'
function range(p: Period): [Date, Date] {
  const to = new Date()
  const from = new Date(); from.setHours(0, 0, 0, 0)
  if (p === 'week') from.setDate(from.getDate() - 6)
  if (p === 'month') from.setDate(from.getDate() - 29)
  return [from, to]
}

export default function Dashboard() {
  const { t, nm, lang } = useLang()
  const [per, setPer] = useState<Period>('week')
  const [from, to] = range(per)
  const stats = useQuery({ queryKey: ['stats', per], queryFn: () => api.stats(from, to), refetchInterval: 60_000 })
  const live = useLive()
  const menu = useMenu()
  const staff = useStaff()
  const qc = useQueryClient()
  // every live change (an order, a dish, a rating) refreshes the numbers, at most every 10 seconds
  const lastRefresh = useRef(0)
  useEffect(() => {
    if (!live.dataUpdatedAt || Date.now() - lastRefresh.current < 10_000) return
    lastRefresh.current = Date.now()
    qc.invalidateQueries({ queryKey: ['stats'] })
  }, [live.dataUpdatedAt, qc])
  if (stats.isLoading || !menu.data || !live.data) return <Loading />
  if (stats.error || !stats.data) return <p className="text-tom">{errorText(stats.error, lang)}</p>
  const s = stats.data
  const snap = live.data.snap
  const tables = [...s.tables].sort((a, b) => b.visits - a.visits)
  const maxV = Math.max(1, ...tables.map((x) => x.visits))
  const hours = Array.from({ length: 24 }, (_, h) => s.hours[h]?.people ?? 0)
  const firstH = hours.findIndex((x) => x > 0), lastH = 23 - [...hours].reverse().findIndex((x) => x > 0)
  const shown = firstH < 0 ? [] : hours.slice(firstH, lastH + 1).map((v, i) => [firstH + i, v] as const)
  const peak = shown.reduce((a, b) => (b[1] > a[1] ? b : a), [0, 0] as readonly [number, number])
  const maxH = Math.max(1, peak[1])
  const hl = (h: number) => lang === 'en' ? `${h % 12 || 12}${h < 12 ? 'a' : 'p'}` : `${h % 12 || 12}${h < 12 ? 'ص' : 'م'}`
  const liveDine = snap.sessions.filter((x) => x.kind === 'dine')
  const k = s.kpis
  const KN = { dine: t('الصالة', 'Dine in'), takeaway: t('تيك أواي', 'Takeaway'), delivery: t('ديليفري', 'Delivery') } as const
  const cashHolders = (staff.data ?? []).filter((p) => (snap.debts[p.id] ?? 0) > 0 || p.role === 'driver' || p.role === snap.cash_handler)

  const exportCsv = async () => {
    try {
      const rows = await api.exportRows(from, to)
      const head = lang === 'en' ? ['Closed at', 'Channel', 'Order', 'Table', 'Guests', 'Minutes', 'Items', 'Total (EGP)'] : ['وقت القفل', 'القناة', 'رقم الأوردر', 'الترابيزة', 'الأشخاص', 'الدقايق', 'الأصناف', 'الإجمالي (ج)']
      const q = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`
      const csv = '﻿' + [head, ...rows.map((r) => [new Date(r.closed_at).toLocaleString('en-GB'), KN[r.kind], r.order_no, r.table_label ?? '', r.guests, r.minutes, r.items, r.total])].map((r) => r.map(q).join(',')).join('\n')
      const a = document.createElement('a')
      a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
      a.download = `sofra-${per}.csv`
      a.click()
    } catch (e) { toast.error(errorText(e, lang)) }
  }
  const settle = async (id: string) => {
    try { const v = await api.settle(id); toast.success(`${t('استلمت ', 'Received ')}${money(v, lang)}`); await qc.invalidateQueries() } catch (e) { toast.error(errorText(e, lang)) }
  }

  return (
    <div className="grid gap-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 data-tour="od-top" className="text-[clamp(30px,5vw,44px)]">{tables[0]?.visits ? `${t('أكتر ترابيزة محبوبة: ', 'Most loved: ')}${t('ترابيزة ', 'Table ')}${tables[0].label}` : t('لسه مفيش طلبات مقفولة في الفترة دي', 'No closed orders in this period yet')}</h1>
        <div className="flex flex-wrap gap-2"><Seg value={per} onChange={setPer} options={[['today', t('النهارده', 'Today')], ['week', t('آخر 7 أيام', '7 days')], ['month', t('آخر 30 يوم', '30 days')]]} />
          <button className="btn btn-sm" onClick={exportCsv}>{t('تصدير Excel', 'Export Excel')}</button></div>
      </div>

      <div className="grid gap-2.5" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(9.5em, 1fr))' }}>
        {([
          [t('زوار الصالة', 'Dine-in guests'), k.dine_guests.toLocaleString('en-US')],
          [t('الأوردرات', 'Orders'), k.orders.toLocaleString('en-US')],
          [t('الأصناف المطلوبة', 'Dishes ordered'), Number(k.items).toLocaleString('en-US')],
          [t('الإيراد', 'Revenue'), money(Number(k.revenue), lang)],
          [t('متوسط القعدة', 'Avg stay'), minutes(Number(k.avg_stay), lang)],
          [t('تقييم الأكل', 'Food rating'), k.food_rating ? `★ ${Number(k.food_rating).toFixed(1)} (${k.food_ratings})` : '—'],
          [t('تقييم الفريق', 'Team rating'), k.staff_rating ? `★ ${Number(k.staff_rating).toFixed(1)} (${k.staff_ratings})` : '—'],
          [t('أوردرات مفتوحة دلوقتي', 'Open orders now'), k.open_orders ?? '—'],
          [t('أطباق في المطبخ', 'Dishes in the kitchen'), k.in_kitchen ?? '—'],
          [t('نداءات للويتر', 'Waiter calls'), k.calls ?? '—'],
          [t(`قاعدين دلوقتي على ${liveDine.length} ترابيزة`, `In now at ${liveDine.length} tables`), snap.guests.filter((g) => liveDine.some((x) => x.id === g.session_id)).length],
        ] as const).map(([a, b]) => <div key={a} className="bg-soft rounded-2xl px-4 py-3"><span className="text-xs text-mut">{a}</span><b className="block font-display font-normal text-[clamp(22px,2.6vw,32px)] leading-tight tabular-nums break-words">{b}</b></div>)}
      </div>

      <section><h2 className="text-[26px] mb-3">{t('الإيراد حسب القناة', 'Revenue by channel')}</h2>
        <div className="grid gap-2.5" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))' }}>
          {(['dine', 'takeaway', 'delivery'] as const).map((c) => {
            const x = s.channels[c] ?? { orders: 0, revenue: 0, avg_minutes: 0 }
            const share = Number(k.revenue) ? Number(x.revenue) / Number(k.revenue) : 0
            return (
              <div key={c} className="bg-soft rounded-2xl p-4 grid gap-1">
                <span className="label">{KN[c]}</span>
                <b className="font-display font-normal text-3xl num">{money(Number(x.revenue), lang)}</b>
                <span className="text-xs text-mut">{x.orders} {t('أوردر', 'orders')} · {t('متوسط ', 'avg ')}{money(x.orders ? Number(x.revenue) / x.orders : 0, lang)}</span>
                <span className="text-xs text-mut">{c === 'dine' ? t('متوسط القعدة ', 'Avg stay ') : c === 'takeaway' ? t('متوسط التجهيز ', 'Avg prep ') : t('متوسط التوصيل ', 'Avg delivery ')}{minutes(Number(x.avg_minutes), lang)}</span>
                <span className="h-2 bg-line rounded-md overflow-hidden mt-1"><i className={`block h-full ${c === 'delivery' ? 'bg-tom' : c === 'takeaway' ? 'bg-sun' : 'bg-herb'}`} style={{ width: `${share * 100}%` }} /></span>
              </div>
            )
          })}
        </div>
      </section>

      <div className="grid gap-4 items-start" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 420px), 1fr))' }}>
        <div className="card"><h2 className="text-[22px] mb-2">{t('الزيارات لكل ترابيزة', 'Visits per table')}</h2>
          {tables.map((x, i) => (
            <div key={x.table_id} className="grid grid-cols-[7.5em_minmax(0,1fr)_3em] gap-2.5 items-center text-sm py-1">
              <span>{t('ترابيزة ', 'Table ')}{x.label} <span className="text-xs text-mut">{lang === 'en' ? x.area_en : x.area_ar}</span></span>
              <span className="h-5 bg-soft rounded-md overflow-hidden"><i className={`block h-full ${i === 0 ? 'bg-tom' : 'bg-herb/50'}`} style={{ width: `${x.visits / maxV * 100}%` }} /></span>
              <span className="num text-end">{x.visits}</span>
            </div>
          ))}
        </div>
        <div className="card"><h2 className="text-[22px] mb-1">{shown.length ? `${t('الزحمة أعلى الساعة ', 'Busiest at ')}${hl(peak[0])}` : t('الزحمة حسب الساعة', 'Busy hours')}</h2>
          <p className="text-xs text-mut">{t('عدد الأشخاص والأوردرات حسب ساعة الطلب', 'People and orders by hour')}</p>
          <div className="grid gap-1 items-end h-52 mt-2" style={{ gridTemplateColumns: `repeat(${Math.max(1, shown.length)}, minmax(0,1fr))` }}>
            {shown.map(([h, v]) => (
              <div key={h} className="grid grid-rows-[auto_1fr_auto] justify-items-center h-full gap-1 text-[11px] text-mut">
                <span className="num">{v || ''}</span>
                <i className={`block w-full self-end rounded-t-md ${h === peak[0] ? 'bg-tom' : 'bg-herb/50'}`} style={{ height: `${v / maxH * 100}%`, minHeight: 2 }} />
                <span>{hl(h)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <section><h2 className="text-[26px] mb-3">{t('حساب كل ترابيزة', 'Each table')}</h2>
        <div className="card overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-mut">
          <th className="text-start py-1.5">{t('الترابيزة', 'Table')}</th><th className="text-end">{t('زيارات', 'Visits')}</th><th className="text-end">{t('متوسط الأشخاص', 'Avg guests')}</th>
          <th className="text-end">{t('متوسط القعدة', 'Avg stay')}</th><th className="text-end">{t('الإيراد', 'Revenue')}</th><th className="text-end">{t('دلوقتي', 'Now')}</th></tr></thead>
          <tbody>{s.tables.map((x) => {
            const open = liveDine.find((l) => l.table_id === x.table_id)
            return <tr key={x.table_id} className="border-t border-line"><td className="py-2">{t('ترابيزة ', 'Table ')}{x.label}</td><td className="text-end num">{x.visits}</td>
              <td className="text-end num">{x.visits ? Number(x.avg_guests).toFixed(1) : '—'}</td><td className="text-end num">{x.visits ? minutes(Number(x.avg_stay), lang) : '—'}</td>
              <td className="text-end num">{money(Number(x.revenue), lang)}</td><td className="text-end num">{open ? money(open.bill.total, lang) : '—'}</td></tr>
          })}</tbody></table></div>
      </section>

      <div className="grid gap-4 items-start" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 420px), 1fr))' }}>
        <div data-tour="od-dishes" className="card overflow-x-auto"><h2 className="text-[22px] mb-2">{t('الأكل وتقييمه', 'Dishes and ratings')}</h2>
          <table className="w-full text-sm"><thead><tr className="text-mut"><th /><th className="text-start">{t('الصنف', 'Dish')}</th><th className="text-end">{t('اتطلب', 'Ordered')}</th><th className="text-end">{t('التقييم', 'Rating')}</th><th className="text-end">{t('الإيراد', 'Revenue')}</th></tr></thead>
            <tbody>{[...s.items].filter((x) => menu.data!.byId[x.item_id]).sort((a, b) => b.qty - a.qty).map((x) => (
              <tr key={x.item_id} className="border-t border-line"><td className="py-1.5 w-14"><DishPhoto path={menu.data!.byId[x.item_id].photo_path} className="!w-12" /></td>
                <td>{nm(menu.data!.byId[x.item_id])}</td><td className="text-end num">{x.qty}</td><td className="text-end num">{x.rating ? `★ ${Number(x.rating).toFixed(1)}` : '—'}</td><td className="text-end num">{money(Number(x.revenue), lang)}</td></tr>
            ))}</tbody></table></div>
        <div className="card"><h2 className="text-[22px] mb-2">{t('الفريق والتقييمات', 'Team and ratings')}</h2>
          <div className="grid gap-2.5" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))' }}>
            {(staff.data ?? []).filter((p) => ['chef', 'waiter', 'driver', 'cashier'].includes(p.role)).map((p) => {
              const r = s.staff[p.id]
              return <div key={p.id} className="bg-soft rounded-2xl p-3 grid justify-items-center gap-1 text-center"><Avatar person={p} size={56} /><b>{nm(p)}</b>
                <span className="num"><b>★ {r ? Number(r.rating).toFixed(1) : '—'}</b> <span className="text-xs text-mut">({r?.ratings ?? 0})</span></span></div>
            })}
          </div></div>
      </div>

      <section data-tour="od-ratings" className="card"><h2 className="text-[22px] mb-2">{t('آخر التقييمات', 'Latest ratings')}</h2>
        {s.recent_ratings?.length ? <div className="grid gap-1">{s.recent_ratings.map((r, i) => {
          const who = r.kind === 'food' ? nm(menu.data!.byId[r.target]) : nm((staff.data ?? []).find((p) => p.id === r.target))
          return <div key={i} className="flex justify-between gap-2 text-sm border-b border-line last:border-0 py-1">
            <span>{r.kind === 'food' ? '🍽️' : '🙋'} {who}</span>
            <span className="num"><b className="text-sun">{'★'.repeat(r.stars)}</b><span className="text-line">{'★'.repeat(5 - r.stars)}</span> <span className="text-xs text-mut">{ago(r.at, Date.now(), lang)}</span></span></div>
        })}</div> : <p className="text-sm text-mut">{t('لسه مفيش تقييمات في الفترة دي', 'No ratings in this period yet')}</p>}
      </section>

      <section data-tour="od-cash"><h2 className="text-[26px] mb-3">{t('الكاش اللي مع الفريق', 'Cash held by staff')}</h2>
        <div className="grid gap-2.5" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))' }}>
          {cashHolders.map((p) => {
            const d = snap.debts[p.id] ?? 0
            return <div key={p.id} className="bg-soft rounded-2xl p-3 grid justify-items-center gap-1 text-center"><Avatar person={p} size={52} /><b>{nm(p)}</b>
              <span className="font-display text-3xl text-tom num">{money(d, lang)}</span>
              <button className="btn btn-sm" disabled={d <= 0} onClick={() => settle(p.id)}>{t('استلمت منه', 'Received')}</button></div>
          })}
        </div>
        {s.settlements.length > 0 && <p className="text-xs text-mut mt-2">{t('آخر استلام: ', 'Recent: ')}{s.settlements.slice(0, 4).map((x) => `${nm((staff.data ?? []).find((p) => p.id === x.staff_id))} ${money(Number(x.amount), lang)} (${ago(x.created_at, Date.now(), lang)})`).join(' · ')}</p>}
      </section>
    </div>
  )
}
