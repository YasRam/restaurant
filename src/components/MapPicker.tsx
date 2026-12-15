import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { useLang } from '../lib/i18n'

export interface Pin { lat: number; lng: number }

const pinIcon = L.divIcon({
  className: '',
  html: '<div style="width:28px;height:28px;border-radius:50% 50% 50% 0;background:#c2410c;transform:rotate(-45deg);border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.35)"></div>',
  iconSize: [28, 28], iconAnchor: [14, 28],
})
const homeIcon = L.divIcon({
  className: '',
  html: '<div style="width:18px;height:18px;border-radius:50%;background:#15803d;border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.35)"></div>',
  iconSize: [18, 18], iconAnchor: [9, 9],
})

/** a free OpenStreetMap map: "my location" from GPS, then drag the pin or tap the map to fix it */
export function MapPicker({ value, onChange, center, home, height = 260 }: {
  value: Pin | null; onChange: (p: Pin) => void; center?: Pin | null; home?: Pin | null; height?: number
}) {
  const { t } = useLang()
  const box = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const marker = useRef<L.Marker | null>(null)
  const change = useRef(onChange); change.current = onChange
  const [locating, setLocating] = useState(false)

  useEffect(() => {
    if (!box.current) return
    const start = value ?? center ?? home ?? { lat: 31.2001, lng: 29.9187 }
    const m = L.map(box.current, { zoomControl: true, attributionControl: true }).setView([start.lat, start.lng], value ? 16 : 13)
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(m)
    if (home) L.marker([home.lat, home.lng], { icon: homeIcon, interactive: false }).addTo(m)
    m.on('click', (e: L.LeafletMouseEvent) => place(e.latlng.lat, e.latlng.lng))
    map.current = m
    if (value) place(value.lat, value.lng, false)
    return () => { m.remove(); map.current = null; marker.current = null }
    // the map is created once; later pins move the marker below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // a pin that arrives later (a saved address) moves the marker and the view
  useEffect(() => {
    if (!value || !map.current) return
    const cur = marker.current?.getLatLng()
    if (cur && cur.lat === value.lat && cur.lng === value.lng) return
    place(value.lat, value.lng, false)
    map.current.setView([value.lat, value.lng], Math.max(map.current.getZoom(), 16))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value?.lat, value?.lng])

  function place(lat: number, lng: number, emit = true) {
    const m = map.current; if (!m) return
    if (!marker.current) {
      marker.current = L.marker([lat, lng], { icon: pinIcon, draggable: true }).addTo(m)
      marker.current.on('dragend', () => { const p = marker.current!.getLatLng(); change.current({ lat: p.lat, lng: p.lng }) })
    } else marker.current.setLatLng([lat, lng])
    if (emit) change.current({ lat, lng })
  }

  const locate = () => {
    if (!navigator.geolocation) return
    setLocating(true)
    navigator.geolocation.getCurrentPosition((p) => {
      setLocating(false)
      place(p.coords.latitude, p.coords.longitude)
      map.current?.setView([p.coords.latitude, p.coords.longitude], 17)
    }, () => setLocating(false), { enableHighAccuracy: true, timeout: 15000 })
  }

  return (
    <div className="grid gap-2">
      <button type="button" className="btn btn-sm justify-self-start" onClick={locate} disabled={locating}>
        {locating ? t('بيحدد مكانك…', 'Finding you…') : t('📍 استخدم موقعي', '📍 Use my location')}</button>
      <div ref={box} className="rounded-lg overflow-hidden border border-line z-0" style={{ height }} />
      <span className="text-xs text-mut">{t('اسحب الدبوس أو دوس على الخريطة عشان تظبط المكان بالظبط.', 'Drag the pin or tap the map to set the exact spot.')}</span>
    </div>
  )
}
