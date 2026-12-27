import { useLang } from '../lib/i18n'
import { api } from '../lib/api'
import { money } from '../lib/format'
import { Badge } from './ui'
import type { Snapshot } from '../lib/types'

/** guests at tables who asked to pay cash */
export function CashQueue({ snap, run }: { snap: Snapshot; run: (fn: () => Promise<unknown>, ok?: string) => Promise<void> }) {
  const { t, lang } = useLang()
  const dine = new Map(snap.sessions.filter((s) => s.kind === 'dine').map((s) => [s.id, s]))
  const cash = snap.payments.filter((p) => p.status === 'pending' && dine.has(p.session_id))
  return (
    <section data-tour="cash-queue" className="col"><h2 className="text-2xl flex justify-between">{t('كاش مستني تحصيل', 'Cash to collect')}<Badge n={cash.length} /></h2>
      {cash.length ? cash.map((p) => {
        const g = snap.guests.find((x) => x.id === p.guest_id)
        return (
          <article key={p.id} className="ticket ticket-hot">
            <div className="flex justify-between items-baseline"><span className="font-display text-[26px] leading-none">{t('ترابيزة ', 'Table ')}{dine.get(p.session_id)?.table_label}</span><b className="num">{money(p.amount, lang)}</b></div>
            <div className="text-xs text-mut">{g ? g.name : t('الحساب كله', 'Whole bill')}</div>
            <button className="btn btn-sm btn-pri" onClick={() => run(() => api.collectCash(p.session_id, p.guest_id), t('اتسجل على حسابك', 'Recorded on your cash'))}>{t('استلمت الكاش', 'Collected')}</button>
          </article>
        )
      }) : <p className="text-sm text-mut">—</p>}
    </section>
  )
}
