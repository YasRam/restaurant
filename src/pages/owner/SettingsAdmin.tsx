import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { useLang } from '../../lib/i18n'
import { api, errorText } from '../../lib/api'
import { useMenu } from '../../hooks/data'
import { supabase } from '../../lib/supabase'
import { Loading, Seg } from '../../components/ui'
import type { Role, Zone } from '../../lib/types'
import { MapPicker, type Pin } from '../../components/MapPicker'

export default function SettingsAdmin() {
  const { t, lang } = useLang()
  const menu = useMenu()
  const qc = useQueryClient()
  const [s, setS] = useState({ restaurant_name: '', vat_pct: '', service_pct: '', max_devices: '' })
  const [cash, setCash] = useState<'waiter' | 'cashier'>('waiter')
  const [online, setOnline] = useState(false)
  const [maxOpen, setMaxOpen] = useState('2')
  const [rateRoles, setRateRoles] = useState<Role[]>([])
  const blocked = useQuery({
    queryKey: ['blocked'],
    queryFn: async () => {
      const { data, error } = await supabase.from('blocked_phones').select('*').order('created_at', { ascending: false })
      if (error) throw error
      return data as { phone: string; reason: string | null; created_at: string }[]
    },
  })
  type ZoneDraft = Omit<Partial<Zone>, 'fee' | 'drive_min' | 'max_km'> & { fee: number | string; drive_min: number | string; max_km: number | string | null }
  const [pin, setPin] = useState<Pin | null>(null)
  const [road, setRoad] = useState('1.3')
  const [zones, setZones] = useState<ZoneDraft[]>([])
  useEffect(() => {
    if (!menu.data) return
    const x = menu.data.settings
    setS({ restaurant_name: x.restaurant_name, vat_pct: String(x.vat_pct), service_pct: String(x.service_pct), max_devices: String(x.max_devices) })
    setCash(x.cash_handler ?? 'waiter')
    setOnline(!!x.online_payments)
    setMaxOpen(String(x.max_open_orders ?? 2))
    setRateRoles(x.rate_roles ?? [])
    setZones([...menu.data.zones].sort((a, b) => (a.max_km ?? 999) - (b.max_km ?? 999)))
    setPin(x.restaurant_lat != null && x.restaurant_lng != null ? { lat: x.restaurant_lat, lng: x.restaurant_lng } : null)
    setRoad(String(x.road_factor ?? 1.3))
  }, [menu.data])
  if (!menu.data) return <Loading />
  const run = async (fn: () => Promise<unknown>) => {
    try { await fn(); toast.success(t('اتحفظ ووصل لكل الأجهزة', 'Saved for every device')); await qc.invalidateQueries({ queryKey: ['menu'] }) } catch (e) { toast.error(errorText(e, lang)) }
  }
  const field = (k: keyof typeof s, label: string, type = 'number') => (
    <label className="grid gap-1.5"><span className="label">{label}</span><input className="input" type={type} value={s[k]} onChange={(e) => setS({ ...s, [k]: e.target.value })} /></label>
  )
  return (
    <div className="grid gap-6 max-w-3xl">
      <h1 data-tour="os-top" className="text-[40px]">{t('الإعدادات', 'Settings')}</h1>
      <div className="card grid gap-3 sm:grid-cols-2">
        {field('restaurant_name', t('اسم المطعم', 'Restaurant name'), 'text')}
        {field('max_devices', t('أقصى أجهزة على الترابيزة', 'Max devices per table'))}
        {field('vat_pct', t('الضريبة %', 'VAT %'))}
        {field('service_pct', t('الخدمة % (الصالة بس)', 'Service % (dine-in only)'))}
        <div className="grid gap-1.5 sm:col-span-2"><span className="label">{t('الزبون يقدر يقيّم مين؟', 'Who may guests rate?')}</span>
          <div className="flex flex-wrap gap-3">{(['waiter', 'chef', 'driver', 'cashier'] as Role[]).map((r) => (
            <label key={r} className="flex items-center gap-1.5"><input type="checkbox" className="w-5 h-5 accent-herb" checked={rateRoles.includes(r)}
              onChange={(e) => setRateRoles(e.target.checked ? [...rateRoles, r] : rateRoles.filter((x) => x !== r))} />
              {({ waiter: t('الويترز', 'Waiters'), chef: t('الطباخين', 'Chefs'), driver: t('الدليفري', 'Riders'), cashier: t('الكاشير', 'Cashier') } as Record<string, string>)[r]}</label>
          ))}</div>
          <span className="text-xs text-mut">{t('الأكل الزبون بيقيّمه دايماً.', 'Guests can always rate the food.')}</span></div>
        <label className="flex items-center gap-2 sm:col-span-2"><input type="checkbox" className="w-5 h-5 accent-herb" checked={online} onChange={(e) => setOnline(e.target.checked)} />
          <span>{t('الدفع الأونلاين (تجريبي، مفيش فلوس بتتخصم)، سيبه مقفول لحد ما Paymob يتركّب', 'Online payment (demo, no money moves); keep it off until Paymob is connected')}</span></label>
        <label className="grid gap-1.5"><span className="label">{t('أقصى أوردرات تيك أواي/ديليفري مفتوحة للزبون', 'Max open takeaway/delivery orders per customer')}</span>
          <input className="input" type="number" min={1} max={20} value={maxOpen} onChange={(e) => setMaxOpen(e.target.value)} /></label>
        <div className="grid gap-1.5 sm:col-span-2"><span className="label">{t('مين بيحصّل الكاش في الصالة والتيك أواي؟', 'Who collects cash for tables and takeaway?')}</span>
          <Seg value={cash} onChange={setCash} options={[['waiter', t('الويتر', 'Waiter')], ['cashier', t('الكاشير', 'Cashier')]]} />
          <span className="text-xs text-mut">{t('الديليفري الطيار بيحصّله في الحالتين. في وضع الكاشير الطيار بيسلّم الكاش للكاشير.', 'Riders always collect delivery cash; in cashier mode they hand it to the cashier.')}</span></div>
        <button className="btn btn-pri sm:col-span-2" onClick={() => run(() => api.updateSettings({
          restaurant_name: s.restaurant_name, vat_pct: +s.vat_pct, service_pct: +s.service_pct, max_devices: +s.max_devices, cash_handler: cash,
          online_payments: online, max_open_orders: +maxOpen, rate_roles: rateRoles,
        }))}>{t('احفظ', 'Save')}</button>
        <p className="text-xs text-mut sm:col-span-2">{t('الطلبات اللي اتبعتت قبل التغيير بتفضل بالضريبة القديمة.', 'Orders already sent keep the VAT they were placed with.')}</p>
      </div>
      <div className="card grid gap-3">
        <h2 data-tour="os-delivery" className="text-[24px]">{t('التوصيل بالمسافة', 'Delivery by distance')}</h2>
        <p className="text-sm text-mut">{t('الزبون بيحط دبوس على مكانه. المسافة = خط مستقيم من المطعم × معامل الطريق، وبعدين بياخد سعر أول شريحة تغطيها. أبعد من آخر شريحة شغالة مش بنوصل.', 'The customer drops a pin. Distance = straight line from the restaurant × road factor, then the first tier that covers it sets the price. Beyond the last active tier we do not deliver.')}</p>
        <span className="label">{t('مكان المطعم', 'Restaurant location')}</span>
        <MapPicker value={pin} onChange={setPin} height={240} />
        <div className="flex flex-wrap items-end gap-2">
          <label className="grid gap-1"><span className="text-xs text-mut">{t('معامل الطريق', 'Road factor')}</span>
            <input className="input w-28" type="number" step="0.1" min={1} max={3} value={road} onChange={(e) => setRoad(e.target.value)} /></label>
          <button className="btn btn-pri" disabled={!pin} onClick={() => run(() => api.updateSettings({ restaurant_lat: pin!.lat, restaurant_lng: pin!.lng, road_factor: +road }))}>{t('احفظ المكان', 'Save location')}</button>
          {!menu.data.settings.restaurant_lat && <span className="pill bg-tom text-white">{t('الديليفري مقفول لحد ما تحفظ المكان', 'Delivery is off until you save the location')}</span>}
        </div>
        <span className="label">{t('الشرايح', 'Price tiers')}</span>
        {zones.map((z, i) => (
          <div key={z.id ?? 'new' + i} className="grid gap-2 grid-cols-3 sm:grid-cols-[7em_7em_7em_auto] items-end border-b border-line pb-3">
            <label className="grid gap-1"><span className="text-xs text-mut">{t('لحد (كم)', 'Up to (km)')}</span><input className="input" type="number" step="0.5" min={0.5} value={z.max_km ?? ''} onChange={(e) => setZones(zones.map((x, j) => j === i ? { ...x, max_km: e.target.value } : x))} /></label>
            <label className="grid gap-1"><span className="text-xs text-mut">{t('الرسوم (ج)', 'Fee (EGP)')}</span><input className="input" type="number" value={z.fee} onChange={(e) => setZones(zones.map((x, j) => j === i ? { ...x, fee: e.target.value } : x))} /></label>
            <label className="grid gap-1"><span className="text-xs text-mut">{t('وقت المشوار (د)', 'Ride (min)')}</span><input className="input" type="number" value={z.drive_min} onChange={(e) => setZones(zones.map((x, j) => j === i ? { ...x, drive_min: e.target.value } : x))} /></label>
            <div className="flex gap-2 items-center col-span-3 sm:col-span-1">
              <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" className="w-5 h-5 accent-herb" checked={z.active ?? true} onChange={(e) => setZones(zones.map((x, j) => j === i ? { ...x, active: e.target.checked } : x))} />{t('شغالة', 'On')}</label>
              <button className="btn btn-sm" onClick={() => run(() => api.upsertZone({ id: z.id, name_ar: '', name_en: '', max_km: z.max_km === '' || z.max_km == null ? null : +z.max_km, fee: +z.fee, drive_min: +z.drive_min, sort: i + 1, active: z.active ?? true }))}>{t('احفظ', 'Save')}</button>
            </div>
          </div>
        ))}
        <button className="btn btn-sm justify-self-start" onClick={() => setZones([...zones, { name_ar: '', name_en: '', max_km: '', fee: 0, drive_min: 15, active: true }])}>{t('+ شريحة', '+ Tier')}</button>
      </div>
      <div className="card grid gap-3">
        <h2 data-tour="os-blocked" className="text-[24px]">{t('الأرقام الممنوعة', 'Blocked numbers')}</h2>
        <p className="text-xs text-mut">{t('الرقم بيتمنع لما حد يدوس "وهمي: إلغاء وحظر الرقم" على أوردر. الرقم الممنوع مايقدرش يعمل تيك أواي أو ديليفري.', 'A number is blocked when staff press "Fake: cancel and block". It cannot place takeaway or delivery orders.')}</p>
        {blocked.data?.length ? blocked.data.map((b) => (
          <div key={b.phone} className="flex items-center justify-between gap-2 border-b border-line pb-2">
            <span className="num" dir="ltr">0{b.phone}</span><span className="text-xs text-mut">{b.reason}</span>
            <button className="btn btn-sm" onClick={() => run(async () => { await api.unblockPhone(b.phone); await blocked.refetch() })}>{t('فك الحظر', 'Unblock')}</button>
          </div>
        )) : <p className="text-sm text-mut">{t('مفيش أرقام ممنوعة', 'No blocked numbers')}</p>}
      </div>
    </div>
  )
}
