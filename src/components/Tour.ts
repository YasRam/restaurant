import { driver } from 'driver.js'
import 'driver.js/dist/driver.css'
import { APP_TOURS, COMMON, PAGE_TOURS, pageKey, tourKey, type TourStep } from '../lib/guide'
import type { AppKey } from './Shell'

const store = {
  get: (k: string) => { try { return localStorage.getItem(k) === '1' } catch { return true } },
  set: (k: string) => { try { localStorage.setItem(k, '1') } catch { /* private mode: shows again next time */ } },
  clearApp: (app: AppKey, staffId: string) => {
    try {
      Object.keys(localStorage).filter((k) => k.startsWith(`sofra-tour:${app}`) && k.endsWith(`:${staffId}`)).forEach((k) => localStorage.removeItem(k))
    } catch { /* ignore */ }
  },
}

export type TourMode = 'page' | 'full'

/** which tour this visit should show by itself: the whole app the first time, then each new page once */
export function autoTour(app: AppKey, path: string, staffId: string): TourMode | null {
  if (!store.get(tourKey(app, '', staffId))) return 'full'
  if (!store.get(tourKey(app, path, staffId)) && PAGE_TOURS[pageKey(app, path)]?.length) return 'page'
  return null
}

export function hasPageTour(app: AppKey, path: string) {
  return !!PAGE_TOURS[pageKey(app, path)]?.length
}

/** "page": this page's sections; "full": the app from the start, this page included */
export function startTour(app: AppKey, path: string, staffId: string, lang: 'ar' | 'en', mode: TourMode) {
  const i = lang === 'ar' ? 0 : 1
  const page = PAGE_TOURS[pageKey(app, path)] ?? []
  if (mode === 'full') store.clearApp(app, staffId)
  const list: TourStep[] = mode === 'full' ? [...(APP_TOURS[app] ?? []), ...page, ...COMMON.end] : page
  const steps = list
    .map((s) => ({ s, node: document.querySelector<HTMLElement>(`[data-tour="${s.el}"]`) }))
    .filter((x) => x.node && x.node.offsetParent !== null)
    .map(({ s, node }) => ({ element: node!, popover: { title: s.title[i], description: s.body[i] } }))
  const done = () => {
    store.set(tourKey(app, path, staffId))
    if (mode === 'full') store.set(tourKey(app, '', staffId))
  }
  if (!steps.length) { done(); return }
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
    // a clear way out on every step; the ؟ menu brings the tour back
    onPopoverRender: (pop) => {
      const skip = document.createElement('button')
      skip.type = 'button'
      skip.className = 'sofra-tour-skip'
      skip.textContent = lang === 'ar' ? 'تخطّي الجولة' : 'Skip tour'
      skip.onclick = () => d.destroy()
      pop.footerButtons.prepend(skip)
    },
    onDestroyed: done,
  })
  d.drive()
}
