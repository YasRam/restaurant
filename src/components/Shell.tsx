import { useEffect, useState } from 'react'
import { Link, NavLink, Navigate, Outlet, useLocation } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { useLang } from '../lib/i18n'
import { api, errorText } from '../lib/api'
import { useLive, useMenu, useStaff } from '../hooks/data'
import { Avatar, Badge, Loading } from './ui'
import type { Role, Snapshot } from '../lib/types'
import { autoTour, hasPageTour, startTour } from './Tour'

/** each role's own app */
export const HOME: Record<Role, string> = {
  owner: '/owner/', supervisor: '/owner/view', chef: '/kitchen/', waiter: '/floor/', cashier: '/cashier/', driver: '/delivery/',
}
export type AppKey = 'kitchen' | 'floor' | 'cashier' | 'delivery' | 'owner'
/** who may open each staff app (the supervisor opens them by acting as someone) */
export const APP_ROLES: Record<AppKey, Role[]> = {
  kitchen: ['chef', 'owner'], floor: ['waiter', 'owner'], cashier: ['cashier', 'owner'], delivery: ['driver', 'owner'], owner: ['owner', 'supervisor'],
}

export function Brand() {
  const { t } = useLang()
  const menu = useMenu()
  return <b className="font-display font-normal text-[30px] leading-none">{menu.data?.settings.restaurant_name ?? t('سُفرة', 'Sofra')}</b>
}

export function LangButton() {
  const { lang, setLang } = useLang()
  return (
    <button className="border-[1.5px] border-sunk/35 rounded-full px-3 min-h-[38px] text-sm font-semibold" onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}>
      {lang === 'ar' ? 'English' : 'عربي'}
    </button>
  )
}

/** top bar for customers */
export function PublicShell() {
  const { t } = useLang()
  return (
    <>
      <header className="bg-sun text-sunk px-4 py-2.5 flex items-center justify-between gap-3 sticky top-0 z-20">
        <NavLink to="/"><Brand /></NavLink>
        <div className="flex items-center gap-2">
          <NavLink to="/account" className="border-[1.5px] border-sunk/35 rounded-full px-3 min-h-[38px] inline-flex items-center text-sm font-semibold">{t('حسابي', 'My account')}</NavLink>
          <LangButton />
        </div>
      </header>
      <main className="px-4 pt-5 pb-32 max-w-4xl mx-auto"><Outlet /><Credit /></main>
    </>
  )
}

/** who built the app */
export function Credit() {
  const { t } = useLang()
  return (
    <p className="text-center text-xs text-mut mt-12">
      {t('تطوير', 'Built by')} <a href="https://tutelalabs.ai" target="_blank" rel="noreferrer" className="underline underline-offset-2">Tutela Labs</a>
    </p>
  )
}

/** -1 nothing ordered, 0 sent, 1 cooking, 2 ready, 3 on the way */
export function stepOf(s: Snapshot, sessionId: string) {
  const sess = s.sessions.find((x) => x.id === sessionId)
  const its = s.items.filter((i) => i.session_id === sessionId && i.status !== 'cancelled')
  if (!its.length) return -1
  if (sess?.rider_id) return 3
  if (its.every((i) => i.status === 'ready' || i.status === 'served')) return 2
  return its.some((i) => i.status !== 'queued') ? 1 : 0
}

function counts(s: Snapshot) {
  const dine = new Set(s.sessions.filter((x) => x.kind === 'dine').map((x) => x.id))
  const readyFor = (k: string) => s.sessions.filter((x) => x.kind === k && x.confirmed_at && !x.rider_id && stepOf(s, x.id) === 2).length
  const toConfirm = s.sessions.filter((x) => x.kind !== 'dine' && !x.confirmed_at && s.items.some((i) => i.session_id === x.id)).length
  const kitchenMsgs = s.messages.filter((m) => m.answer == null).length
  const confirmed = new Set(s.sessions.filter((x) => x.confirmed_at).map((x) => x.id))
  const cashier = s.cash_handler === 'cashier'
  const pending = s.payments.filter((p) => p.status === 'pending' && dine.has(p.session_id)).length
  return {
    kitchen: s.items.filter((i) => i.status === 'queued' && confirmed.has(i.session_id)).length,
    floor: s.calls.filter((c) => c.status === 'open').length
      + s.items.filter((i) => i.status === 'ready' && dine.has(i.session_id)).length + kitchenMsgs + (cashier ? 0 : pending + readyFor('takeaway') + toConfirm),
    cashier: cashier ? pending + readyFor('takeaway') + toConfirm : 0,
    delivery: readyFor('delivery'),
    owner: 0,
  }
}

/** top bar and guard for one staff app */
export function StaffShell({ app }: { app: AppKey }) {
  const { t, nm, lang } = useLang()
  const live = useLive()
  const staff = useStaff()
  const qc = useQueryClient()
  const loc = useLocation()
  const realId = live.data?.snap?.me.real_staff_id
  const onGuide = loc.pathname.startsWith('/guide')
  const path = loc.pathname.replace(/\/$/, '') || '/'
  const [help, setHelp] = useState(false)
  // first visit of the app: the whole tour; after that, each page's own tour on its first visit
  useEffect(() => {
    if (!realId || onGuide) return
    const mode = autoTour(app, path, realId)
    if (!mode) return
    const id = setTimeout(() => startTour(app, path, realId, lang, mode), 900)
    return () => clearTimeout(id)
  }, [realId, onGuide, app, path, lang])
  const tour = (mode: 'page' | 'full') => { setHelp(false); if (realId) startTour(app, path, realId, lang, mode) }
  if (live.isLoading) return <Loading />
  const snap = live.data?.snap
  if (!snap?.me.real_staff_id) return <Navigate to="/login" replace />
  const me = snap.me
  const role = me.role as Role
  const canSwitch = me.real_role === 'owner' || me.real_role === 'supervisor'
  const c = counts(snap)
  const person = staff.data?.find((p) => p.id === me.staff_id)

  const apps: [AppKey, string][] = [
    ['kitchen', t('المطبخ', 'Kitchen')], ['floor', t('الصالة', 'Floor')], ['cashier', t('الكاشير', 'Cashier')],
    ['delivery', t('الدليفري', 'Delivery')], ['owner', t('الإدارة', 'Owner')],
  ]
  const mine = apps.filter(([k]) => APP_ROLES[k].includes(role) && (k !== 'cashier' || snap.cash_handler === 'cashier' || role === 'cashier'))
  const allowed = APP_ROLES[app].includes(role)

  const actAs = async (id: string | null, to: string) => {
    try { await api.actAs(id); location.href = to } catch (e) { toast.error(errorText(e, lang)) }
  }
  const logout = async () => {
    await api.logout().catch(() => undefined)
    await qc.invalidateQueries()
    location.href = '/staff'
  }

  return (
    <>
      <header className="bg-sun text-sunk px-4 py-2 flex flex-wrap items-center gap-x-4 gap-y-2 sticky top-0 z-20 print:hidden">
        <Brand />
        <nav data-tour="s-apps" className="flex gap-1.5 overflow-x-auto order-3 basis-full md:order-none md:basis-auto md:flex-1" aria-label={t('الشاشات', 'Screens')}>
          {mine.map(([k, label]) => (
            <a key={k} href={`/${k}/`} className={`shrink-0 rounded-full px-4 min-h-[40px] inline-flex items-center font-semibold ${k === app ? 'bg-sunk text-[#ffe7b0]' : 'bg-white/50'}`}>
              {label}<Badge n={c[k]} />
            </a>
          ))}
        </nav>
        <div className="flex items-center gap-2 ms-auto">
          {person && <span className="hidden sm:flex items-center gap-2 text-sm font-semibold"><Avatar person={person} size={32} />{nm(person)}</span>}
          <div className="relative">
            <button data-tour="s-help" aria-label={t('الشرح', 'Guide')} aria-expanded={help} onClick={() => setHelp(!help)}
              className="border-[1.5px] border-sunk/35 rounded-full w-[38px] min-h-[38px] inline-flex items-center justify-center text-lg font-bold">{lang === 'ar' ? '؟' : '?'}</button>
            {help && <>
              <button className="fixed inset-0 z-30 cursor-default" aria-label={t('اقفل', 'Close')} onClick={() => setHelp(false)} />
              <div className="absolute end-0 top-[44px] z-40 bg-white text-ink rounded-xl shadow-lg border border-line grid min-w-[13rem] py-1 text-sm font-semibold">
                {!onGuide && hasPageTour(app, path) && <button className="text-start px-4 py-2.5 hover:bg-soft" onClick={() => tour('page')}>{t('▶ جولة الصفحة دي', '▶ Tour of this page')}</button>}
                {!onGuide && <button className="text-start px-4 py-2.5 hover:bg-soft" onClick={() => tour('full')}>{t('↺ الجولة كلها من الأول', '↺ Full tour from the start')}</button>}
                <Link className="px-4 py-2.5 hover:bg-soft" to="/guide" onClick={() => setHelp(false)}>{t('📖 صفحة الشرح', '📖 Guide page')}</Link>
              </div>
            </>}
          </div>
          <LangButton />
          <button className="border-[1.5px] border-sunk/35 rounded-full px-3 min-h-[38px] text-sm font-semibold" onClick={logout}>{t('خروج', 'Sign out')}</button>
        </div>
      </header>
      {canSwitch && (
        <div data-tour="s-viewas" className="bg-sunk text-[#ffe7b0] px-4 py-2 flex items-center gap-2 overflow-x-auto text-sm sticky top-[56px] z-10 print:hidden">
          <span className="font-semibold shrink-0">{t('تشوف كـ:', 'View as:')}</span>
          <button onClick={() => actAs(null, HOME[me.real_role as Role])}
            className={`shrink-0 rounded-full px-3 min-h-[34px] ${me.staff_id === me.real_staff_id && !(app === 'owner' && loc.pathname.startsWith('/view')) ? 'bg-sun text-sunk' : 'bg-white/10'}`}>{t('أنا', 'Me')}</button>
          <button onClick={() => actAs(null, '/owner/view')}
            className={`shrink-0 rounded-full px-3 min-h-[34px] ${app === 'owner' && loc.pathname.startsWith('/view') ? 'bg-sun text-sunk' : 'bg-white/10'}`}>{t('الزباين', 'Customers')}</button>
          {staff.data?.filter((p) => p.active && p.id !== me.real_staff_id && p.role !== 'supervisor').map((p) => (
            <button key={p.id} onClick={() => actAs(p.id, HOME[p.role])}
              className={`shrink-0 rounded-full ps-1 pe-3 min-h-[34px] flex items-center gap-2 ${me.staff_id === p.id && me.staff_id !== me.real_staff_id ? 'bg-sun text-sunk' : 'bg-white/10'}`}>
              <Avatar person={p} size={26} />{nm(p)}
            </button>
          ))}
        </div>
      )}
      <main className="px-4 pt-5 pb-24 max-w-[1320px] mx-auto" key={me.staff_id ?? ''}>
        {allowed ? <Outlet /> : (
          <div className="card max-w-md mx-auto text-center grid gap-3 mt-10">
            <h1 className="text-3xl">{t('الشاشة دي مش لدورك', 'This screen is not for your role')}</h1>
            <a className="btn btn-pri" href={HOME[role]}>{t('روح لشاشتك', 'Go to your screen')}</a>
            <button className="btn" onClick={logout}>{t('ادخل بحساب تاني', 'Sign in as someone else')}</button>
          </div>
        )}
      </main>
    </>
  )
}
