import React, { type ReactNode } from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Toaster } from 'sonner'
import '../index.css'
import { LangProvider, useLang } from '../lib/i18n'
import { configured } from '../lib/supabase'

const qc = new QueryClient({ defaultOptions: { queries: { retry: 1, staleTime: 2_000 } } })

function NotConfigured() {
  return (
    <div className="max-w-lg mx-auto p-6 mt-16 card">
      <h1 className="text-3xl mb-2">ناقص ربط Supabase</h1>
      <p>اعمل ملف <code dir="ltr">.env.local</code> فيه <code dir="ltr">VITE_SUPABASE_URL</code> و <code dir="ltr">VITE_SUPABASE_ANON_KEY</code> زي <code dir="ltr">.env.example</code>، وبعدين شغّل التطبيق تاني. الخطوات كاملة في README.</p>
    </div>
  )
}

function Frame({ children }: { children: ReactNode }) {
  const { lang } = useLang()
  if (!configured) return <NotConfigured />
  return <><Toaster position="top-center" dir={lang === 'ar' ? 'rtl' : 'ltr'} richColors />{children}</>
}

/** mounts one role's app under its own path, e.g. /kitchen */
export function boot(app: ReactNode, basename = '/') {
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <QueryClientProvider client={qc}>
        <LangProvider>
          <BrowserRouter basename={basename}><Frame>{app}</Frame></BrowserRouter>
        </LangProvider>
      </QueryClientProvider>
    </React.StrictMode>,
  )
}
