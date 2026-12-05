import { useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import QRCode from 'qrcode'
import { toast } from 'sonner'
import { useLang } from '../../lib/i18n'
import { api, errorText } from '../../lib/api'
import { useTables } from '../Floor'
import { Loading, Sheet } from '../../components/ui'

interface Draft { id?: number; label: string; seats: string; area_ar: string; area_en: string; active?: boolean }

function Qr({ text }: { text: string }) {
  const [svg, setSvg] = useState('')
  useEffect(() => { QRCode.toString(text, { type: 'svg', margin: 0, errorCorrectionLevel: 'M' }).then(setSvg) }, [text])
  return <div className="w-32 h-32 [&>svg]:w-full [&>svg]:h-full" dangerouslySetInnerHTML={{ __html: svg }} />
}

export default function TablesAdmin() {
  const { t, lang } = useLang()
  const tables = useTables()
  const qc = useQueryClient()
  const [d, setD] = useState<Draft | null>(null)
  if (!tables.data) return <Loading />
  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    try { await fn(); if (ok) toast.success(ok); await qc.invalidateQueries({ queryKey: ['tables'] }) } catch (e) { toast.error(errorText(e, lang)) }
  }
  const link = (code: string) => `${location.origin}/t/${code}`

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <h1 className="text-[40px]">{t('الترابيزات والأكواد', 'Tables and QR codes')}</h1>
        <div className="flex gap-2"><button className="btn" onClick={() => print()}>{t('اطبع الأكواد', 'Print codes')}</button>
          <button className="btn btn-pri" onClick={() => setD({ label: String(Math.max(0, ...tables.data!.map((x) => x.label)) + 1), seats: '4', area_ar: 'داخلي', area_en: 'Inside' })}>{t('ترابيزة جديدة', 'New table')}</button></div>
      </div>
      <p className="text-sm text-mut print:hidden">{t('لو كود اتنسخ أو اتصوّر وعايز تلغيه، دوس "كود جديد" واطبعه تاني. الكود القديم بيبطل على طول.', 'If a code leaks, press "New code" and print again; the old one stops working at once.')}</p>
      <div className="grid gap-3 print:gap-6" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))' }}>
        {tables.data.map((x) => (
          <div key={x.id} className={`card grid justify-items-center gap-2 text-center break-inside-avoid ${x.active ? '' : 'opacity-50 print:hidden'}`}>
            <Qr text={link(x.code)} />
            <b className="font-display font-normal text-3xl">{t('ترابيزة ', 'Table ')}{x.label}</b>
            <span className="text-xs text-mut">{lang === 'en' ? x.area_en : x.area_ar} · {x.seats} {t('كراسي', 'seats')}</span>
            <code className="text-xs text-mut" dir="ltr">{x.code}</code>
            <div className="flex flex-wrap gap-1.5 justify-center print:hidden">
              <button className="btn btn-sm" onClick={() => setD({ id: x.id, label: String(x.label), seats: String(x.seats), area_ar: x.area_ar, area_en: x.area_en, active: x.active })}>{t('تعديل', 'Edit')}</button>
              <button className="btn btn-sm" onClick={() => run(() => api.regenerateCode(x.id), t('اتعمل كود جديد', 'New code made'))}>{t('كود جديد', 'New code')}</button>
            </div>
          </div>
        ))}
      </div>
      <Sheet open={!!d} onClose={() => setD(null)} title={d?.id ? t('تعديل الترابيزة', 'Edit table') : t('ترابيزة جديدة', 'New table')}>
        {d && <div className="grid gap-3">
          <label className="grid gap-1.5"><span className="label">{t('رقم الترابيزة', 'Table number')}</span><input className="input" type="number" value={d.label} onChange={(e) => setD({ ...d, label: e.target.value })} /></label>
          <label className="grid gap-1.5"><span className="label">{t('عدد الكراسي', 'Seats')}</span><input className="input" type="number" value={d.seats} onChange={(e) => setD({ ...d, seats: e.target.value })} /></label>
          <label className="grid gap-1.5"><span className="label">{t('المكان', 'Area')}</span><input className="input" value={d.area_ar} onChange={(e) => setD({ ...d, area_ar: e.target.value })} /></label>
          <label className="grid gap-1.5"><span className="label">{t('المكان بالإنجليزي', 'Area in English')}</span><input className="input" dir="ltr" value={d.area_en} onChange={(e) => setD({ ...d, area_en: e.target.value })} /></label>
          {d.id && <label className="flex items-center gap-2"><input type="checkbox" className="w-5 h-5 accent-herb" checked={d.active ?? true} onChange={(e) => setD({ ...d, active: e.target.checked })} />{t('شغالة', 'In use')}</label>}
          <button className="btn btn-pri" onClick={() => run(async () => {
            await api.upsertTable({ id: d.id, label: +d.label, seats: +d.seats, area_ar: d.area_ar, area_en: d.area_en, active: d.active })
            setD(null)
          }, t('اتحفظ', 'Saved'))}>{t('احفظ', 'Save')}</button>
        </div>}
      </Sheet>
    </div>
  )
}
