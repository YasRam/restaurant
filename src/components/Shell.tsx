import { NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { useLang } from '../lib/i18n'
import { api, errorText } from '../lib/api'
import { useLive, useMenu, useStaff } from '../hooks/data'
import { Avatar, Badge, Loading } from './ui'
import type { Role, Snapshot } from '../lib/types'

export const HOME: Record<Role, string> = { owner: '/owner', supervisor: '/view', chef: '/kitchen', waiter: '/floor', driver: '/delivery' }

export function Brand() {
  const { t } = useLang()
  const menu = useMenu()
  return (
    <div className="flex items-baseline gap-2">
      <b className="font-display font-normal text-[30px] leading-none">{menu.data?.settings.restaurant_name ?? t('سُفرة', 'Sofra')}</b>
    </div>
  )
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
  return (
    <>
      <header className="bg-sun text-sunk px-4 py-2.5 flex items-center justify-between gap-3 sticky top-0 z-20">
        <NavLink to="/"><Brand /></NavLink>
        <LangButton />
      </header>
      <main className="px-4 pt-5 pb-32 max-w-4xl mx-auto"><Outlet /></main>
    </>
  )
}

function counts(s: Snapshot) {
  const dine = new Set(s.sessions.filter((x) => x.kind === 'dine').map((x) => x.id))
  const readyFor = (k: string) => s.sessions.filter((x) => x.kind === k && !x.rider_id && stepOf(s, x.id) === 2).length
  return {
    chef: s.items.filter((i) => i.status === 'queued').length,
    waiter: s.calls.filter((c) => c.status === 'open').length
      + s.items.filter((i) => i.status === 'ready' && dine.has(i.session_id)).length
      + s.payments.filter((p) => p.status === 'pending' && dine.has(p.session_id)).length + readyFor('takeaway'),
    driver: readyFor('delivery'),
  }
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

/** top bar and guard for every staff screen */
export function StaffShell() {
  const { t, nm } = useLang()
  const live = useLive()
  const staff = useStaff()
  const nav = useNavigate()
  const qc = useQueryClient()
  const loc = useLocation()
  if (live.isLoading) return <Loading />
  const snap = live.data?.snap
  if (!snap?.me.real_staff_id) return <Navigate to="/staff" replace />
  const me = snap.me
  const role = me.role as Role
  const canSwitch = me.real_role === 'owner' || me.real_role === 'supervisor'
  const c = counts(snap)
  const person = staff.data?.find((p) => p.id === me.staff_id)

  const links: [string, string, number, Role[]][] = [
    ['/kitchen', t('المطبخ', 'Kitchen'), c.chef, ['chef', 'owner']],
    ['/floor', t('الصالة', 'Floor'), c.waiter, ['waiter', 'owner']],
    ['/delivery', t('الدليفري', 'Delivery'), c.driver, ['driver', 'owner']],
    ['/owner', t('الإدارة', 'Owner'), 0, ['owner']],
  ]
  const visible = links.filter((l) => l[3].includes(role))

  const actAs = async (id: string | null, to: string) => {
    try {
      await api.actAs(id)
      await qc.invalidateQueries()
      nav(to)
    } catch (e) { toast.error(errorText(e, 'ar')) }
  }
  const logout = async () => {
    await api.logout().catch(() => undefined)
    await qc.invalidateQueries()
    nav('/staff')
  }

  return (
    <>
      <header className="bg-sun text-sunk px-4 py-2 flex flex-wrap items-center gap-x-4 gap-y-2 sticky top-0 z-20">
        <Brand />
        <nav className="flex gap-1.5 overflow-x-auto order-3 basis-full md:order-none md:basis-auto md:flex-1" aria-label={t('الشاشات', 'Screens')}>
          {visible.map(([to, label, n]) => (
            <NavLink key={to} to={to} className={({ isActive }) =>
              `shrink-0 rounded-full px-4 min-h-[40px] inline-flex items-center font-semibold ${isActive ? 'bg-sunk text-[#ffe7b0]' : 'bg-white/50'}`}>
              {label}<Badge n={n} />
            </NavLink>
          ))}
        </nav>
        <div className="flex items-center gap-2 ms-auto">
          {person && <span className="hidden sm:flex items-center gap-2 text-sm font-semibold"><Avatar person={person} size={32} />{nm(person)}</span>}
          <LangButton />
          <button className="border-[1.5px] border-sunk/35 rounded-full px-3 min-h-[38px] text-sm font-semibold" onClick={logout}>{t('خروج', 'Sign out')}</button>
        </div>
      </header>
      {canSwitch && (
        <div className="bg-sunk text-[#ffe7b0] px-4 py-2 flex items-center gap-2 overflow-x-auto text-sm sticky top-[56px] z-10">
          <span className="font-semibold shrink-0">{t('تشوف كـ:', 'View as:')}</span>
          <button onClick={() => actAs(null, HOME[me.real_role as Role])}
            className={`shrink-0 rounded-full px-3 min-h-[34px] ${me.staff_id === me.real_staff_id && loc.pathname !== '/view' ? 'bg-sun text-sunk' : 'bg-white/10'}`}>
            {t('أنا', 'Me')}
          </button>
          <button onClick={() => actAs(null, '/view')}
            className={`shrink-0 rounded-full px-3 min-h-[34px] ${loc.pathname === '/view' ? 'bg-sun text-sunk' : 'bg-white/10'}`}>
            {t('الزباين', 'Customers')}
          </button>
          {staff.data?.filter((p) => p.active && p.id !== me.real_staff_id && p.role !== 'supervisor').map((p) => (
            <button key={p.id} onClick={() => actAs(p.id, HOME[p.role])}
              className={`shrink-0 rounded-full ps-1 pe-3 min-h-[34px] flex items-center gap-2 ${me.staff_id === p.id ? 'bg-sun text-sunk' : 'bg-white/10'}`}>
              <Avatar person={p} size={26} />{nm(p)}
            </button>
          ))}
        </div>
      )}
      <main className="px-4 pt-5 pb-24 max-w-[1320px] mx-auto" key={loc.pathname + (me.staff_id ?? '')}><Outlet /></main>
    </>
  )
}
