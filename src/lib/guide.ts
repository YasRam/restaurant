import type { AppKey } from '../components/Shell'

/** [Arabic, English] */
export type Txt = [string, string]
export interface TourStep { el: string; title: Txt; body: Txt }
export interface GuideSection { title: Txt; points: Txt[] }

const common: { start: TourStep[]; end: TourStep[]; guide: GuideSection[] } = {
  start: [],
  end: [
    { el: 's-apps', title: ['الشاشات', 'Screens'], body: ['من هنا تتنقل بين الشاشات المسموحة لدورك. الرقم الأحمر جنب الشاشة معناه فيه حاجة مستنياك فيها.', 'Move between the screens your role can use. A red number means something is waiting there.'] },
    { el: 's-viewas', title: ['تشوف كـ', 'View as'], body: ['تقدر تشوف الأبليكيشن من عين أي حد في الفريق أو من عين الزباين. اللي بتعمله وانت شايف كحد تاني بيتسجل باسمه.', 'See the app as anyone on the team or as the customers. What you do while viewing as someone is recorded as them.'] },
    { el: 's-help', title: ['الشرح', 'Guide'], body: ['لو نسيت حاجة دوس هنا: هتلاقي شرح كل شاشة، وتقدر تعيد الجولة دي في أي وقت.', 'Forgot something? Press here for the guide to every screen, and to replay this tour any time.'] },
  ],
  guide: [
    { title: ['الدخول والـ PIN', 'Sign-in and PIN'], points: [
      ['أول مرة تدخل بتختار PIN ليك وتكتبه مرتين. متقولهوش لحد.', 'The first time you sign in you choose a PIN and type it twice. Keep it to yourself.'],
      ['لو نسيته، اطلب من صاحب المطعم يدوس "جدّد الـ PIN"، وتختار واحد جديد في أول دخول.', 'If you forget it, ask the owner to press "Renew PIN" and choose a new one at your next sign-in.'],
      ['5 محاولات غلط ورا بعض بتقفل الدخول 5 دقايق.', 'Five wrong tries in a row lock sign-in for 5 minutes.'],
      ['"خروج" من فوق بتطلّعك من الجهاز ده بس.', '"Sign out" at the top signs out this device only.'],
    ] },
    { title: ['التنبيهات', 'Alerts'], points: [
      ['الشاشة بتتحدّث لوحدها أول ما يحصل أي جديد، من غير ما تعمل تحديث.', 'Screens update by themselves as soon as anything changes; no refresh needed.'],
      ['الرقم الأحمر على اسم الشاشة فوق = حاجات مستنياك فيها.', 'A red number on a screen name at the top = things waiting for you there.'],
    ] },
  ],
}

/** each page's own tour, by app and path */
export const PAGE_TOURS: Record<string, TourStep[]> = {
  'kitchen/': [
    { el: 'k-new', title: ['طلبات جديدة', 'New orders'], body: ['هنا الأطباق اللي لسه محدش بدأها، الأقدم فوق. دوس "ابدأ" على الطبق اللي هتعمله ويتحسب عليك.', 'Dishes nobody has started yet, oldest on top. Press "Start" on the one you will cook and it is yours.'] },
    { el: 'k-mine', title: ['شغال معايا', 'On my station'], body: ['الأطباق اللي بدأتها والوقت اللي فاضل. لما تخلص دوس "جاهز" والويتر بيعرف على طول. لو عندك سؤال للزبون دوس "رسالة للويتر".', 'The dishes you started and the time left. Press "Ready" when done and the waiter is told at once. A question for the guest? Press "Message the waiter".'] },
    { el: 'k-other', title: ['مع شيف تاني', 'Other chefs'], body: ['اللي زمايلك شغالين فيه، عشان تعرف الضغط فين.', 'What your colleagues are cooking, so you can see the load.'] },
  ],
  'floor/': [
    { el: 'f-calls', title: ['النداءات', 'Calls'], body: ['زبون دوس "نادي الويتر" أو طلب الحساب. دوس "أنا رايح" عشان زمايلك يعرفوا إنك واخدها.', 'A guest pressed "Call waiter" or asked for the bill. Press "On my way" so colleagues know you have it.'] },
    { el: 'kitchen-msgs', title: ['رسايل المطبخ', 'From the kitchen'], body: ['الشيف بيسأل عن حاجة في طبق. اسأل الزبون واختار رده، والرد بيوصل المطبخ على طول.', 'A chef has a question about a dish. Ask the guest and pick the answer; it reaches the kitchen at once.'] },
    { el: 'f-ready', title: ['جاهز للتقديم', 'Ready to serve'], body: ['الأطباق اللي خلصت في المطبخ. وديها للترابيزة ودوس "اتقدّم".', 'Dishes finished in the kitchen. Take them to the table and press "Served".'] },
    { el: 'confirm', title: ['أوردرات محتاجة تأكيد', 'To confirm'], body: ['تيك أواي أو ديليفري جديد. كلّم الزبون الأول، وبعدين "اتأكد، ابعته للمطبخ". لو وهمي: "إلغاء وحظر الرقم".', 'New takeaway or delivery. Call the customer first, then press "Confirmed, send to kitchen". Fake? "Cancel and block".'] },
    { el: 'cash-queue', title: ['كاش مستني تحصيل', 'Cash to collect'], body: ['زباين عايزين يدفعوا كاش. خد الفلوس ودوس "حصّلت كاش". الكاش ده بيتحسب عليك لحد ما تسلّمه.', 'Guests paying cash. Take the money and press "Collected cash". It counts against you until you hand it over.'] },
    { el: 'f-tables', title: ['الترابيزات', 'Tables'], body: ['دوس على أي ترابيزة: تضيف أو تشيل ضيف، تطلب للترابيزة كلها أو لضيف معيّن، تعدّل أو تلغي صنف، وتقسم الشيك على أي عدد. الترابيزة الفاضية بتوريك الـ QR الجديد.', 'Tap a table: add or remove a guest, order for the whole table or one guest, edit or cancel a dish, and split the check into any number of parts. A free table shows the new QR.'] },
  ],
  'cashier/': [
    { el: 'confirm', title: ['أوردرات محتاجة تأكيد', 'To confirm'], body: ['تيك أواي أو ديليفري جديد. كلّم الزبون الأول، وبعدين "اتأكد، ابعته للمطبخ". لو وهمي: "إلغاء وحظر الرقم".', 'New takeaway or delivery. Call the customer first, then press "Confirmed, send to kitchen". Fake? "Cancel and block".'] },
    { el: 'c-bill', title: ['طالبين الحساب', 'Asking for the bill'], body: ['ترابيزات طلبت الحساب. افتح الترابيزة واعرف مين دفع ومين فاضل.', 'Tables asking for the bill. Open one to see who has paid and who has not.'] },
    { el: 'cash-queue', title: ['كاش مستني تحصيل', 'Cash to collect'], body: ['خد الفلوس ودوس "حصّلت كاش". الترابيزة بتتقفل لوحدها لما المبلغ كله يتدفع والأكل يتقدّم.', 'Take the money and press "Collected cash". The table closes itself once everything is paid and served.'] },
    { el: 'c-riders', title: ['كاش الطيارين', 'Riders’ cash'], body: ['الطيار بيرجع بفلوس الديليفري. عدّها واستلمها من هنا.', 'Riders come back with delivery cash. Count it and receive it here.'] },
  ],
  'delivery/': [
    { el: 'd-ready', title: ['جاهز للتوصيل', 'Ready to go'], body: ['أوردرات خلصت ومستنية طيار. دوس "استلمته وخارج" عشان يتسجل عليك.', 'Orders packed and waiting for a rider. Press "Picked up, heading out" and it is yours.'] },
    { el: 'd-mine', title: ['معايا في الطريق', 'With me'], body: ['اللي معاك دلوقتي. زرار "الخريطة" بيفتح Google Maps على مكان الزبون، وفيه اتصال وواتساب. لما تسلّم وتاخد الفلوس دوس "اتسلّم".', 'What you are carrying. "Map" opens Google Maps at the customer’s pin, plus call and WhatsApp. Press "Delivered" once handed over and paid.'] },
    { el: 'd-cooking', title: ['لسه في المطبخ', 'Still cooking'], body: ['أوردرات ديليفري لسه بتتطبخ، عشان تعرف اللي جاي.', 'Delivery orders still cooking, so you know what is coming.'] },
  ],
  'owner/': [
    { el: 'od-top', title: ['الفترة', 'Period'], body: ['اختار النهارده أو آخر 7 أو 30 يوم. الأرقام بتتحدّث لوحدها مع كل أوردر أو طبق أو تقييم جديد.', 'Pick today, 7 or 30 days. Numbers refresh by themselves with every new order, dish or rating.'] },
    { el: 'od-dishes', title: ['الأكل وتقييمه', 'Dishes and ratings'], body: ['كل طبق اتطلب كام مرة في الفترة دي (حتى لو الأوردر لسه مفتوح)، وتقييمه، وإيراده.', 'How often each dish was ordered in the period (open orders included), its rating and revenue.'] },
    { el: 'od-ratings', title: ['آخر التقييمات', 'Latest ratings'], body: ['أول ما زبون يقيّم طبق أو حد من الفريق بيظهر هنا.', 'Each new rating of a dish or a team member shows up here.'] },
    { el: 'od-cash', title: ['الكاش مع الفريق', 'Cash with staff'], body: ['مين معاه كاش لسه مسلّمهوش. لما يسلّمك دوس "استلمت منه".', 'Who holds cash not handed over yet. Press "Received" when they give it to you.'] },
  ],
  'owner/reports': [
    { el: 'or-top', title: ['تقرير الفريق', 'Team report'], body: ['كارت لكل واحد: خدم كام ترابيزة وكام فرد، طبخ أو قدّم أو وصّل كام، متوسط وقته، الكاش، والتقييم. اختار الفترة من فوق.', 'A card per person: tables and guests served, dishes cooked, served or delivered, average time, cash and rating. Pick the period above.'] },
  ],
  'owner/menu': [
    { el: 'om-top', title: ['المنيو', 'Menu'], body: ['ضيف أقسام وأكلات بالسعر والصورة ووقت التحضير والإضافات. "خلص" بيخفي الصنف من غير ما يتمسح.', 'Add sections and dishes with price, photo, prep time and extras. "Sold out" hides a dish without deleting it.'] },
  ],
  'owner/team': [
    { el: 'oteam-top', title: ['الفريق', 'Team'], body: ['ضيف كل واحد بالاسم والدور. "دخول من غير PIN" بيخلّيه يدخل بضغطة، و"جدّد الـ PIN" لو حد نسي.', 'Add each person by name and role. "No PIN needed" lets them in with one tap; "Renew PIN" if someone forgets.'] },
  ],
  'owner/tables': [
    { el: 'ot-top', title: ['الترابيزات', 'Tables'], body: ['ضيف ترابيزة واطبع الـ QR بتاعها. الكود بيتغير لوحده بعد كل قفلة.', 'Add a table and print its QR. The code changes by itself after every close.'] },
  ],
  'owner/settings': [
    { el: 'os-top', title: ['الإعدادات', 'Settings'], body: ['الضريبة والخدمة، مين بيحصّل الكاش، مين يتقيّم، والحد الأقصى للأوردرات.', 'VAT and service, who collects cash, who gets rated, and the open-order limit.'] },
    { el: 'os-delivery', title: ['التوصيل بالمسافة', 'Delivery by distance'], body: ['حط مكان المطعم على الخريطة وحدد شرايح الأسعار بالكيلو. من غير المكان الديليفري مقفول.', 'Pin the restaurant on the map and set price tiers by km. Without the pin, delivery stays off.'] },
    { el: 'os-blocked', title: ['الأرقام الممنوعة', 'Blocked numbers'], body: ['الأرقام اللي اتحظرت بسبب أوردرات وهمية. تقدر تفك الحظر من هنا.', 'Numbers blocked for fake orders. Unblock them here.'] },
  ],
  'owner/view': [
    { el: 'v-staff', title: ['تبقى مكان حد', 'Act as someone'], body: ['دوس على أي حد من الفريق وتشوف الأبليكيشن زيه بالظبط.', 'Tap anyone on the team to see the app exactly as they do.'] },
    { el: 'v-customers', title: ['الزباين دلوقتي', 'Customers now'], body: ['ادخل على شاشة أي زبون عنده أوردر مفتوح.', 'Open the screen of any customer with an open order.'] },
    { el: 'v-new', title: ['زبون جديد', 'New customer'], body: ['اختار ترابيزة فاضية وادخل كزبون تجربة عشان تشوف رحلة الزبون من الأول.', 'Pick a free table and join as a test guest to see the customer journey from the start.'] },
  ],
}

/** the first visit of an app adds these before the page's own steps (the owner's sections) */
export const APP_TOURS: Partial<Record<AppKey, TourStep[]>> = {
  owner: [
    { el: 'o-home', title: ['الأرقام', 'Numbers'], body: ['المبيعات والأطباق الأكتر طلباً والترابيزات والأوقات، لليوم أو أي فترة.', 'Sales, top dishes, tables and timings for today or any period.'] },
    { el: 'o-reports', title: ['تقرير الفريق', 'Team report'], body: ['كل واحد خدم كام ترابيزة وكام فرد، وطبخ أو وصّل كام، ومتوسط وقته، والكاش، والتقييم.', 'Who served how many tables and guests, cooked or delivered how much, their average time, cash and rating.'] },
    { el: 'o-menu', title: ['المنيو', 'Menu'], body: ['تضيف وتعدّل الأكلات والأسعار والصور والإضافات، وتخفي الصنف لو خلص.', 'Add and edit dishes, prices, photos and extras; hide a dish when it runs out.'] },
    { el: 'o-team', title: ['الفريق', 'Team'], body: ['تضيف العاملين بالاسم والدور، وكل واحد يختار الـ PIN بتاعه أول ما يدخل. "جدّد الـ PIN" لو حد نسيه.', 'Add staff by name and role; each chooses their PIN at first sign-in. "Renew PIN" if someone forgets it.'] },
    { el: 'o-tables', title: ['الترابيزات', 'Tables'], body: ['تضيف الترابيزات وتطبع الـ QR. الكود بيتغير لوحده بعد كل قفلة.', 'Add tables and print their QR. Codes change by themselves after every close.'] },
    { el: 'o-settings', title: ['الإعدادات', 'Settings'], body: ['الضريبة والخدمة، مين بيحصّل الكاش، مين يتقيّم، مكان المطعم وأسعار التوصيل بالمسافة، والأرقام الممنوعة.', 'VAT and service, who collects cash, who gets rated, the restaurant pin and delivery prices by distance, and blocked numbers.'] },
  ],
}

export const GUIDES: Record<AppKey, GuideSection[]> = {
  kitchen: [
    { title: ['دورة الطبق', 'A dish, start to finish'], points: [
      ['الطبق بيظهر في "طلبات جديدة" أول ما الزبون يطلب. التيك أواي والديليفري بيظهروا بعد ما الويتر أو الكاشير يأكدهم.', 'A dish appears in "New" as soon as it is ordered. Takeaway and delivery appear after the waiter or cashier confirms them.'],
      ['"ابدأ" = الطبق بقى عليك، والعدّاد بيبدأ بالوقت المكتوب في المنيو.', '"Start" = the dish is yours and the timer starts from the menu time.'],
      ['"جاهز" = الويتر أو الطيار بيعرف على طول.', '"Ready" = the waiter or rider is told at once.'],
    ] },
    { title: ['سؤال للزبون', 'A question for the guest'], points: [
      ['المطبخ مش بيكلّم الزبون. دوس "رسالة للويتر" واختار سؤال، والويتر يسأل ويرد.', 'The kitchen does not talk to guests. Press "Message the waiter", pick a question, and the waiter asks and answers.'],
      ['الرد بيظهر تحت الطبق كـ "رد الويتر".', 'The answer shows under the dish as "Waiter’s reply".'],
    ] },
  ],
  floor: [
    { title: ['ترابيزة من أولها لآخرها', 'A table, start to finish'], points: [
      ['الزبون بيمسح الـ QR ويطلب من موبايله. لو معندوش موبايل، افتح الترابيزة واطلب أنت.', 'Guests scan the QR and order from their phones. No phone? Open the table and order for them.'],
      ['النداءات والأطباق الجاهزة بتظهر فوق. دوس "أنا رايح" ثم "اتقدّم".', 'Calls and ready dishes appear at the top. Press "On my way", then "Served".'],
      ['الترابيزة بتتقفل لوحدها لما المبلغ كله يتدفع والأكل كله يتقدّم، والكود بيتغير.', 'The table closes itself once the full amount is paid and everything is served, and its code changes.'],
    ] },
    { title: ['تعديل الأوردر', 'Changing an order'], points: [
      ['الكمية تتغير بس قبل ما الشيف يبدأ.', 'Quantity can change only before the chef starts.'],
      ['الملاحظة تتغير لحد ما الطبق يخلص.', 'The note can change until the dish is ready.'],
      ['"إلغاء الصنف" بيشيله من الحساب.', '"Cancel dish" removes it from the bill.'],
    ] },
    { title: ['الضيوف والطلب للترابيزة', 'Guests and table orders'], points: [
      ['"+ ضيف" بيضيف حد للترابيزة، و"×" جنب الاسم بتشيله لو ملوش طلبات ولا دفع.', '"+ Guest" adds someone; "×" next to a name removes them if they have no orders or payments.'],
      ['في "اطلب للترابيزة" اختار "للترابيزة كلها" والطبق يتقسم على كل الضيوف، أو اختار ضيف معيّن.', 'In "Order for this table" pick "Whole table" to share a dish by everyone, or pick one guest.'],
    ] },
    { title: ['تقسيم الشيك', 'Splitting the check'], points: [
      ['"مجمّع" = حساب واحد، "كل واحد" = كل ضيف حسب طلباته.', '"One bill" = a single bill; "Each" = every guest pays for what they ordered.'],
      ['"على عدد" بيقسم الشيك على أي عدد أجزاء متساوية (من 2 لـ 30)، حتى لو مش زي عدد الضيوف. حصّل كل جزء لوحده.', '"Into parts" splits the check into any number of equal parts (2 to 30), whatever the guest count. Collect each part on its own.'],
      ['لو اتضاف أكل بعد ما جزء اتدفع، الباقي بيتقسم على الأجزاء اللي لسه.', 'If food is added after a part is paid, what is left is spread over the unpaid parts.'],
    ] },
    { title: ['الكاش', 'Cash'], points: [
      ['لو صاحب المطعم خلّى الويتر يحصّل: كل كاش تحصّله بيتحسب عليك لحد ما تسلّمه.', 'If the owner has waiters collect: cash you collect counts against you until you hand it over.'],
      ['ممكن كل فرد يدفع لوحده أو كلهم مرة واحدة.', 'Guests can pay one by one or all together.'],
    ] },
    { title: ['تأكيد التيك أواي والديليفري', 'Confirming takeaway and delivery'], points: [
      ['كلّم الزبون من زرار الاتصال أو الواتساب قبل ما تأكد.', 'Call or WhatsApp the customer before you confirm.'],
      ['لو الرقم مش بيرد أو الأوردر وهمي: "وهمي: إلغاء وحظر الرقم".', 'No answer or a fake order: "Fake: cancel and block".'],
    ] },
  ],
  cashier: [
    { title: ['التحصيل', 'Collecting'], points: [
      ['الزبون بيدوس "كاش للكاشير" ويظهر عندك. خد الفلوس ودوس "حصّلت كاش".', 'The guest presses "Cash to cashier" and it shows here. Take the money and press "Collected cash".'],
      ['الترابيزة بتفضل مفتوحة لحد ما المبلغ كله يتدفع.', 'The table stays open until the full amount is paid.'],
    ] },
    { title: ['الطيارين', 'Riders'], points: [
      ['الطيار بيحصّل فلوس الديليفري، وبيسلّمها لك هنا في "كاش الطيارين".', 'Riders collect delivery cash and hand it to you under "Riders’ cash".'],
    ] },
    { title: ['تأكيد التيك أواي والديليفري', 'Confirming takeaway and delivery'], points: [
      ['كلّم الزبون قبل ما تأكد. الوهمي: "إلغاء وحظر الرقم".', 'Call the customer before confirming. Fake: "Cancel and block".'],
    ] },
  ],
  delivery: [
    { title: ['مشوار التوصيل', 'A delivery run'], points: [
      ['"استلمته وخارج" على أوردر جاهز، وبعدين "الخريطة" تفتح Google Maps على مكان الزبون.', '"Picked up, heading out" on a ready order, then "Map" opens Google Maps at the customer’s pin.'],
      ['اتصل أو ابعت واتساب لو محتاج.', 'Call or WhatsApp if you need to.'],
      ['خد الفلوس ودوس "اتسلّم". الكاش بيتحسب عليك لحد ما تسلّمه للكاشير أو صاحب المطعم.', 'Take the money and press "Delivered". The cash counts against you until you hand it to the cashier or owner.'],
    ] },
  ],
  owner: [
    { title: ['أول يوم', 'Day one'], points: [
      ['ضيف الفريق من "الفريق". كل واحد يختار الـ PIN بتاعه أول ما يدخل، فضيفه وهو قدامك.', 'Add the team under "Team". Each person picks their PIN at first sign-in, so add them while they are with you.'],
      ['ضيف الترابيزات واطبع الـ QR من "الترابيزات".', 'Add tables and print their QR under "Tables".'],
      ['حط مكان المطعم وأسعار التوصيل من "الإعدادات"، وإلا الديليفري هيفضل مقفول.', 'Set the restaurant pin and delivery prices in "Settings", or delivery stays off.'],
    ] },
    { title: ['الكاش والديون', 'Cash and debts'], points: [
      ['أي كاش حد حصّله بيتحسب عليه لحد ما يسلّمه. تقدر تشوف مين معاه كام من "الأرقام".', 'Cash someone collected counts against them until handed over. See who holds what under "Numbers".'],
      ['تختار من الإعدادات الكاش يبقى مع الويتر أو الكاشير.', 'In Settings choose whether waiters or the cashier collect.'],
    ] },
    { title: ['الأوردرات الوهمية', 'Fake orders'], points: [
      ['التيك أواي والديليفري لازم يتأكدوا بالتليفون قبل المطبخ.', 'Takeaway and delivery must be confirmed by phone before the kitchen.'],
      ['فيه حد أقصى للأوردرات المفتوحة لكل زبون، والأرقام الممنوعة تفك حظرها من الإعدادات.', 'There is a cap on open orders per customer; unblock numbers in Settings.'],
    ] },
  ],
}

export const COMMON = common

/** '' for the app intro, or the page path ('/', '/reports' ...) */
export const tourKey = (app: AppKey, page: string, staffId: string) => `sofra-tour:${app}${page}:${staffId}`
export const pageKey = (app: AppKey, path: string) => `${app}${path === '' ? '/' : path}`
