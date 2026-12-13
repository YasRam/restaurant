import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api } from '../lib/api'
import { useLang } from '../lib/i18n'
import { money, minutes } from '../lib/format'
import { mediaUrl } from '../lib/supabase'
import { DishPhoto, Seg, Sheet } from './ui'
import type { CartLine, Guest, Menu, MenuItem } from '../lib/types'

export function MenuBrowser({ menu, onPick }: { menu: Menu; onPick: (item: MenuItem) => void }) {
  const { t, nm, lang } = useLang()
  const cats = menu.categories.filter((c) => c.active && menu.items.some((i) => i.category_id === c.id && i.active))
  const [cat, setCat] = useState<number>(cats[0]?.id ?? 0)
  const items = menu.items.filter((i) => i.category_id === cat && i.active)
  // what other guests order most and rate best, from the last weeks
  const hl = useQuery({ queryKey: ['highlights'], queryFn: api.highlights, staleTime: 10 * 60_000 })
  const popular = new Set(hl.data?.popular ?? [])
  const rating = (id: string) => hl.data?.ratings[id]
  const strip = (title: string, ids: string[]) => {
    const list = ids.map((id) => menu.byId[id]).filter((m) => m && m.active && m.available)
    if (!list.length) return null
    return (
      <section className="mt-3">
        <h2 className="text-xl mb-2">{title}</h2>
        <div className="flex gap-2.5 overflow-x-auto pb-1 -mx-1 px-1">
          {list.map((m) => (
            <button key={m.id} onClick={() => onPick(m)} className="shrink-0 w-36 text-start card p-2 grid gap-1 hover:border-mut">
              <DishPhoto path={m.photo_path} />
              <b className="text-sm leading-snug">{nm(m)}</b>
              <span className="text-xs text-mut num">{money(m.price, lang)}{rating(m.id) && ` · ★ ${rating(m.id)!.avg}`}</span>
            </button>
          ))}
        </div>
      </section>
    )
  }
  return (
    <div>
      {strip(t('الأكثر طلباً', 'Most ordered'), hl.data?.popular ?? [])}
      {strip(t('الأعلى تقييماً', 'Top rated'), hl.data?.top_rated ?? [])}
      <div className="flex gap-2 overflow-x-auto py-3 -mx-1 px-1">
        {cats.map((c) => (
          <button key={c.id} onClick={() => setCat(c.id)} aria-pressed={cat === c.id}
            className={`shrink-0 rounded-full px-4 min-h-[42px] font-semibold border-[1.5px] ${cat === c.id ? 'bg-ink text-white border-ink' : 'bg-white border-line'}`}>
            {nm(c)}
          </button>
        ))}
      </div>
      <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 360px), 1fr))' }}>
        {items.map((m) => (
          <button key={m.id} onClick={() => m.available && onPick(m)} disabled={!m.available}
            className="grid grid-cols-[112px_minmax(0,1fr)] gap-3 items-start text-start card p-2.5 hover:border-mut disabled:opacity-55">
            <DishPhoto path={m.photo_path} />
            <div>
              <div className="flex items-start justify-between gap-2">
                <h3 className="font-sans font-bold text-[17px] leading-snug">{nm(m)}</h3>
                <span className="num font-bold">{money(m.price, lang)}</span>
              </div>
              <div className="flex flex-wrap gap-x-3 text-[13px] text-mut mt-0.5">
                <span className="num">{t('التحضير', 'Prep')} {minutes(m.prep, lang)}</span>
                <span className="num">{t('ضريبة', 'VAT')} {money(m.price * (m.vat_pct ?? menu.settings.vat_pct) / 100, lang)}</span>
                {rating(m.id) && <span className="num">★ {rating(m.id)!.avg}</span>}
                {popular.has(m.id) && <span className="pill bg-sun/30 text-ink">{t('الأكثر طلباً', 'Popular')}</span>}
                {!m.available && <span className="text-tom font-semibold">{t('خلص النهارده', 'Sold out')}</span>}
              </div>
              <p className="text-[13px] text-mut mt-1">{m.ingredients.map((i) => nm(i)).join(t('، ', ', '))}</p>
            </div>
          </button>
        ))}
      </div>
    </div>
  )
}

function Spin({ paths }: { paths: string[] }) {
  const { t } = useLang()
  const [i, setI] = useState(0)
  const drag = useRef<{ x: number; i: number } | null>(null)
  const urls = useMemo(() => paths.map((p) => mediaUrl(p)!), [paths])
  useEffect(() => { urls.forEach((u) => { const im = new Image(); im.src = u }) }, [urls])
  const n = urls.length
  const set = (k: number) => setI(((k % n) + n) % n)
  return (
    <>
      <div className="absolute inset-0 touch-none cursor-grab"
        onPointerDown={(e) => { drag.current = { x: e.clientX, i }; (e.target as HTMLElement).setPointerCapture(e.pointerId) }}
        onPointerMove={(e) => { if (drag.current) set(drag.current.i + Math.round((e.clientX - drag.current.x) / 28)) }}
        onPointerUp={() => (drag.current = null)}>
        <img src={urls[i]} alt="" draggable={false} className="w-full h-full object-cover select-none" />
      </div>
      <div className="absolute bottom-2.5 inset-x-3 flex items-center justify-between gap-2 text-[13px] font-semibold text-sunk">
        <span>{t('اسحب يمين وشمال', 'Drag sideways')}</span>
        <input type="range" min={0} max={n - 1} value={i} onChange={(e) => set(+e.target.value)} className="accent-herb flex-1 max-w-[220px]" aria-label="360" />
      </div>
    </>
  )
}

export function DishSheet({ item, menu, others, onClose, onAdd }: {
  item: MenuItem | null; menu: Menu; others: Guest[]; onClose: () => void; onAdd: (line: CartLine) => void
}) {
  const { t, nm, lang } = useLang()
  const [view, setView] = useState<'photo' | 'spin'>('photo')
  const [qty, setQty] = useState(1)
  const [mods, setMods] = useState<number[]>([])
  const [removed, setRemoved] = useState<number[]>([])
  const [share, setShare] = useState<string[]>([])
  const [note, setNote] = useState('')
  useEffect(() => { setView('photo'); setQty(1); setMods([]); setRemoved([]); setShare([]); setNote('') }, [item?.id])
  if (!item) return null
  const toggle = <T,>(arr: T[], v: T) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v])
  const unit = item.price + item.modifiers.filter((m) => mods.includes(m.id)).reduce((a, m) => a + m.price, 0)
  const vat = item.vat_pct ?? menu.settings.vat_pct
  const course = menu.categories.find((c) => c.id === item.category_id)?.course ?? 3

  return (
    <Sheet open onClose={onClose} title={nm(item)}>
      <div className="relative rounded-2xl overflow-hidden aspect-[4/3] ph">
        {view === 'photo' || !item.spin_paths.length
          ? (mediaUrl(item.photo_path) && <img src={mediaUrl(item.photo_path)!} alt="" className="w-full h-full object-cover" />)
          : <Spin paths={item.spin_paths} />}
        {item.spin_paths.length > 0 && (
          <div className="absolute top-2.5 start-2.5"><Seg value={view} onChange={setView} options={[['photo', t('صورة', 'Photo')], ['spin', '360°']]} /></div>
        )}
      </div>
      <div className="flex flex-wrap gap-x-4 text-sm text-mut mt-3">
        <span className="num">{money(item.price, lang)}</span>
        <span className="num">{t('ضريبة', 'VAT')} {vat}% = {money(item.price * vat / 100, lang)}</span>
        <span className="num">{t('التحضير', 'Prep')} {minutes(item.prep, lang)}</span>
        <span>{item.stages.map((s) => `${nm(s)} ${s.minutes}`).join(' ← ')}</span>
      </div>
      {(lang === 'en' ? item.desc_en : item.desc_ar) && <p className="mt-2">{lang === 'en' ? item.desc_en : item.desc_ar}</p>}

      <p className="label mt-4">{t('المكونات', 'Ingredients')} <span className="text-mut text-xs font-normal">{t('(الأساسي مقفول، الجانبي تقدر تشيله)', '(core is fixed, sides can be removed)')}</span></p>
      {item.ingredients.map((g) => (
        <label key={g.id} className={`flex items-center gap-3 py-2.5 border-b border-line min-h-[44px] ${g.is_core ? 'text-mut' : 'cursor-pointer'}`}>
          <input type="checkbox" className="w-5 h-5 accent-herb" checked={!removed.includes(g.id)} disabled={g.is_core}
            onChange={() => setRemoved(toggle(removed, g.id))} />
          <span>{nm(g)}</span>
          {g.is_core && <span className="ms-auto text-xs">{t('أساسي', 'core')}</span>}
        </label>
      ))}
      {item.modifiers.some((m) => m.active) && <p className="label mt-4">{t('إضافات وبدائل', 'Add-ons & swaps')}</p>}
      {item.modifiers.filter((m) => m.active).map((m) => (
        <label key={m.id} className="flex items-center gap-3 py-2.5 border-b border-line min-h-[44px] cursor-pointer">
          <input type="checkbox" className="w-5 h-5 accent-herb" checked={mods.includes(m.id)} onChange={() => setMods(toggle(mods, m.id))} />
          <span>{nm(m)}</span>
          <span className="ms-auto num text-sm">{m.price ? `+${money(m.price, lang)}` : t('مجاناً', 'free')}</span>
        </label>
      ))}
      {others.length > 0 && (
        <>
          <p className="label mt-4">{t('قسّمه مع', 'Share it with')}</p>
          {others.map((g) => (
            <label key={g.id} className="flex items-center gap-3 py-2.5 border-b border-line min-h-[44px] cursor-pointer">
              <input type="checkbox" className="w-5 h-5 accent-herb" checked={share.includes(g.id)} onChange={() => setShare(toggle(share, g.id))} />
              <span>{g.name}</span>
            </label>
          ))}
        </>
      )}
      <label className="grid gap-1.5 mt-4">
        <span className="label">{t('ملاحظة للطباخ', 'Note for the chef')}</span>
        <textarea className="input min-h-[64px]" maxLength={120} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('مثلاً: الصوص على جنب', 'e.g. sauce on the side')} />
      </label>
      <div className="flex items-center gap-3 sticky -bottom-5 bg-white py-3 mt-2">
        <div className="inline-flex items-center border-[1.5px] border-line rounded-xl">
          <button className="w-11 h-11 text-xl" onClick={() => setQty(Math.max(1, qty - 1))} aria-label="-">−</button>
          <b className="min-w-8 text-center num">{qty}</b>
          <button className="w-11 h-11 text-xl" onClick={() => setQty(Math.min(20, qty + 1))} aria-label="+">+</button>
        </div>
        <button className="btn btn-pri flex-1 justify-between" onClick={() => onAdd({
          key: crypto.randomUUID(), item_id: item.id, qty, modifier_ids: mods, removed_ids: removed, note: note.trim(), share_with: share, course,
        })}>
          <span>{t('ضيف للسلة', 'Add to cart')}</span><span className="num">{money(unit * qty, lang)}</span>
        </button>
      </div>
    </Sheet>
  )
}

export function lineText(line: { modifier_ids: number[]; removed_ids: number[]; note: string | null }, item: MenuItem | undefined, nm: (x: { name_ar: string; name_en: string }) => string, t: (a: string, e: string) => string) {
  if (!item) return null
  return (
    <span className="flex flex-wrap gap-x-2.5 text-sm">
      {line.removed_ids.map((id) => { const g = item.ingredients.find((x) => x.id === id); return g && <s key={'r' + id} className="text-tom">{t('بدون ', 'No ')}{nm(g)}</s> })}
      {line.modifier_ids.map((id) => { const m = item.modifiers.find((x) => x.id === id); return m && <b key={'m' + id} className="text-herb font-semibold">+ {nm(m)}</b> })}
      {line.note && <span className="text-mut">«{line.note}»</span>}
    </span>
  )
}
