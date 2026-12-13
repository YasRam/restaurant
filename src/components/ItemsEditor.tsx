import { useState } from 'react'
import { useLang } from '../lib/i18n'
import { api } from '../lib/api'
import type { Guest, Menu, OrderItem } from '../lib/types'

/** the waiter's view of what a table ordered: change quantity or note before cooking, or cancel */
export function ItemsEditor({ items, guests, menu, run }: {
  items: OrderItem[]; guests: Guest[]; menu: Menu; run: (fn: () => Promise<unknown>, ok?: string) => Promise<void>
}) {
  const { t, nm } = useLang()
  const [noteFor, setNoteFor] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const label = { queued: t('مستني', 'Waiting'), cooking: t('بيتحضّر', 'Cooking'), ready: t('جاهز', 'Ready'), served: t('اتقدّم', 'Served'), cancelled: t('اتلغى', 'Cancelled') }
  if (!items.length) return <p className="text-sm text-mut">{t('مفيش طلبات', 'No orders')}</p>
  return (
    <div className="grid">
      {items.map((i) => {
        const open = i.status === 'queued' || i.status === 'cooking'
        return (
          <div key={i.id} className={`py-2 border-b border-line last:border-0 grid gap-1.5 ${i.status === 'cancelled' ? 'opacity-50' : ''}`}>
            <div className="flex justify-between gap-2 items-center">
              <span className={i.status === 'cancelled' ? 'line-through' : ''}>{i.qty}× {nm(menu.byId[i.item_id])} <span className="text-xs text-mut">{guests.find((g) => g.id === i.guest_id)?.name}</span></span>
              <span className={`pill ${i.status === 'ready' ? 'bg-tom text-white' : i.status === 'served' || i.status === 'cancelled' ? 'bg-soft text-mut' : 'bg-sun/30'}`}>{label[i.status]}</span>
            </div>
            {i.note && <span className="text-xs text-mut">«{i.note}»</span>}
            {open && (
              <div className="flex flex-wrap gap-1.5 items-center">
                {i.status === 'queued' && (
                  <span className="inline-flex items-center border-[1.5px] border-line rounded-lg">
                    <button className="w-9 h-9" disabled={i.qty <= 1} aria-label="-" onClick={() => run(() => api.editItem(i.id, i.qty - 1, null))}>−</button>
                    <b className="min-w-6 text-center num">{i.qty}</b>
                    <button className="w-9 h-9" aria-label="+" onClick={() => run(() => api.editItem(i.id, i.qty + 1, null))}>+</button>
                  </span>
                )}
                <button className="btn btn-sm" onClick={() => { setNoteFor(noteFor === i.id ? null : i.id); setNote(i.note ?? '') }}>{t('ملاحظة', 'Note')}</button>
                <button className="btn btn-sm" onClick={() => run(() => api.cancelItem(i.id), t('الصنف اتلغى', 'Dish cancelled'))}>{t('إلغاء الصنف', 'Cancel dish')}</button>
              </div>
            )}
            {noteFor === i.id && (
              <div className="flex gap-2">
                <input className="input" maxLength={120} value={note} onChange={(e) => setNote(e.target.value)} aria-label={t('ملاحظة', 'Note')} />
                <button className="btn btn-sm btn-pri" onClick={() => run(async () => { await api.editItem(i.id, null, note); setNoteFor(null) }, t('اتعدّل', 'Updated'))}>{t('احفظ', 'Save')}</button>
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
