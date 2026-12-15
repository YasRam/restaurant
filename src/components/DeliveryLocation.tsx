import { useQuery } from '@tanstack/react-query'
import { useLang } from '../lib/i18n'
import { api, errorText } from '../lib/api'
import { money } from '../lib/format'
import { useMenu } from '../hooks/data'
import { MapPicker, type Pin } from './MapPicker'

/** the customer's pin plus the price it gets (distance x road factor, then the owner's tier) */
export function DeliveryLocation({ value, onChange }: { value: Pin | null; onChange: (p: Pin) => void }) {
  const { t, lang } = useLang()
  const menu = useMenu()
  const st = menu.data?.settings
  const home = st?.restaurant_lat != null && st?.restaurant_lng != null ? { lat: st.restaurant_lat, lng: st.restaurant_lng } : null
  const q = useQuery({
    queryKey: ['quote', value?.lat.toFixed(5), value?.lng.toFixed(5)],
    queryFn: () => api.quote(value!.lat, value!.lng),
    enabled: !!value, retry: false,
  })
  if (menu.data && !home) return <p className="pill bg-tom text-white">{t('الديليفري مش متاح دلوقتي', 'Delivery is not available right now')}</p>
  return (
    <div className="grid gap-2">
      <span className="label">{t('مكانك على الخريطة', 'Your location on the map')}</span>
      <MapPicker value={value} onChange={onChange} center={home} home={home} />
      {!value ? <p className="text-sm text-mut">{t('دوس "استخدم موقعي" أو حط الدبوس على مكانك.', 'Press "Use my location" or drop the pin on your place.')}</p>
        : q.isLoading ? <p className="text-sm text-mut">{t('بنحسب التوصيل…', 'Working out delivery…')}</p>
        : q.error ? <p className="text-sm text-tom font-semibold">{errorText(q.error, lang)}</p>
        : q.data && <p className="text-sm"><b className="num">{q.data.distance_km}</b> {t('كم تقريباً', 'km approx.')} · {t('التوصيل', 'Delivery')} <b className="num">{money(q.data.fee, lang)}</b> · {t('حوالي', 'about')} <span className="num">{q.data.drive_min}</span> {t('دقيقة في الطريق', 'min on the road')}</p>}
    </div>
  )
}
