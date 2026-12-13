import { Route } from 'react-router-dom'
import { mountStaff } from './staff'
import Delivery from '../pages/Delivery'

mountStaff('delivery', <Route path="/" element={<Delivery />} />)
