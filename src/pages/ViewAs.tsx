import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { useLang } from '../lib/i18n'
import { api, errorText } from '../lib/api'
import { ago, initial, money } from '../lib/format'
import { useLive, useNow, useStaff } from '../hooks/data'
import { HOME } from '../components/Shell'
import { useTables } from './Floor'
import { Avatar, Loading, Sheet } from '../components/ui'

/** the supervisor's home: jump into any customer's screen, or start a new one */
export default function ViewAs() {
  const { t, nm, lang } = useLang()
  const live = useLive()
  const staff = useStaff()
  const tables = useTables()
  const nav = useNavigate()
  const qc = useQueryClient()
  const now = useNow(live.data?.offset ?? 0, 30000)
  const [newAt, setNewAt] = useState<{ code: string; label: number } | null>(null)
  const [name, setName] = useState('')
  const snap = live.data?.snap
  if (!snap) return <Loading />

  const actAs = async (id: string, to: string) => {
    try { await api.actAs(id); await qc.invalidateQueries(); nav(to) } catch (e) { toast.error(errorText(e, lang)) }
  }
  const join = async () => {
    if (!newAt) return
    try {
      const r = await api.joinTable(newAt.code, name.trim() || t('زبون تجربة', 'Test guest'))
      await qc.invalidateQueries({ queryKey: ['live'] })
      nav(`/o/${r.session_id}?as=${r.guest_id}`)
    } catch (e) { toast.error(errorText(e, lang)) }
  }
  const label = (k: string, no: number, tl: number | null) => k === 'dine' ? `${t('ترابيزة ', 'Table ')}${tl}` : k === 'takeaway' ? `${t('تيك أواي #', 'Takeaway #')}${no}` : `${t('ديليفري #', 'Delivery #')}${no}`

  return (
    <div className="grid gap-8">
      <section>
        <h1 className="text-[40px]">{t('شوف الأبليكيشن من عين أي حد', 'See the app as anyone')}</h1>
        <p className="text-mut">{t('اختار عامل تبقى مكانه، أو زبون تدخل على شاشته. الشريط اللي فوق بيرجعك في أي وقت.', 'Pick a staff member to act as, or a customer to open their screen. The bar above brings you back anytime.')}</p>
      </section>

      <section>
        <h2 className="text-[26px] mb-3">{t('العاملين', 'Staff')}</h2>
        <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))' }}>
          {staff.data?.filter((p) => p.active && p.role !== 'supervisor').map((p) => (
            <button key={p.id} onClick={() => actAs(p.id, HOME[p.role])} className="card grid justify-items-center gap-1.5 hover:border-herb">
              <Avatar person={p} size={64} /><b>{nm(p)}</b>
              <span className="text-xs text-mut">{({ owner: t('صاحب المطعم', 'Owner'), chef: t('طباخ', 'Chef'), waiter: t('ويتر', 'Waiter'), driver: t('طيار دليفري', 'Rider'), supervisor: '' } as const)[p.role]}</span>
            </button>
          ))}
        </div>
      </section>

      <section>
        <h2 className="text-[26px] mb-3">{t('الزباين دلوقتي', 'Customers now')}</h2>
        {snap.sessions.length === 0 && <p className="text-mut">{t('مفيش أوردرات مفتوحة.', 'No open orders.')}</p>}
        <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 300px), 1fr))' }}>
          {snap.sessions.map((s) => (
            <div key={s.id} className="card grid gap-2">
              <div className="flex justify-between items-baseline"><b className="font-display font-normal text-2xl">{label(s.kind, s.order_no, s.table_label)}</b><span className="text-xs text-mut">{ago(s.opened_at, now, lang)} · <span className="num">{money(s.bill.total, lang)}</span></span></div>
              <div className="flex flex-wrap gap-2">{snap.guests.filter((g) => g.session_id === s.id).map((g) => (
                <Link key={g.id} to={`/o/${s.id}?as=${g.id}`} className="inline-flex items-center gap-1.5 bg-soft border border-line rounded-full ps-1 pe-3 min-h-[36px] text-sm hover:border-herb">
                  <i className="w-6 h-6 rounded-full bg-herb text-white grid place-items-center not-italic font-bold text-xs">{initial(g.name)}</i>{t('ادخل كـ ', 'Open as ')}{g.name}</Link>
              ))}</div>
            </div>
          ))}
        </div>
      </section>

      <section>
        <h2 className="text-[26px] mb-3">{t('زبون جديد', 'New customer')}</h2>
        <div className="flex flex-wrap gap-2">
          {tables.data?.filter((x) => x.active).map((x) => (
            <button key={x.id} className="btn" onClick={() => setNewAt({ code: x.code, label: x.label })}>{t('على ترابيزة ', 'At table ')}{x.label}</button>
          ))}
          <Link className="btn btn-pri" to="/">{t('تيك أواي أو ديليفري', 'Takeaway or delivery')}</Link>
        </div>
      </section>

      <Sheet open={!!newAt} onClose={() => setNewAt(null)} title={`${t('ترابيزة ', 'Table ')}${newAt?.label ?? ''}`}>
        <label className="grid gap-1.5"><span className="label">{t('اسم الزبون', 'Customer name')}</span>
          <input className="input" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} placeholder={t('زبون تجربة', 'Test guest')} /></label>
        <button className="btn btn-pri w-full mt-3" onClick={join}>{t('ادخل كزبون', 'Enter as customer')}</button>
      </Sheet>
    </div>
  )
}
