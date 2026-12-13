import { Route } from 'react-router-dom'
import { mountStaff } from './staff'
import Cashier from '../pages/Cashier'

mountStaff('cashier', <Route path="/" element={<Cashier />} />)
