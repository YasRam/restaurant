import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { useLang } from '../../lib/i18n'
import { api, errorText } from '../../lib/api'
import { uploadImage } from '../../lib/media'
import { supabase, mediaUrl } from '../../lib/supabase'
import { Avatar, Loading, Sheet } from '../../components/ui'
import type { Role } from '../../lib/types'

interface StaffRow { id: string; name_ar: string; name_en: string; role: Role; phone: string | null; photo_path: string | null; active: boolean; locked_until: string | null; needs_pin?: boolean; pin_required?: boolean }
type Draft = Partial<StaffRow> & { pin?: string }

export default function Team() {
  const { t, nm, lang } = useLang()
  const qc = useQueryClient()
  const [d, setD] = useState<Draft | null>(null)
  const [busy, setBusy] = useState(false)
  const list = useQuery({
    queryKey: ['staff-admin'],
    queryFn: async () => {
      const { data, error } = await supabase.from('staff').select('id,name_ar,name_en,role,phone,photo_path,active,locked_until').order('role').order('name_ar')
      if (error) throw error
      const pub = await supabase.from('staff_public').select('id,needs_pin,pin_required')
      if (pub.error) throw pub.error
      const needs = new Set(pub.data.filter((x) => x.needs_pin).map((x) => x.id))
      const open = new Set(pub.data.filter((x) => x.pin_required === false).map((x) => x.id))
      return (data as StaffRow[]).map((x) => ({ ...x, needs_pin: needs.has(x.id), pin_required: !open.has(x.id) }))
    },
  })
  if (!list.data) return <Loading />
  const roleName = (r: Role) => ({ owner: t('صاحب المطعم', 'Owner'), supervisor: t('مشرف التجربة', 'Demo supervisor'), chef: t('طباخ', 'Chef'), waiter: t('ويتر', 'Waiter'), cashier: t('كاشير', 'Cashier'), driver: t('طيار دليفري', 'Rider') }[r])
  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    try { await fn(); if (ok) toast.success(ok); await qc.invalidateQueries({ queryKey: ['staff-admin'] }); await qc.invalidateQueries({ queryKey: ['staff'] }) }
    catch (e) { toast.error(errorText(e, lang)) }
  }
  const photo = async (f: File | undefined) => {
    if (!f || !d) return
    setBusy(true)
    try { setD({ ...d, photo_path: await uploadImage(f, 'staff', 400) }) } catch (e) { toast.error(errorText(e, lang)) } finally { setBusy(false) }
  }

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 data-tour="oteam-top" className="text-[40px]">{t('الفريق', 'Team')}</h1>
        <button className="btn btn-pri" onClick={() => setD({ role: 'waiter', name_ar: '', name_en: '', pin: '' })}>{t('عامل جديد', 'New staff member')}</button>
      </div>
      <p className="text-sm text-mut">{t('ضيف العامل باسمه ودوره. أول مرة يدخل بيختار الـ PIN بتاعه بنفسه. لو نسيه أو حد عرفه، دوس "جدّد الـ PIN" وهو يختار واحد جديد في أول دخول. "مشرف التجربة" يقدر يتنقل بين كل الناس ويشوف الأبليكيشن من عينهم.', 'Add a person by name and role. They choose their own PIN the first time they sign in. If they forget it or it leaks, press "Renew PIN" and they choose a new one at their next sign-in. The demo supervisor can switch to anyone and see the app as them.')}</p>
      <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 260px), 1fr))' }}>
        {list.data.map((p) => (
          <div key={p.id} className={`card flex items-center gap-3 ${p.active ? '' : 'opacity-50'}`}>
            <Avatar person={p} size={56} />
            <div className="grid gap-1 flex-1">
              <b>{nm(p)}</b>
              <span className="text-xs text-mut">{roleName(p.role)}{p.phone && <> · <span dir="ltr">{p.phone}</span></>}</span>
              {!p.pin_required && <span className="pill bg-herb-soft justify-self-start">{t('بيدخل من غير PIN', 'Signs in without a PIN')}</span>}
              {p.needs_pin && <span className="pill bg-sun/30 justify-self-start">{t('هيختار الـ PIN أول ما يدخل', 'Chooses a PIN at first sign-in')}</span>}
              {p.locked_until && new Date(p.locked_until) > new Date() && <span className="pill bg-tom text-white justify-self-start">{t('الدخول متقفل مؤقتاً', 'Temporarily locked')}</span>}
              <div className="flex gap-1.5 mt-1">
                <button className="btn btn-sm" onClick={() => setD({ ...p, pin: '' })}>{t('تعديل', 'Edit')}</button>
                {p.role !== 'owner' && <button className="btn btn-sm" onClick={() => run(() => api.setPinRequired(p.id, !p.pin_required))}>{p.pin_required ? t('دخول من غير PIN', 'No PIN needed') : t('اطلب PIN', 'Require a PIN')}</button>}
                {p.pin_required && !p.needs_pin && <button className="btn btn-sm" onClick={() => run(() => api.resetPin(p.id), t('هيختار PIN جديد أول ما يدخل', 'They choose a new PIN at next sign-in'))}>{t('جدّد الـ PIN', 'Renew PIN')}</button>}
                <button className="btn btn-sm" onClick={() => run(() => api.staffActive(p.id, !p.active))}>{p.active ? t('وقّف حسابه', 'Disable') : t('رجّعه', 'Enable')}</button>
              </div>
            </div>
          </div>
        ))}
      </div>
      <Sheet open={!!d} onClose={() => setD(null)} title={d?.id ? t('تعديل العامل', 'Edit staff') : t('عامل جديد', 'New staff member')}>
        {d && <div className="grid gap-3">
          <div className="flex items-center gap-3">
            {mediaUrl(d.photo_path) ? <img src={mediaUrl(d.photo_path)!} alt="" className="w-20 h-20 rounded-full object-cover" /> : <span className="w-20 h-20 rounded-full bg-soft grid place-items-center text-xs text-mut">{t('مفيش صورة', 'No photo')}</span>}
            <label className="btn btn-sm cursor-pointer">{busy ? t('بيرفع…', 'Uploading…') : t('ارفع صورة', 'Upload photo')}<input type="file" accept="image/*" className="sr-only" onChange={(e) => photo(e.target.files?.[0])} /></label>
          </div>
          <label className="grid gap-1.5"><span className="label">{t('الاسم بالعربي', 'Arabic name')}</span><input className="input" value={d.name_ar ?? ''} onChange={(e) => setD({ ...d, name_ar: e.target.value })} /></label>
          <label className="grid gap-1.5"><span className="label">{t('الاسم بالإنجليزي', 'English name')}</span><input className="input" dir="ltr" value={d.name_en ?? ''} onChange={(e) => setD({ ...d, name_en: e.target.value })} /></label>
          <label className="grid gap-1.5"><span className="label">{t('الدور', 'Role')}</span>
            <select className="input" value={d.role} onChange={(e) => setD({ ...d, role: e.target.value as Role })}>
              {(['chef', 'waiter', 'cashier', 'driver', 'supervisor', 'owner'] as Role[]).map((r) => <option key={r} value={r}>{roleName(r)}</option>)}</select></label>
          <label className="grid gap-1.5"><span className="label">{t('الموبايل', 'Mobile')}</span><input className="input" dir="ltr" inputMode="tel" value={d.phone ?? ''} onChange={(e) => setD({ ...d, phone: e.target.value })} /></label>
          <label className="grid gap-1.5"><span className="label">{d.id ? t('PIN جديد (سيبه فاضي لو مش هتغيّره)', 'New PIN (leave blank to keep)') : t('PIN (اختياري، لو سبته فاضي هيختاره بنفسه أول ما يدخل)', 'PIN (optional; leave blank and they choose it at first sign-in)')}</span>
            <input className="input" dir="ltr" inputMode="numeric" autoComplete="new-password" maxLength={8} value={d.pin ?? ''} onChange={(e) => setD({ ...d, pin: e.target.value.replace(/\D/g, '') })} /></label>
          <button className="btn btn-pri" disabled={busy} onClick={() => run(async () => {
            await api.upsertStaff({ id: d.id, name_ar: d.name_ar, name_en: d.name_en, role: d.role, phone: d.phone || null, photo_path: d.photo_path ?? null, pin: d.pin || null })
            setD(null)
          }, t('اتحفظ', 'Saved'))}>{t('احفظ', 'Save')}</button>
        </div>}
      </Sheet>
    </div>
  )
}
