import { NavLink, Navigate, Route, Routes } from 'react-router-dom'
import { useLang } from '../../lib/i18n'
import { useLive } from '../../hooks/data'
import Dashboard from './Dashboard'
import MenuAdmin from './MenuAdmin'
import Team from './Team'
import TablesAdmin from './TablesAdmin'
import SettingsAdmin from './SettingsAdmin'
import Reports from './Reports'

export default function Owner() {
  const { t } = useLang()
  const live = useLive()
  if (live.data && live.data.snap.me.role !== 'owner') return <Navigate to="/view" replace />
  const tabs: [string, string][] = [['', t('الأرقام', 'Numbers')], ['reports', t('تقرير الفريق', 'Team report')], ['menu', t('المنيو', 'Menu')], ['team', t('الفريق', 'Team')], ['tables', t('الترابيزات', 'Tables')], ['settings', t('الإعدادات', 'Settings')]]
  return (
    <div>
      <nav className="flex gap-1.5 overflow-x-auto mb-6 print:hidden" aria-label={t('أقسام الإدارة', 'Owner sections')}>
        {tabs.map(([to, label]) => (
          <NavLink key={to} end to={`/${to}`} data-tour={`o-${to || 'home'}`} className={({ isActive }) => `shrink-0 rounded-xl px-4 min-h-[42px] inline-flex items-center font-semibold border-[1.5px] ${isActive ? 'bg-ink text-white border-ink' : 'bg-white border-line'}`}>{label}</NavLink>
        ))}
      </nav>
      <Routes>
        <Route index element={<Dashboard />} />
        <Route path="reports" element={<Reports />} />
        <Route path="menu" element={<MenuAdmin />} />
        <Route path="team" element={<Team />} />
        <Route path="tables" element={<TablesAdmin />} />
        <Route path="settings" element={<SettingsAdmin />} />
      </Routes>
    </div>
  )
}
