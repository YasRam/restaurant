import asyncio, re
from playwright.async_api import async_playwright, expect
BASE='http://localhost:4173'
T2=open('t2code').read().strip()
SHOTS='shots/'
errs=[]
async def ctx(b, w=1280, h=900, mobile=False):
    c=await b.new_context(viewport={'width':w,'height':h}, service_workers='block', is_mobile=mobile)
    await c.route(re.compile(r'fonts\.(googleapis|gstatic)'), lambda r: r.abort())
    p=await c.new_page()
    p.on('pageerror', lambda e: errs.append(f'pageerror: {e}'))
    p.on('console', lambda m: errs.append(f'console {m.type}: {m.text[:200]}') if m.type=='error' and 'websocket' not in m.text.lower() and 'realtime' not in m.text.lower() and 'ERR_FAILED' not in m.text else None)
    return c,p
async def staff_login(p, app, name, pin):
    await p.goto(BASE+f'/{app}/login'); await p.get_by_role('button', name=re.compile(name)).first.click()
    for d in pin: await p.get_by_role('button', name=d, exact=True).click()
    if len(pin)<8: await p.get_by_role('button', name='دخول').click()
    await p.wait_for_timeout(1200)
async def main():
    import os; os.makedirs(SHOTS, exist_ok=True)
    async with async_playwright() as pw:
        b=await pw.chromium.launch()
        # ---- customer joins table 2 on a phone
        cc,cu=await ctx(b,390,844,True)
        await cu.goto(f'{BASE}/t/{T2}'); await cu.fill('input', 'يوسف'); await cu.get_by_role('button', name='ادخل الترابيزة').click()
        await cu.wait_for_url(re.compile('/o/')); await cu.wait_for_timeout(1500); await cu.screenshot(path=SHOTS+'c1_menu.png', full_page=True)
        await cu.get_by_role('button', name='أطباق رئيسية').click(); await cu.get_by_role('button', name=re.compile('كشري')).first.click()
        await cu.get_by_label('بصل مقرمش').uncheck(); await cu.get_by_label('صلصة زيادة').check()
        await cu.get_by_role('button', name='360°').click(); await cu.wait_for_timeout(600); await cu.screenshot(path=SHOTS+'c2_dish.png')
        await cu.get_by_role('button', name=re.compile('ضيف للسلة')).click()
        await cu.get_by_role('button', name='مشروبات').click(); await cu.get_by_role('button', name=re.compile('شاي بالنعناع')).first.click()
        await cu.get_by_role('button', name=re.compile('ضيف للسلة')).click()
        await cu.get_by_role('button', name=re.compile('^السلة')).click(); await cu.get_by_role('button', name='بالترتيب').click()
        await cu.screenshot(path=SHOTS+'c3_cart.png'); await cu.get_by_role('button', name='ابعت للمطبخ').click(); await cu.wait_for_timeout(1500)
        await cu.screenshot(path=SHOTS+'c4_orders.png', full_page=True)
        await cu.get_by_role('button', name='نادي الويتر').click(); await cu.get_by_role('button', name='مياه ومناديل').click(); await cu.wait_for_timeout(800)
        # ---- chef
        kc,ch=await ctx(b)
        await staff_login(ch, 'kitchen', 'شيف كريم', '1111'); await ch.wait_for_url(re.compile('/kitchen/')); await ch.wait_for_timeout(800)
        await ch.screenshot(path=SHOTS+'k1.png', full_page=True)
        n=await ch.get_by_role('button', name='ابدأ').count(); print('chef queue start buttons', n)
        await ch.get_by_role('button', name='ابدأ').first.click(); await ch.wait_for_timeout(800)
        await ch.get_by_role('button', name='رسالة للويتر').first.click(); await ch.get_by_role('button', name=re.compile('تحبوه حار')).click(); await ch.wait_for_timeout(800)
        await ch.screenshot(path=SHOTS+'k2.png', full_page=True)
        # the waiter asks the guest and answers the kitchen
        wc,wa=await ctx(b)
        await staff_login(wa, 'floor', 'أحمد', '3333'); await wa.wait_for_url(re.compile('/floor/')); await wa.wait_for_timeout(1000)
        await wa.screenshot(path=SHOTS+'w0_kitchen_msg.png', full_page=True)
        await wa.get_by_role('button', name='حار', exact=True).first.click(); await wa.wait_for_timeout(800)
        await ch.reload(); await ch.wait_for_timeout(1000); print('chef sees waiter reply', await ch.get_by_text('رد الويتر').count())
        print('customer sees no kitchen message', await cu.get_by_text('تحبوه حار').count())
        # chef finishes all my items
        for _ in range(8):
            if await ch.get_by_role('button', name='ابدأ').count()==0: break
            await ch.get_by_role('button', name='ابدأ').first.click(); await ch.wait_for_timeout(500)
        for _ in range(12):
            if await ch.get_by_role('button', name='خلص', exact=True).count()==0: break
            await ch.get_by_role('button', name='خلص', exact=True).first.click(); await ch.wait_for_timeout(500)
        # ---- waiter
        await wa.reload(); await wa.wait_for_timeout(1000)
        await wa.screenshot(path=SHOTS+'w1.png', full_page=True)
        await wa.get_by_role('button', name='أنا رايح').first.click(); await wa.wait_for_timeout(500)
        while await wa.get_by_role('button', name='اتقدّم', exact=True).count():
            await wa.get_by_role('button', name='اتقدّم', exact=True).first.click(); await wa.wait_for_timeout(500)
        # online payment is off: the customer asks to pay cash
        await cu.reload(); await cu.wait_for_timeout(1200); await cu.get_by_role('button', name='الحساب', exact=True).first.click(); await cu.wait_for_timeout(500)
        await cu.screenshot(path=SHOTS+'c5_bill.png', full_page=True)
        print('online pay button hidden', await cu.get_by_role('button', name='ادفع من الموبايل').count()==0)
        await cu.get_by_role('button', name='كاش للويتر').click(); await cu.wait_for_timeout(1000)
        # waiter edits nothing served, collects cash; the table closes itself and gets a new code
        await wa.reload(); await wa.wait_for_timeout(1200)
        await wa.locator('button', has=wa.locator('b', has_text=re.compile('^2$'))).first.click(); await wa.wait_for_timeout(500)
        await wa.screenshot(path=SHOTS+'w2_table.png')
        await wa.get_by_role('button', name='حصّلت كاش').first.click(); await wa.wait_for_timeout(1500)
        await wa.screenshot(path=SHOTS+'w3_new_qr.png')
        new_code = await wa.locator('code').first.inner_text(); print('new table code', new_code != T2)
        await cu.reload(); await cu.wait_for_timeout(1500); await cu.screenshot(path=SHOTS+'c7_thanks.png', full_page=True)
        print('thanks shown', await cu.get_by_text('شكراً لزيارتكم').count())
        # ---- delivery customer
        dc,dcu=await ctx(b,390,844,True)
        await dcu.goto(BASE+'/'); await dcu.get_by_role('button', name='ديليفري').click()
        await dcu.get_by_label('الاسم').fill('هالة'); await dcu.get_by_label('الموبايل').fill('01005550142'); await dcu.get_by_label('العنوان بالتفصيل').fill('12 ش الجيش، الدور 3')
        await dcu.context.grant_permissions(['geolocation']); await dcu.context.set_geolocation({'latitude':31.2301,'longitude':29.9187})
        await dcu.get_by_role('button', name=re.compile('استخدم موقعي')).click(); await dcu.wait_for_timeout(1500)
        print('delivery quote shown', await dcu.get_by_text(re.compile('كم تقريباً')).count())
        await dcu.screenshot(path=SHOTS+'d0_map.png', full_page=True)
        await dcu.get_by_role('button', name='ابدأ الطلب').click(); await dcu.wait_for_url(re.compile('/o/')); await dcu.wait_for_timeout(1200)
        await dcu.get_by_role('button', name=re.compile('شاي بالنعناع')).first.click(); await dcu.get_by_role('button', name=re.compile('ضيف للسلة')).click()
        await dcu.get_by_role('button', name=re.compile('^السلة')).click(); await dcu.get_by_role('button', name='ابعت للمطبخ').click(); await dcu.wait_for_timeout(1200)
        await dcu.get_by_role('button', name='الدفع', exact=True).click(); await dcu.get_by_role('button', name='كاش للطيار').click(); await dcu.wait_for_timeout(1000)
        await dcu.screenshot(path=SHOTS+'d1_customer.png', full_page=True)
        await ch.reload(); await ch.wait_for_timeout(1000); print('kitchen hides unconfirmed', await ch.get_by_text('هالة').count()==0)
        await wa.keyboard.press('Escape'); await wa.goto(BASE+'/floor/'); await wa.wait_for_timeout(1200)
        await wa.screenshot(path=SHOTS+'w4_confirm.png', full_page=True)
        await wa.get_by_role('button', name='اتأكد، ابعته للمطبخ').first.click(); await wa.wait_for_timeout(1000)
        await ch.reload(); await ch.wait_for_timeout(1200)
        for _ in range(8):
            if await ch.get_by_role('button', name='ابدأ').count()==0: break
            await ch.get_by_role('button', name='ابدأ').first.click(); await ch.wait_for_timeout(400)
        for _ in range(12):
            if await ch.get_by_role('button', name='خلص', exact=True).count()==0: break
            await ch.get_by_role('button', name='خلص', exact=True).first.click(); await ch.wait_for_timeout(400)
        rc,rd=await ctx(b)
        await staff_login(rd, 'delivery', 'محمود', '5555'); await rd.wait_for_url(re.compile('/delivery/')); await rd.wait_for_timeout(1000)
        await rd.screenshot(path=SHOTS+'r1.png', full_page=True)
        print('rider pickup buttons', await rd.get_by_role('button', name='استلمته وخارج').count())
        await rd.get_by_role('button', name='استلمته وخارج').last.click(); await rd.wait_for_timeout(800)
        await dcu.reload(); await dcu.wait_for_timeout(1200); await dcu.screenshot(path=SHOTS+'d2_track.png', full_page=True)
        await rd.get_by_role('button', name=re.compile('ووصل')).first.click(); await rd.wait_for_timeout(1000)
        await rd.screenshot(path=SHOTS+'r2.png', full_page=True)
        # ---- supervisor
        sc,su=await ctx(b)
        await staff_login(su, 'owner', 'مشرف التجربة', '9999'); await su.wait_for_url(re.compile('/owner/view')); await su.wait_for_timeout(1000)
        await su.screenshot(path=SHOTS+'s1_view.png', full_page=True)
        await su.get_by_role('button', name=re.compile('شيف منى')).first.click(); await su.wait_for_url(re.compile('/kitchen')); await su.wait_for_timeout(1000)
        await su.screenshot(path=SHOTS+'s2_as_chef.png')
        await su.get_by_role('button', name='الزباين').click(); await su.wait_for_url(re.compile('/owner/view')); await su.wait_for_timeout(800)
        await su.get_by_role('button', name='على ترابيزة 5').click(); await su.get_by_label('اسم الزبون').fill('زبون المشرف'); await su.get_by_role('button', name='ادخل كزبون').click()
        await su.wait_for_url(re.compile('/o/.*as=')); await su.wait_for_timeout(1500)
        await su.get_by_role('button', name=re.compile('شاي بالنعناع')).first.click(); await su.get_by_role('button', name=re.compile('ضيف للسلة')).click()
        await su.get_by_role('button', name=re.compile('^السلة')).click(); await su.get_by_role('button', name='ابعت للمطبخ').click(); await su.wait_for_timeout(1200)
        await su.screenshot(path=SHOTS+'s3_as_guest.png', full_page=True)
        await su.goto(BASE+'/owner/view'); await su.wait_for_timeout(1200); print('view links', await su.get_by_role('link', name=re.compile('ادخل كـ')).count())
        await su.get_by_role('button', name=re.compile('أ. حسام')).first.click(); await su.wait_for_url(re.compile('/owner')); await su.wait_for_timeout(2000)
        await su.screenshot(path=SHOTS+'s4_as_owner.png', full_page=True)
        # ---- owner screens
        oc,ow=await ctx(b)
        await staff_login(ow, 'owner', 'أ. حسام', '123456'); await ow.wait_for_url(re.compile('/owner/')); await ow.wait_for_timeout(2000)
        await ow.screenshot(path=SHOTS+'o1_dash.png', full_page=True)
        await ow.locator('button:not([disabled])', has_text='استلمت منه').first.click(); await ow.wait_for_timeout(800)
        await ow.get_by_role('link', name='المنيو').click(); await ow.wait_for_timeout(800)
        await ow.get_by_role('button', name='أكلة جديدة').click()
        await ow.get_by_label('الاسم بالعربي').fill('فتة باللحمة'); await ow.get_by_label('السعر (ج)').fill('180')
        await ow.get_by_role('button', name='+ مكون').click(); await ow.locator('input:not([type])').last.fill('رز')
        await ow.screenshot(path=SHOTS+'o2_editor.png'); await ow.get_by_role('button', name='احفظ الأكلة').click(); await ow.wait_for_timeout(1000)
        print('new dish listed', await ow.get_by_text('فتة باللحمة').count())
        await ow.get_by_role('link', name='الفريق', exact=True).click(); await ow.wait_for_timeout(800)
        await ow.get_by_role('button', name='عامل جديد').click(); await ow.get_by_label('الاسم بالعربي').fill('ياسمين')
        await ow.get_by_role('button', name='احفظ', exact=True).click(); await ow.wait_for_timeout(1000)
        await ow.screenshot(path=SHOTS+'o3_team.png', full_page=True)
        await ow.get_by_role('link', name='الترابيزات').click(); await ow.wait_for_timeout(1000); await ow.screenshot(path=SHOTS+'o4_tables.png')
        await ow.get_by_role('link', name='الإعدادات').click(); await ow.wait_for_timeout(800); await ow.screenshot(path=SHOTS+'o5_settings.png', full_page=True)
        await ow.get_by_role('link', name='تقرير الفريق').click(); await ow.wait_for_timeout(1200); await ow.screenshot(path=SHOTS+'o6_report.png', full_page=True)
        print('report cards', await ow.locator('article.card').count())
        # new staff can log in
        nc,nw=await ctx(b,390,844,True)
        # first sign-in: she chooses her PIN and types it twice
        await nw.goto(BASE+'/floor/login'); await nw.get_by_role('button', name=re.compile('ياسمين')).first.click()
        print('first pin prompt', await nw.get_by_text('أول مرة تدخل').count())
        for d in '7777': await nw.get_by_role('button', name=d, exact=True).click()
        await nw.get_by_role('button', name='التالي').click()
        for d in '7777': await nw.get_by_role('button', name=d, exact=True).click()
        await nw.get_by_role('button', name='دخول').click(); await nw.wait_for_timeout(1500); print('new waiter at', nw.url)
        await nw.screenshot(path=SHOTS+'m_waiter.png', full_page=True)
        print('mobile width', await nw.evaluate('document.documentElement.scrollWidth'))

        # ---- customer account page (anonymous)
        await cu.goto(BASE+'/account'); await cu.wait_for_timeout(1200); await cu.screenshot(path=SHOTS+'a1_account.png', full_page=True)
        print('account google button', await cu.get_by_role('button', name='ادخل بجوجل').count(), 'history rows', await cu.get_by_text('ترابيزة 2').count())
        # ---- owner switches cash to the cashier
        await ow.get_by_role('link', name='الإعدادات').click(); await ow.wait_for_timeout(600)
        await ow.get_by_role('button', name='الكاشير', exact=True).click(); await ow.get_by_role('button', name='احفظ').first.click(); await ow.wait_for_timeout(1000)
        T3=open('t3code').read().strip()
        xc,xu=await ctx(b,390,844,True)
        await xu.goto(f'{BASE}/t/{T3}'); await xu.fill('input','كريم'); await xu.get_by_role('button', name='ادخل الترابيزة').click(); await xu.wait_for_url(re.compile('/o/')); await xu.wait_for_timeout(1000)
        await xu.get_by_role('button', name=re.compile('شاي بالنعناع')).first.click(); await xu.get_by_role('button', name=re.compile('ضيف للسلة')).click()
        await xu.get_by_role('button', name=re.compile('^السلة')).click(); await xu.get_by_label('ملاحظة على الأوردر كله').fill('عيد ميلاد')
        await xu.get_by_role('button', name='ابعت للمطبخ').click(); await xu.wait_for_timeout(1000)
        await xu.get_by_role('button', name='الحساب', exact=True).first.click(); await xu.get_by_role('button', name='كاش للكاشير').click(); await xu.wait_for_timeout(1000)
        await xu.screenshot(path=SHOTS+'x1_cust_cash.png', full_page=True)
        await wa.goto(BASE+'/floor/'); await wa.wait_for_timeout(1200)
        print('waiter cash column in cashier mode', await wa.get_by_text('كاش مستني تحصيل').count())
        # takeaway for the cashier
        tc,tu=await ctx(b,390,844,True)
        await tu.goto(BASE+'/'); await tu.get_by_role('button', name='تيك أواي').click()
        await tu.get_by_label('الاسم').fill('سامح'); await tu.get_by_label('الموبايل').fill('01225550188'); await tu.get_by_role('button', name='ابدأ الطلب').click()
        await tu.wait_for_url(re.compile('/o/')); await tu.wait_for_timeout(1000)
        await tu.get_by_role('button', name=re.compile('عصير مانجو')).first.click(); await tu.get_by_role('button', name=re.compile('ضيف للسلة')).click()
        await tu.get_by_role('button', name=re.compile('^السلة')).click(); await tu.get_by_role('button', name='ابعت للمطبخ').click(); await tu.wait_for_timeout(1000)
        await tu.screenshot(path=SHOTS+'t1_wait_confirm.png', full_page=True)
        kc2,ca=await ctx(b)
        await staff_login(ca, 'cashier', 'يوسف', '8888'); await ca.wait_for_url(re.compile('/cashier/')); await ca.wait_for_timeout(1200)
        await ca.get_by_role('button', name='اتأكد، ابعته للمطبخ').first.click(); await ca.wait_for_timeout(1000)
        await ch.goto(BASE+'/kitchen/'); await ch.wait_for_timeout(1200)
        print('kitchen note shown', await ch.get_by_text('عيد ميلاد').count())
        for _ in range(8):
            if await ch.get_by_role('button', name='ابدأ').count()==0: break
            await ch.get_by_role('button', name='ابدأ').first.click(); await ch.wait_for_timeout(400)
        for _ in range(12):
            if await ch.get_by_role('button', name='خلص', exact=True).count()==0: break
            await ch.get_by_role('button', name='خلص', exact=True).first.click(); await ch.wait_for_timeout(400)
        await ca.reload(); await ca.wait_for_timeout(1200)
        await ca.screenshot(path=SHOTS+'x2_cashier.png', full_page=True)
        wa_link = await ca.locator('a', has_text='واتساب').first.get_attribute('href'); print('whatsapp', wa_link[:60])
        await ca.get_by_role('button', name=re.compile('واتسلّم')).first.click(); await ca.wait_for_timeout(800)
        await ca.get_by_role('button', name='افتح الحساب').first.click(); await ca.wait_for_timeout(500)
        await ca.get_by_role('button', name='حصّلت كاش').first.click(); await ca.wait_for_timeout(800)
        await ca.get_by_role('button', name='اقفل الترابيزة').click(); await ca.wait_for_timeout(1000)
        await ca.screenshot(path=SHOTS+'x3_cashier_after.png', full_page=True)
        print('cashier debt shown', await ca.locator('text=/1[0-9]{2}\\.?[0-9]* ج/').count())
        # a chef opening the floor app is told it is not theirs
        await ch.goto(BASE+'/floor/'); await ch.wait_for_timeout(1200); print('wrong app guard', await ch.get_by_text('الشاشة دي مش لدورك').count())
        for app in ['', 'kitchen/', 'floor/', 'cashier/', 'delivery/', 'owner/']:
            await nw.goto(BASE+'/'+app); await nw.wait_for_timeout(700)
            w=await nw.evaluate('document.documentElement.scrollWidth')
            if w>390: print('OVERFLOW', app, w)
        print('ERRORS', len(errs)); [print(' ', e) for e in errs[:20]]
        await b.close()
asyncio.run(main())
