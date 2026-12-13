import { Route } from 'react-router-dom'
import { mountStaff } from './staff'
import Owner from '../pages/owner/Owner'
import ViewAs from '../pages/ViewAs'

mountStaff('owner', <>
  <Route path="/view" element={<ViewAs />} />
  <Route path="/*" element={<Owner />} />
</>)
