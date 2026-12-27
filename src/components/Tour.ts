import { driver } from 'driver.js'
import 'driver.js/dist/driver.css'
import { COMMON, TOURS, tourKey } from '../lib/guide'
import type { AppKey } from './Shell'

function remember(app: AppKey, staffId: string) {
  try { localStorage.setItem(tourKey(app, staffId), '1') } catch { /* private mode: the tour shows again next time */ }
}

export function tourSeen(app: AppKey, staffId: string) {
  try { return localStorage.getItem(tourKey(app, staffId)) === '1' } catch { return true }
}

/** walks through the screen's sections that are on the page now; steps whose section is hidden are skipped */
export function startTour(app: AppKey, staffId: string, lang: 'ar' | 'en') {
  const i = lang === 'ar' ? 0 : 1
  const steps = [...COMMON.start, ...TOURS[app], ...COMMON.end]
    .map((s) => ({ s, node: document.querySelector<HTMLElement>(`[data-tour="${s.el}"]`) }))
    .filter((x) => x.node && x.node.offsetParent !== null)
    .map(({ s, node }) => ({ element: node!, popover: { title: s.title[i], description: s.body[i] } }))
  if (!steps.length) return
  const d = driver({
    steps,
    showProgress: true,
    allowClose: true,
    overlayOpacity: 0.55,
    stagePadding: 6,
    stageRadius: 12,
    popoverClass: 'sofra-tour',
    nextBtnText: lang === 'ar' ? 'التالي' : 'Next',
    prevBtnText: lang === 'ar' ? 'السابق' : 'Back',
    doneBtnText: lang === 'ar' ? 'تمام' : 'Done',
    progressText: lang === 'ar' ? '{{current}} من {{total}}' : '{{current}} of {{total}}',
    onDestroyed: () => remember(app, staffId),
  })
  d.drive()
}
