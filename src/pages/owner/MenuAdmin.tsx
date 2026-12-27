import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { useLang } from '../../lib/i18n'
import { api, errorText } from '../../lib/api'
import { money, minutes } from '../../lib/format'
import { uploadImage } from '../../lib/media'
import { mediaUrl } from '../../lib/supabase'
import { useMenu } from '../../hooks/data'
import { DishPhoto, Loading, Sheet } from '../../components/ui'
import type { Category, MenuItem } from '../../lib/types'

interface Row { id?: number; name_ar: string; name_en: string }
interface Draft {
  id?: string; category_id: number; name_ar: string; name_en: string; desc_ar: string; desc_en: string; price: string; vat_pct: string
  photo_path: string | null; spin_paths: string[]
  stages: (Row & { minutes: string })[]; ingredients: (Row & { is_core: boolean })[]; modifiers: (Row & { price: string })[]
}

const fromItem = (m: MenuItem): Draft => ({
  id: m.id, category_id: m.category_id, name_ar: m.name_ar, name_en: m.name_en, desc_ar: m.desc_ar ?? '', desc_en: m.desc_en ?? '',
  price: String(m.price), vat_pct: m.vat_pct == null ? '' : String(m.vat_pct), photo_path: m.photo_path, spin_paths: m.spin_paths,
  stages: m.stages.map((s) => ({ name_ar: s.name_ar, name_en: s.name_en, minutes: String(s.minutes) })),
  ingredients: m.ingredients.map((i) => ({ id: i.id, name_ar: i.name_ar, name_en: i.name_en, is_core: i.is_core })),
  modifiers: m.modifiers.filter((x) => x.active).map((x) => ({ id: x.id, name_ar: x.name_ar, name_en: x.name_en, price: String(x.price) })),
})
const blank = (cat: number): Draft => ({
  category_id: cat, name_ar: '', name_en: '', desc_ar: '', desc_en: '', price: '', vat_pct: '', photo_path: null, spin_paths: [],
  stages: [{ name_ar: 'التحضير', name_en: 'Preparation', minutes: '5' }, { name_ar: 'التقديم', name_en: 'Serving', minutes: '1' }],
  ingredients: [], modifiers: [],
})

export default function MenuAdmin() {
  const { t, nm, lang } = useLang()
  const menu = useMenu()
  const qc = useQueryClient()
  const [draft, setDraft] = useState<Draft | null>(null)
  const [cat, setCat] = useState<Partial<Category> | null>(null)
  if (!menu.data) return <Loading />
  const m = menu.data
  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    try { await fn(); if (ok) toast.success(ok); await qc.invalidateQueries({ queryKey: ['menu'] }) } catch (e) { toast.error(errorText(e, lang)) }
  }

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 data-tour="om-top" className="text-[40px]">{t('المنيو', 'Menu')}</h1>
        <div className="flex gap-2"><button className="btn" onClick={() => setCat({ name_ar: '', name_en: '', course: 3, sort: m.categories.length + 1 })}>{t('قسم جديد', 'New section')}</button>
          <button className="btn btn-pri" onClick={() => setDraft(blank(m.categories[0]?.id ?? 1))}>{t('أكلة جديدة', 'New dish')}</button></div>
      </div>
      {m.categories.map((c) => (
        <section key={c.id}>
          <div className="flex items-center gap-3 mb-2"><h2 className={`text-[26px] ${c.active ? '' : 'text-mut line-through'}`}>{nm(c)}</h2>
            <button className="text-sm underline text-mut" onClick={() => setCat(c)}>{t('تعديل', 'Edit')}</button></div>
          <div className="grid gap-2.5" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 340px), 1fr))' }}>
            {m.items.filter((i) => i.category_id === c.id).map((i) => (
              <div key={i.id} className={`card p-2.5 grid grid-cols-[88px_minmax(0,1fr)] gap-3 ${i.active ? '' : 'opacity-50'}`}>
                <DishPhoto path={i.photo_path} />
                <div className="grid gap-1.5">
                  <div className="flex justify-between gap-2"><b>{nm(i)}</b><span className="num">{money(i.price, lang)}</span></div>
                  <span className="text-xs text-mut">{minutes(i.prep, lang)} · {i.stages.length} {t('مراحل', 'stages')} · {i.spin_paths.length ? '360°' : t('صورة بس', 'photo only')}</span>
                  <div className="flex flex-wrap gap-1.5">
                    <button className="btn btn-sm" onClick={() => setDraft(fromItem(i))}>{t('تعديل', 'Edit')}</button>
                    <button className={`btn btn-sm ${i.available ? '' : 'btn-acc'}`} onClick={() => run(() => api.itemFlags(i.id, null, !i.available))}>{i.available ? t('خلص النهارده', 'Mark sold out') : t('رجّعه متاح', 'Back in stock')}</button>
                    <button className="btn btn-sm" onClick={() => run(() => api.itemFlags(i.id, !i.active, null))}>{i.active ? t('شيله من المنيو', 'Hide') : t('رجّعه للمنيو', 'Show')}</button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      ))}
      {draft && <Editor draft={draft} setDraft={setDraft} categories={m.categories} onSave={(p) => run(async () => { await api.upsertItem(p); setDraft(null) }, t('اتحفظ', 'Saved'))} />}
      <Sheet open={!!cat} onClose={() => setCat(null)} title={cat?.id ? t('تعديل القسم', 'Edit section') : t('قسم جديد', 'New section')}>
        {cat && <div className="grid gap-3">
          <Field label={t('الاسم بالعربي', 'Arabic name')} value={cat.name_ar ?? ''} onChange={(v) => setCat({ ...cat, name_ar: v })} />
          <Field label={t('الاسم بالإنجليزي', 'English name')} value={cat.name_en ?? ''} onChange={(v) => setCat({ ...cat, name_en: v })} ltr />
          <label className="grid gap-1.5"><span className="label">{t('ترتيبه في الأكل', 'Course')}</span>
            <select className="input" value={cat.course ?? 3} onChange={(e) => setCat({ ...cat, course: +e.target.value })}>
              {[t('مشروبات', 'Drinks'), t('مقبلات', 'Starters'), t('أساسي', 'Mains'), t('حلو', 'Dessert')].map((x, i) => <option key={i} value={i + 1}>{i + 1}. {x}</option>)}</select></label>
          {cat.id && <label className="flex items-center gap-2"><input type="checkbox" className="w-5 h-5 accent-herb" checked={cat.active ?? true} onChange={(e) => setCat({ ...cat, active: e.target.checked })} />{t('ظاهر في المنيو', 'Visible on the menu')}</label>}
          <button className="btn btn-pri" onClick={() => run(async () => { await api.upsertCategory(cat as Record<string, unknown>); setCat(null) }, t('اتحفظ', 'Saved'))}>{t('احفظ', 'Save')}</button>
        </div>}
      </Sheet>
    </div>
  )
}

function Field({ label, value, onChange, ltr, type = 'text' }: { label: string; value: string; onChange: (v: string) => void; ltr?: boolean; type?: string }) {
  return <label className="grid gap-1.5"><span className="label">{label}</span><input className="input" type={type} dir={ltr ? 'ltr' : undefined} value={value} onChange={(e) => onChange(e.target.value)} /></label>
}

function Editor({ draft: d, setDraft, categories, onSave }: { draft: Draft; setDraft: (d: Draft | null) => void; categories: Category[]; onSave: (p: Record<string, unknown>) => void }) {
  const { t, nm, lang } = useLang()
  const [busy, setBusy] = useState(false)
  const set = (patch: Partial<Draft>) => setDraft({ ...d, ...patch })
  const upload = async (files: FileList | null, spin: boolean) => {
    if (!files?.length) return
    setBusy(true)
    try {
      if (spin) {
        const list = [...files].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })).slice(0, 36)
        const paths: string[] = []
        for (const f of list) paths.push(await uploadImage(f, 'dishes', 800))
        set({ spin_paths: paths })
      } else set({ photo_path: await uploadImage(files[0], 'dishes') })
    } catch (e) { toast.error(errorText(e, lang)) } finally { setBusy(false) }
  }
  const total = d.stages.reduce((a, s) => a + (+s.minutes || 0), 0)
  const save = () => onSave({
    id: d.id, category_id: d.category_id, name_ar: d.name_ar, name_en: d.name_en, desc_ar: d.desc_ar || null, desc_en: d.desc_en || null,
    price: +d.price, vat_pct: d.vat_pct === '' ? null : +d.vat_pct, photo_path: d.photo_path, spin_paths: d.spin_paths,
    stages: d.stages.filter((s) => s.name_ar.trim()).map((s) => ({ ...s, minutes: +s.minutes || 0 })),
    ingredients: d.ingredients.filter((s) => s.name_ar.trim()),
    modifiers: d.modifiers.filter((s) => s.name_ar.trim()).map((s) => ({ ...s, price: +s.price || 0 })),
  })
  const rowBtns = <T,>(arr: T[], i: number, key: 'stages' | 'ingredients' | 'modifiers') => (
    <span className="flex gap-1 shrink-0">
      <button type="button" className="btn btn-sm !px-2" disabled={i === 0} aria-label={t('لفوق', 'Up')} onClick={() => { const a = [...arr]; [a[i - 1], a[i]] = [a[i], a[i - 1]]; set({ [key]: a } as Partial<Draft>) }}>↑</button>
      <button type="button" className="btn btn-sm !px-2" aria-label={t('امسح', 'Remove')} onClick={() => set({ [key]: arr.filter((_, j) => j !== i) } as Partial<Draft>)}>×</button>
    </span>
  )

  return (
    <Sheet open onClose={() => setDraft(null)} title={d.id ? t('تعديل الأكلة', 'Edit dish') : t('أكلة جديدة', 'New dish')} wide>
      <div className="grid gap-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('الاسم بالعربي', 'Arabic name')} value={d.name_ar} onChange={(v) => set({ name_ar: v })} />
          <Field label={t('الاسم بالإنجليزي', 'English name')} value={d.name_en} onChange={(v) => set({ name_en: v })} ltr />
          <label className="grid gap-1.5"><span className="label">{t('القسم', 'Section')}</span>
            <select className="input" value={d.category_id} onChange={(e) => set({ category_id: +e.target.value })}>{categories.map((c) => <option key={c.id} value={c.id}>{nm(c)}</option>)}</select></label>
          <Field label={t('السعر (ج)', 'Price (EGP)')} value={d.price} onChange={(v) => set({ price: v })} type="number" />
          <Field label={t('ضريبة خاصة % (سيبها فاضية للعادية)', 'Own VAT % (blank = default)')} value={d.vat_pct} onChange={(v) => set({ vat_pct: v })} type="number" />
        </div>
        <label className="grid gap-1.5"><span className="label">{t('وصف قصير', 'Short description')}</span><textarea className="input" value={d.desc_ar} onChange={(e) => set({ desc_ar: e.target.value })} /></label>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-2"><span className="label">{t('صورة الأكلة', 'Dish photo')}</span>
            {mediaUrl(d.photo_path) ? <img src={mediaUrl(d.photo_path)!} alt="" className="ph" /> : <div className="ph grid place-items-center text-sm text-mut">{t('مفيش صورة', 'No photo')}</div>}
            <label className="btn btn-sm cursor-pointer">{t('ارفع صورة', 'Upload photo')}<input type="file" accept="image/*" className="sr-only" onChange={(e) => upload(e.target.files, false)} /></label></div>
          <div className="grid gap-2 content-start"><span className="label">{t('صور 360° (اختياري)', '360° photos (optional)')}</span>
            <p className="text-xs text-mut">{t('صوّر الطبق وهو بيلف، 12 صورة أو أكتر من زوايا متساوية، وارفعهم مع بعض بالترتيب.', 'Shoot the plate turning, 12+ evenly spaced shots, and upload them together in order.')}</p>
            <span className="text-sm">{d.spin_paths.length ? `${d.spin_paths.length} ${t('صورة', 'photos')}` : t('مفيش', 'None')}</span>
            <div className="flex gap-2"><label className="btn btn-sm cursor-pointer">{t('ارفع الصور', 'Upload photos')}<input type="file" accept="image/*" multiple className="sr-only" onChange={(e) => upload(e.target.files, true)} /></label>
              {d.spin_paths.length > 0 && <button className="btn btn-sm" onClick={() => set({ spin_paths: [] })}>{t('شيلهم', 'Remove')}</button>}</div></div>
        </div>
        {busy && <p className="text-sm text-mut">{t('بيرفع…', 'Uploading…')}</p>}

        <div><div className="flex justify-between items-baseline"><span className="label">{t('مراحل التحضير', 'Preparation stages')}</span><span className="text-xs text-mut">{t('الإجمالي ', 'Total ')}{minutes(total, lang)}</span></div>
          {d.stages.map((s, i) => (
            <div key={i} className="flex gap-2 items-center mt-2">
              <input className="input" placeholder={t('اسم المرحلة', 'Stage name')} value={s.name_ar} onChange={(e) => set({ stages: d.stages.map((x, j) => j === i ? { ...x, name_ar: e.target.value } : x) })} />
              <input className="input !w-24" type="number" min={0} aria-label={t('دقايق', 'Minutes')} value={s.minutes} onChange={(e) => set({ stages: d.stages.map((x, j) => j === i ? { ...x, minutes: e.target.value } : x) })} />
              <span className="text-xs text-mut">{t('د', 'min')}</span>{rowBtns(d.stages, i, 'stages')}
            </div>
          ))}
          <button className="btn btn-sm mt-2" onClick={() => set({ stages: [...d.stages, { name_ar: '', name_en: '', minutes: '2' }] })}>{t('+ مرحلة', '+ Stage')}</button></div>

        <div><span className="label">{t('المكونات', 'Ingredients')}</span> <span className="text-xs text-mut">{t('علّم على الأساسي، والباقي الزبون يقدر يشيله', 'Tick the core ones; guests may remove the rest')}</span>
          {d.ingredients.map((s, i) => (
            <div key={i} className="flex gap-2 items-center mt-2">
              <input className="input" value={s.name_ar} onChange={(e) => set({ ingredients: d.ingredients.map((x, j) => j === i ? { ...x, name_ar: e.target.value } : x) })} />
              <label className="flex items-center gap-1.5 text-sm shrink-0"><input type="checkbox" className="w-5 h-5 accent-herb" checked={s.is_core} onChange={(e) => set({ ingredients: d.ingredients.map((x, j) => j === i ? { ...x, is_core: e.target.checked } : x) })} />{t('أساسي', 'Core')}</label>
              {rowBtns(d.ingredients, i, 'ingredients')}
            </div>
          ))}
          <button className="btn btn-sm mt-2" onClick={() => set({ ingredients: [...d.ingredients, { name_ar: '', name_en: '', is_core: false }] })}>{t('+ مكون', '+ Ingredient')}</button></div>

        <div><span className="label">{t('إضافات وبدائل بأسعارها', 'Add-ons and swaps')}</span>
          {d.modifiers.map((s, i) => (
            <div key={i} className="flex gap-2 items-center mt-2">
              <input className="input" placeholder={t('مثلاً: عسل بدل السكر', 'e.g. honey instead of sugar')} value={s.name_ar} onChange={(e) => set({ modifiers: d.modifiers.map((x, j) => j === i ? { ...x, name_ar: e.target.value } : x) })} />
              <input className="input !w-24" type="number" min={0} aria-label={t('السعر', 'Price')} value={s.price} onChange={(e) => set({ modifiers: d.modifiers.map((x, j) => j === i ? { ...x, price: e.target.value } : x) })} />
              <span className="text-xs text-mut">{t('ج', 'EGP')}</span>{rowBtns(d.modifiers, i, 'modifiers')}
            </div>
          ))}
          <button className="btn btn-sm mt-2" onClick={() => set({ modifiers: [...d.modifiers, { name_ar: '', name_en: '', price: '0' }] })}>{t('+ إضافة', '+ Add-on')}</button></div>

        <button className="btn btn-pri" disabled={busy || !d.name_ar.trim() || d.price === ''} onClick={save}>{t('احفظ الأكلة', 'Save dish')}</button>
      </div>
    </Sheet>
  )
}
