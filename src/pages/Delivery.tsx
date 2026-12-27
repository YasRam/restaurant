import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { useLang } from '../lib/i18n'
import { errorText } from '../lib/api'
import { money } from '../lib/format'
import { useLive, useMenu, useNow } from '../hooks/data'
import { HandCard } from '../components/HandCard'
import { stepOf } from '../components/Shell'
import { Badge, Loading } from '../components/ui'

export default function Delivery() {
  const { t, lang } = useLang()
  const live = useLive()
  const menu = useMenu()
  const qc = useQueryClient()
  const now = useNow(live.data?.offset ?? 0, 15000)
  const snap = live.data?.snap
  if (!snap || !menu.data) return <Loading />
  const me = snap.me.staff_id!
  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    try { await fn(); if (ok) toast.success(ok); await qc.invalidateQueries({ queryKey: ['live'] }) } catch (e) { toast.error(errorText(e, lang)) }
  }
  const all = snap.sessions.filter((s) => s.kind === 'delivery' && s.confirmed_at && stepOf(snap, s.id) >= 0)
  const ready = all.filter((s) => stepOf(snap, s.id) === 2)
  const mine = all.filter((s) => s.rider_id === me)
  const cooking = all.filter((s) => stepOf(snap, s.id) < 2)
  const others = all.filter((s) => s.rider_id && s.rider_id !== me)
  const card = (s: (typeof all)[number]) => <HandCard key={s.id} s={s} snap={snap} menu={menu.data!} now={now} run={run} as="driver" />
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <h1 className="text-[40px]">{t('الدليفري', 'Delivery')}</h1>
        <div className="card flex items-center gap-3 py-2"><span className="label">{t('كاش معاك (دين عليك)', 'Cash on you (owed)')}</span><span className="font-display text-3xl text-tom num">{money(snap.debts[me] ?? 0, lang)}</span></div>
      </div>
      <div className="board">
        <section data-tour="d-ready" className="col"><h2 className="text-2xl flex justify-between">{t('جاهز للتوصيل', 'Ready to go')}<Badge n={ready.length} /></h2>{ready.length ? ready.map(card) : <p className="text-sm text-mut">{t('مفيش أوردرات جاهزة', 'Nothing ready')}</p>}</section>
        <section data-tour="d-mine" className="col"><h2 className="text-2xl flex justify-between">{t('معايا في الطريق', 'With me')}<Badge n={mine.length} tone="herb" /></h2>{mine.length ? mine.map(card) : <p className="text-sm text-mut">—</p>}</section>
        <section data-tour="d-cooking" className="col"><h2 className="text-2xl">{t('لسه في المطبخ', 'Still cooking')}</h2>{cooking.length ? cooking.map(card) : <p className="text-sm text-mut">—</p>}
          {others.length > 0 && <><h2 className="text-2xl mt-2">{t('مع طيار تاني', 'With another rider')}</h2>{others.map(card)}</>}</section>
      </div>
      <p className="text-xs text-mut mt-4">{t('أي كاش تحصّله من العميل بيتسجل دين عليك لحد ما تسلّمه لصاحب المطعم.', 'Cash you collect is recorded as owed by you until you hand it to the owner.')}</p>
    </div>
  )
}
