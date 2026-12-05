import type { Lang } from './i18n'

export const money = (x: number | null | undefined, lang: Lang) =>
  `${(Math.round((x ?? 0) * 100) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 })} ${lang === 'en' ? 'EGP' : 'ج'}`

export const minutes = (x: number, lang: Lang) => `${Math.max(0, Math.round(x))} ${lang === 'en' ? 'min' : 'د'}`

export function ago(iso: string | null | undefined, now: number, lang: Lang) {
  if (!iso) return ''
  const m = Math.floor((now - new Date(iso).getTime()) / 60000)
  if (m < 1) return lang === 'en' ? 'now' : 'دلوقتي'
  if (m < 60) return lang === 'en' ? `${m} min ago` : `من ${m} د`
  const h = Math.floor(m / 60)
  return lang === 'en' ? `${h} h ago` : `من ${h} س`
}

export const initial = (name: string) => (name || '?').trim().charAt(0)
