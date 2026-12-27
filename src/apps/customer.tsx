import { Route, Routes } from 'react-router-dom'
import { boot } from './boot'
import { PublicShell } from '../components/Shell'
import Home from '../pages/Home'
import TableJoin from '../pages/TableJoin'
import Order from '../pages/Order'
import Account from '../pages/Account'
import StaffLogin from '../pages/StaffLogin'
import Rate from '../pages/Rate'

boot(
  <Routes>
    <Route element={<PublicShell />}>
      <Route path="/" element={<Home />} />
      <Route path="/t/:code" element={<TableJoin />} />
      <Route path="/o/:id" element={<Order />} />
      <Route path="/account" element={<Account />} />
      <Route path="/staff" element={<StaffLogin />} />
      <Route path="/rate/:guestId" element={<Rate />} />
      <Route path="*" element={<Home />} />
    </Route>
  </Routes>,
)
