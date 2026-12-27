import type { ReactNode } from 'react'
import { Navigate, Outlet, Route, Routes } from 'react-router-dom'
import { boot } from './boot'
import { Brand, LangButton, StaffShell, type AppKey } from '../components/Shell'
import StaffLogin from '../pages/StaffLogin'
import Guide from '../pages/Guide'

function LoginFrame() {
  return (
    <>
      <header className="bg-sun text-sunk px-4 py-2.5 flex items-center justify-between gap-3"><Brand /><LangButton /></header>
      <main className="px-4 pt-5 pb-16 max-w-4xl mx-auto"><Outlet /></main>
    </>
  )
}

/** a staff app: its own PIN sign-in at /login, its screens behind the role guard */
export function mountStaff(app: AppKey, screens: ReactNode) {
  boot(
    <Routes>
      <Route element={<LoginFrame />}><Route path="/login" element={<StaffLogin app={app} />} /></Route>
      <Route element={<StaffShell app={app} />}><Route path="/guide" element={<Guide app={app} />} />{screens}</Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>,
    `/${app}`,
  )
}
