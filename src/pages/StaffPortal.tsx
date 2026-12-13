import { useLang } from '../lib/i18n'

/** links to each staff app; each one installs on its own device */
export default function StaffPortal() {
  const { t } = useLang()
  const apps: [string, string, string][] = [
    ['/kitchen/', t('المطبخ', 'Kitchen'), t('للطباخين', 'For chefs')],
    ['/floor/', t('الصالة', 'Floor'), t('للويترز', 'For waiters')],
    ['/cashier/', t('الكاشير', 'Cashier'), t('للكاشير', 'For the cashier')],
    ['/delivery/', t('الدليفري', 'Delivery'), t('لطيارين الدليفري', 'For riders')],
    ['/owner/', t('الإدارة', 'Owner'), t('لصاحب المطعم ومشرف التجربة', 'For the owner and demo supervisor')],
  ]
  return (
    <div>
      <h1 className="text-[40px] mb-2">{t('شاشات العاملين', 'Staff apps')}</h1>
      <p className="text-mut mb-4">{t('كل شاشة ليها رابط لوحدها. افتحها على جهاز الشغل واعمل "إضافة للشاشة الرئيسية" عشان تتثبت كأبليكيشن.', 'Each app has its own link. Open it on the work device and add it to the home screen to install it.')}</p>
      <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))' }}>
        {apps.map(([href, name, who]) => (
          <a key={href} href={href} className="card hover:border-herb grid gap-1"><b className="font-display font-normal text-3xl">{name}</b><span className="text-sm text-mut">{who}</span><code className="text-xs text-mut" dir="ltr">{href}</code></a>
        ))}
      </div>
    </div>
  )
}
