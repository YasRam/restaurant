import { Link } from 'react-router-dom'
import { useLang } from '../lib/i18n'
import { useLive } from '../hooks/data'
import { APP_TOURS, COMMON, GUIDES, PAGE_TOURS } from '../lib/guide'
import { Credit, type AppKey } from '../components/Shell'

/** how each staff screen works, in plain words, with a button to replay the tour */
export default function Guide({ app }: { app: AppKey }) {
  const { t, lang } = useLang()
  const live = useLive()
  const i = lang === 'ar' ? 0 : 1
  const staffId = live.data?.snap.me.real_staff_id
  const replay = () => {
    // forget every tour of this app, so its first page starts the full tour again
    if (staffId) { try { Object.keys(localStorage).filter((k) => k.startsWith(`sofra-tour:${app}`) && k.endsWith(`:${staffId}`)).forEach((k) => localStorage.removeItem(k)) } catch { /* ignore */ } }
    location.href = `/${app}/`
  }
  const screen = [...(APP_TOURS[app] ?? []), ...Object.entries(PAGE_TOURS).filter(([k]) => k.startsWith(`${app}/`)).flatMap(([, v]) => v)]
  return (
    <div className="grid gap-5 max-w-3xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[36px]">{t('الشرح', 'Guide')}</h1>
        <div className="flex gap-2">
          <button className="btn btn-pri" onClick={replay}>{t('▶ ابدأ الجولة تاني', '▶ Replay the tour')}</button>
          <Link className="btn" to="/">{t('رجوع', 'Back')}</Link>
        </div>
      </div>

      <section className="card grid gap-3">
        <h2 className="text-2xl">{t('أجزاء الشاشة', 'Parts of the screen')}</h2>
        {screen.map((s) => (
          <div key={s.el} className="border-b border-line last:border-0 pb-2">
            <b>{s.title[i]}</b>
            <p className="text-sm text-mut leading-relaxed">{s.body[i]}</p>
          </div>
        ))}
      </section>

      {[...GUIDES[app], ...COMMON.guide].map((g) => (
        <details key={g.title[1]} className="card group" open={false}>
          <summary className="cursor-pointer text-xl font-bold list-none flex justify-between items-center">
            {g.title[i]}<span className="text-mut group-open:rotate-180 transition-transform">⌄</span>
          </summary>
          <ul className="mt-3 grid gap-2 list-disc ps-5">
            {g.points.map((p) => <li key={p[1]} className="leading-relaxed">{p[i]}</li>)}
          </ul>
        </details>
      ))}
      <Credit />
    </div>
  )
}
