import { Route } from 'react-router-dom'
import { mountStaff } from './staff'
import Kitchen from '../pages/Kitchen'

mountStaff('kitchen', <Route path="/" element={<Kitchen />} />)
