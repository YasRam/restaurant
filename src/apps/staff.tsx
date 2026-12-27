import type { ReactNode } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { boot } from './boot'
import { StaffShell, type AppKey } from '../components/Shell'
import Guide from '../pages/Guide'

/** every staff app signs in through the one sign-in page */
function ToSignIn() {
  location.replace('/staff')
  return null
}

/** a staff app: its screens behind the role guard; /login sends to the shared sign-in */
export function mountStaff(app: AppKey, screens: ReactNode) {
  boot(
    <Routes>
      <Route path="/login" element={<ToSignIn />} />
      <Route element={<StaffShell app={app} />}><Route path="/guide" element={<Guide app={app} />} />{screens}</Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>,
    `/${app}`,
  )
}
