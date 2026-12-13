import { Route } from 'react-router-dom'
import { mountStaff } from './staff'
import Floor from '../pages/Floor'

mountStaff('floor', <Route path="/" element={<Floor />} />)
