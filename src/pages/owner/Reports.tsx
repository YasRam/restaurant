import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useLang } from '../../lib/i18n'
import { api, type StaffStats } from '../../lib/api'
import { money } from '../../lib/format'
import { useStaff } from '../../hooks/data'
import { Avatar, Loading, Seg } from '../../components/ui'
import type { Role } from '../../lib/types'

type Period = 'today' | 'week' | 'month'

function range(p: Period): [Date, Date] {
  const to = new Date()
  const from = new Date(); from.setHours(0, 0, 0, 0)
  if (p === 'week') from.setDate(from.getDate() - 6)
  if (p === 'month') from.setDate(from.getDate() - 29)
  return [from, to]
}

/** what each person did in the period: tables, guests, dishes, deliveries, cash, rating */
export default function Reports() {
  const { t, nm, lang } = useLang()
  const [period, setPeriod] = useState<Period>('today')
  const staff = useStaff()
  const rep = useQuery({ queryKey: ['staff-report', period], queryFn: () => api.staffReport(...range(period)) })
  if (!staff.data || !rep.data) return <Loading />
  const min = (x: number | null) => (x == null ? '—' : `${Math.round(x)} ${t('د', 'min')}`)
  const lines = (r: Role, s: StaffStats): [string, string][] => {
    const rows: [string, string][] = []
    if (r === 'waiter' || r === 'owner' || r === 'supervisor') rows.push(
      [t('ترابيزات خدمها', 'Tables served'), String(s.tables)], [t('أفراد', 'Guests'), String(s.guests)],
      [t('أطباق قدّمها', 'Dishes served'), String(s.served)], [t('أوردرات أخدها', 'Orders taken'), String(s.orders_taken)],
      [t('نداءات رد عليها', 'Calls answered'), String(s.calls)], [t('متوسط الرد', 'Avg response'), min(s.avg_call_min)])
    if (r === 'chef') rows.push(
      [t('أطباق طبخها', 'Dishes cooked'), String(s.cooked)], [t('متوسط وقت الطبق', 'Avg cook time'), min(s.avg_cook_min)],
      [t('الوقت المكتوب في المنيو', 'Menu time'), min(s.planned_cook_min)])
    if (r === 'driver') rows.push(
      [t('توصيلات', 'Deliveries'), String(s.deliveries)], [t('متوسط التوصيل', 'Avg delivery'), min(s.avg_delivery_min)])
    if (r === 'cashier' || r === 'waiter' || r === 'driver') rows.push([t('كاش حصّله', 'Cash collected'), money(s.cash, lang)])
    if (r === 'cashier' || r === 'waiter') rows.push([t('ترابيزات/أوردرات قفلها', 'Closed'), String(s.closed)])
    rows.push([t('التقييم', 'Rating'), s.rating == null ? '—' : `★ ${s.rating.toFixed(1)} (${s.ratings})`])
    return rows
  }
  const roleName: Record<Role, string> = { owner: t('صاحب المطعم', 'Owner'), supervisor: t('مشرف', 'Supervisor'), chef: t('طباخ', 'Chef'), waiter: t('ويتر', 'Waiter'), cashier: t('كاشير', 'Cashier'), driver: t('دليفري', 'Rider') }
  const people = staff.data.filter((p) => p.active && rep.data[p.id])
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap justify-between items-center gap-3">
        <h1 data-tour="or-top" className="text-[34px]">{t('تقرير الفريق', 'Team report')}</h1>
        <Seg value={period} onChange={setPeriod} options={[['today', t('النهارده', 'Today')], ['week', t('آخر ٧ أيام', 'Last 7 days')], ['month', t('آخر ٣٠ يوم', 'Last 30 days')]]} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 items-start">
        {people.map((p) => (
          <article key={p.id} className="card grid gap-2">
            <div className="flex items-center gap-2"><Avatar person={p} size={36} /><div><b>{nm(p)}</b><div className="text-xs text-mut">{roleName[p.role]}</div></div></div>
            <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
              {lines(p.role, rep.data[p.id]).map(([k, v]) => <div key={k} className="contents"><dt className="text-mut">{k}</dt><dd className="font-semibold num text-end">{v}</dd></div>)}
            </dl>
          </article>
        ))}
      </div>
    </div>
  )
}
