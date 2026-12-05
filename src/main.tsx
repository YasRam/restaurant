import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Toaster } from 'sonner'
import './index.css'
import { LangProvider, useLang } from './lib/i18n'
import { configured } from './lib/supabase'
import { PublicShell, StaffShell } from './components/Shell'
import Home from './pages/Home'
import TableJoin from './pages/TableJoin'
import Order from './pages/Order'
import StaffLogin from './pages/StaffLogin'
import Kitchen from './pages/Kitchen'
import Floor from './pages/Floor'
import Delivery from './pages/Delivery'
import ViewAs from './pages/ViewAs'
import Owner from './pages/owner/Owner'

const qc = new QueryClient({ defaultOptions: { queries: { retry: 1, staleTime: 2_000 } } })

function NotConfigured() {
  return (
    <div className="max-w-lg mx-auto p-6 mt-16 card">
      <h1 className="text-3xl mb-2">ناقص ربط Supabase</h1>
      <p>اعمل ملف <code dir="ltr">.env</code> فيه <code dir="ltr">VITE_SUPABASE_URL</code> و <code dir="ltr">VITE_SUPABASE_ANON_KEY</code> زي <code dir="ltr">.env.example</code>، وبعدين شغّل التطبيق تاني. الخطوات كاملة في README.</p>
    </div>
  )
}

function App() {
  const { lang } = useLang()
  if (!configured) return <NotConfigured />
  return (
    <>
      <Toaster position="top-center" dir={lang === 'ar' ? 'rtl' : 'ltr'} richColors />
      <Routes>
        <Route element={<PublicShell />}>
          <Route path="/" element={<Home />} />
          <Route path="/t/:code" element={<TableJoin />} />
          <Route path="/o/:id" element={<Order />} />
          <Route path="/staff" element={<StaffLogin />} />
        </Route>
        <Route element={<StaffShell />}>
          <Route path="/kitchen" element={<Kitchen />} />
          <Route path="/floor" element={<Floor />} />
          <Route path="/delivery" element={<Delivery />} />
          <Route path="/view" element={<ViewAs />} />
          <Route path="/owner/*" element={<Owner />} />
        </Route>
      </Routes>
    </>
  )
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QueryClientProvider client={qc}>
      <LangProvider>
        <BrowserRouter><App /></BrowserRouter>
      </LangProvider>
    </QueryClientProvider>
  </React.StrictMode>,
)
