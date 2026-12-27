import { useLang } from '../lib/i18n'
import { api } from '../lib/api'
import { ago } from '../lib/format'
import { useStaff } from '../hooks/data'
import { Avatar, Badge } from './ui'
import type { Menu, Snapshot } from '../lib/types'

/** questions from the kitchen; the waiter asks the guest and answers here */
export function KitchenMessages({ snap, menu, now, run }: { snap: Snapshot; menu: Menu; now: number; run: (fn: () => Promise<unknown>, ok?: string) => Promise<void> }) {
  const { t, nm, lang } = useLang()
  const staff = useStaff()
  const open = snap.messages.filter((m) => m.answer == null)
  return (
    <section data-tour="kitchen-msgs" className="col"><h2 className="text-2xl flex justify-between">{t('رسايل المطبخ', 'From the kitchen')}<Badge n={open.length} /></h2>
      {open.length ? open.map((m) => {
        const oi = snap.items.find((i) => i.id === m.order_item_id)
        const s = snap.sessions.find((x) => x.id === m.session_id)
        const chef = staff.data?.find((p) => p.id === m.chef_id)
        const guest = snap.guests.find((g) => g.id === oi?.guest_id)
        return (
          <article key={m.id} className="ticket ticket-hot">
            <div className="flex justify-between items-baseline">
              <span className="font-display text-[22px] leading-none">{s?.kind === 'dine' ? `${t('ترابيزة ', 'Table ')}${s.table_label}` : `#${s?.order_no}`}</span>
              <span className="text-xs text-mut">{ago(m.created_at, now, lang)}</span>
            </div>
            <div className="flex items-center gap-1.5 text-xs text-mut">{chef && <Avatar person={chef} size={22} />}{chef ? nm(chef) : ''} · {oi && nm(menu.byId[oi.item_id])} · {guest?.name}</div>
            <p>{m.body}</p>
            <p className="text-xs text-mut">{t('اسأل الزبون واختار رده:', 'Ask the guest and pick the answer:')}</p>
            <div className="flex flex-wrap gap-2">{m.options.map((o, i) => (
              <button key={i} className={`btn btn-sm ${i ? '' : 'btn-pri'}`} onClick={() => run(() => api.answerKitchen(m.id, i), t('الرد وصل المطبخ', 'Sent to the kitchen'))}>{nm(o)}</button>
            ))}</div>
          </article>
        )
      }) : <p className="text-sm text-mut">—</p>}
    </section>
  )
}
