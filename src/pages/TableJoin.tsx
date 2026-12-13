import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { useLang } from '../lib/i18n'
import { api, errorText } from '../lib/api'
import { initial } from '../lib/format'
import { Empty, Loading } from '../components/ui'
import { useAccount } from '../lib/account'

export default function TableJoin() {
  const { code = '' } = useParams()
  const { t, lang } = useLang()
  const nav = useNavigate()
  const info = useQuery({ queryKey: ['table', code], queryFn: () => api.tableInfo(code), retry: false })
  const [name, setName] = useState(() => localStorage.getItem('sofra-name') ?? '')
  const [busy, setBusy] = useState(false)
  const acc = useAccount()
  useEffect(() => { if (!name && acc.data?.profile.name) setName(acc.data.profile.name) }, [acc.data]) // eslint-disable-line react-hooks/exhaustive-deps

  // this device already sits at the table: go straight in
  useEffect(() => {
    if (info.data?.session_id && info.data.guests.some((g) => g.mine)) nav(`/o/${info.data.session_id}`, { replace: true })
  }, [info.data, nav])

  if (info.isLoading) return <Loading />
  if (info.error || !info.data) return <Empty title={t('الكود ده مش لترابيزة عندنا', 'Unknown table code')} hint={t('اسأل الويتر يساعدك.', 'Ask a waiter for help.')} />
  const d = info.data
  const full = d.devices >= d.max_devices

  const join = async () => {
    setBusy(true)
    try {
      localStorage.setItem('sofra-name', name.trim())
      const r = await api.joinTable(code, name.trim())
      nav(`/o/${r.session_id}`)
    } catch (e) { toast.error(errorText(e, lang)) } finally { setBusy(false) }
  }

  return (
    <div className="max-w-md mx-auto card p-6 grid gap-4">
      <div className="flex items-baseline justify-between"><h1 className="text-[44px]">{t('ترابيزة ', 'Table ')}{d.label}</h1><span className="text-mut">{lang === 'en' ? d.area_en : d.area_ar}</span></div>
      {d.guests.length ? (
        <div>
          <p className="label">{t('قاعدين دلوقتي', 'Already here')} · <span className="num">{d.devices}/{d.max_devices}</span> {t('أجهزة', 'devices')}</p>
          <div className="flex flex-wrap gap-2 mt-2">{d.guests.map((g, i) => (
            <span key={i} className="inline-flex items-center gap-1.5 bg-soft border border-line rounded-full ps-1 pe-3 py-0.5 text-sm">
              <i className="w-6 h-6 rounded-full bg-herb text-white grid place-items-center not-italic font-bold text-xs">{initial(g.name)}</i>{g.name}</span>
          ))}</div>
        </div>
      ) : <p className="text-mut">{t('الترابيزة فاضية، إنت أول واحد.', 'The table is free, you are first.')}</p>}
      {full ? (
        <div className="rounded-xl border border-sun bg-sun/15 p-3"><b>{t('الترابيزة وصلت للحد الأقصى', 'This table is full')}</b>
          <p className="text-sm">{t('حد من اللي قاعدين يقدر يطلبلك، أو الويتر يضيفك.', 'Someone at the table or a waiter can order for you.')}</p></div>
      ) : (
        <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); join() }}>
          <label className="grid gap-1.5"><span className="label">{t('اسمك', 'Your name')}</span>
            <input className="input" required maxLength={40} value={name} onChange={(e) => setName(e.target.value)} autoComplete="given-name" /></label>
          <button className="btn btn-pri" disabled={busy || !name.trim()}>{t('ادخل الترابيزة', 'Join table')}</button>
        </form>
      )}
      <Link className="btn" to="/">{t('رجوع', 'Back')}</Link>
    </div>
  )
}
