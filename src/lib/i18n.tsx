import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Named } from './types'

export type Lang = 'ar' | 'en'

interface LangCtx {
  lang: Lang
  setLang: (l: Lang) => void
  /** pick the Arabic or English text */
  t: (ar: string, en: string) => string
  /** pick name_ar / name_en of a database row */
  nm: (row: Named | { ar: string; en: string } | null | undefined) => string
}

const Ctx = createContext<LangCtx | null>(null)

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>(() => (localStorage.getItem('sofra-lang') as Lang) || 'ar')
  useEffect(() => {
    localStorage.setItem('sofra-lang', lang)
    document.documentElement.lang = lang
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr'
  }, [lang])
  const value = useMemo<LangCtx>(() => ({
    lang,
    setLang,
    t: (ar, en) => (lang === 'en' ? en : ar),
    nm: (row) => {
      if (!row) return ''
      if ('name_ar' in row) return lang === 'en' ? row.name_en || row.name_ar : row.name_ar
      return lang === 'en' ? row.en : row.ar
    },
  }), [lang])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useLang() {
  const c = useContext(Ctx)
  if (!c) throw new Error('LangProvider missing')
  return c
}
