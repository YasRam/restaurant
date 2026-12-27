import { supabase, ensureUser } from './supabase'
import type { CartLine, Kind, Role } from './types'

// error codes raised by the database functions, in both languages
const ERRORS: Record<string, [string, string]> = {
  not_allowed: ['مش مسموح لك تعمل ده', 'You are not allowed to do this'],
  table_full: ['الترابيزة وصلت للحد الأقصى من الأجهزة', 'This table is full'],
  table_not_found: ['الكود ده مش لترابيزة عندنا', 'Unknown table code'],
  session_closed: ['الأوردر ده اتقفل', 'This order is closed'],
  item_sold_out: ['الصنف ده خلص النهارده', 'This dish is sold out today'],
  item_not_found: ['الصنف مش موجود', 'Dish not found'],
  cannot_remove_core_ingredient: ['مينفعش تشيل مكون أساسي', 'Core ingredients cannot be removed'],
  bad_modifier: ['إضافة مش موجودة', 'Unknown add-on'],
  empty_order: ['السلة فاضية', 'Your cart is empty'],
  already_paid: ['اتدفع بالفعل', 'Already paid'],
  nothing_to_pay: ['مفيش حاجة مطلوب دفعها', 'Nothing to pay'],
  payment_started: ['الدفع بدأ، مينفعش تغيّر طريقة التقسيم', 'Payment started; the split can no longer change'],
  unpaid_balance: ['لسه في فلوس مش مدفوعة', 'There is an unpaid balance'],
  already_taken: ['طباخ تاني بدأ فيه', 'Another chef took it'],
  not_cooking: ['الصنف مش في التحضير', 'This dish is not cooking'],
  not_ready: ['الأوردر لسه مخلصش', 'The order is not ready yet'],
  already_out: ['طيار تاني خد الأوردر', 'Another rider took it'],
  not_your_delivery: ['الأوردر ده مع طيار تاني', 'This delivery belongs to another rider'],
  locked: ['الدخول متقفل 5 دقايق بسبب محاولات غلط', 'Locked for 5 minutes after wrong PINs'],
  bad_pin: ['الـ PIN لازم يكون من 4 لـ 8 أرقام', 'PIN must be 4 to 8 digits'],
  pin_required: ['اكتب PIN للعامل الجديد', 'Set a PIN for the new staff member'],
  bad_owner_pin: ['PIN صاحب المطعم لازم يكون من 6 لـ 8 أرقام', 'The owner PIN must be 6 to 8 digits'],
  pin_not_set: ['لسه مفيش PIN، اختار واحد الأول', 'No PIN yet; choose one first'],
  pin_already_set: ['الـ PIN اتعمل قبل كده، ادخل بيه', 'A PIN is already set; sign in with it'],
  last_guest: ['لازم يفضل ضيف واحد على الأقل', 'At least one guest must stay'],
  guest_has_orders: ['الضيف ده عليه طلبات أو دفع، مينفعش يتشال', 'This guest has orders or payments and cannot be removed'],
  bad_parts: ['عدد الأجزاء مش مناسب', 'That number of parts does not work'],
  not_split: ['الحساب مش متقسّم', 'The bill is not split'],
  no_pin_needed: ['الشخص ده بيدخل من غير PIN', 'This person signs in without a PIN'],
  owner_needs_pin: ['صاحب المطعم لازم يدخل بـ PIN', 'The owner must use a PIN'],
  bad_name: ['اكتب الاسم', 'Enter a name'],
  bad_phone: ['اكتب رقم موبايل صحيح', 'Enter a valid mobile number'],
  bad_address: ['اكتب العنوان بالتفصيل', 'Enter the full address'],
  bad_zone: ['اختار المسافة', 'Choose a distance'],
  bad_location: ['حدد مكانك على الخريطة', 'Set your location on the map'],
  too_far: ['المكان ده بعيد عن منطقة التوصيل', 'This spot is outside our delivery area'],
  no_restaurant_location: ['المطعم لسه محددش مكانه، الديليفري مش متاح دلوقتي', 'Delivery is not available yet'],
  bad_km: ['اكتب المسافة بالكيلو', 'Enter the distance in km'],
  dine_only: ['ده في الصالة بس', 'Dine-in only'],
  stages_required: ['ضيف مرحلة تحضير واحدة على الأقل', 'Add at least one preparation stage'],
  name_required: ['اكتب الاسم بالعربي', 'Enter the Arabic name'],
  cannot_disable_self: ['مينفعش توقف حسابك', 'You cannot disable yourself'],
  cannot_demote_self: ['مينفعش تغيّر دورك', 'You cannot change your own role'],
  sign_in_required: ['مستني الاتصال…', 'Connecting…'],
  online_disabled: ['الدفع الأونلاين مقفول دلوقتي، ادفع كاش', 'Online payment is off right now; please pay cash'],
  too_many_orders: ['عندك أوردرات مفتوحة كفاية، استنى لما يخلصوا', 'You already have enough open orders'],
  phone_blocked: ['الرقم ده مش مسموح له يطلب، كلّم المطعم', 'This number cannot order; please call the restaurant'],
  not_confirmed: ['الأوردر لسه متأكدش من المطعم', 'This order is not confirmed yet'],
  already_cooking: ['الصنف ده بدأ يتحضّر، مينفعش يتعدّل', 'This dish is already cooking'],
  bad_qty: ['الكمية لازم من 1 لـ 50', 'Quantity must be 1 to 50'],
}

export class ApiError extends Error {
  constructor(public code: string, public ar: string, public en: string) { super(code) }
}

export function errorText(e: unknown, lang: 'ar' | 'en'): string {
  if (e instanceof ApiError) return lang === 'en' ? e.en : e.ar
  return lang === 'en' ? 'Something went wrong, try again' : 'حصلت مشكلة، جرّب تاني'
}

export async function rpc<T = unknown>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  await ensureUser()
  const { data, error } = await supabase.rpc(fn, args)
  if (error) {
    const code = Object.keys(ERRORS).find((k) => error.message.includes(k)) ?? 'unknown'
    const [ar, en] = ERRORS[code] ?? ['حصلت مشكلة، جرّب تاني', 'Something went wrong, try again']
    throw new ApiError(code, ar, en)
  }
  return data as T
}

const cartToItems = (lines: CartLine[]) =>
  lines.map((l) => ({
    item_id: l.item_id, qty: l.qty, modifier_ids: l.modifier_ids, removed_ids: l.removed_ids,
    note: l.note, share_with: l.share_with, course: l.course,
  }))

export const api = {
  // customers
  tableInfo: (code: string) => rpc<TableInfo>('table_info', { p_code: code }),
  joinTable: (code: string, name: string) => rpc<{ session_id: string; guest_id: string }>('join_table', { p_code: code, p_name: name }),
  startOrder: (kind: Exclude<Kind, 'dine'>, name: string, phone: string, address: string | null, pin: { lat: number; lng: number } | null, pickupOffset: number) =>
    rpc<{ session_id: string; guest_id: string; order_no: number }>('start_order', {
      p_kind: kind, p_name: name, p_phone: phone, p_address: address, p_lat: pin?.lat ?? null, p_lng: pin?.lng ?? null, p_pickup_offset: pickupOffset,
    }),
  quote: (lat: number, lng: number) => rpc<Quote>('delivery_quote', { p_lat: lat, p_lng: lng }),
  placeOrder: (guestId: string, lines: CartLine[], courseMode: 'together' | 'courses') =>
    rpc<number>('place_order', { p_guest_id: guestId, p_items: cartToItems(lines), p_course_mode: courseMode }),
  callWaiter: (guestId: string, reason: string) => rpc('call_waiter', { p_guest_id: guestId, p_reason: reason }),
  billOptions: (sessionId: string, split: string, tax: string) =>
    rpc('set_bill_options', { p_session_id: sessionId, p_split_mode: split, p_tax_split: tax }),
  payOnline: (guestId: string, whole: boolean) => rpc<number>('pay_online_demo', { p_guest_id: guestId, p_whole: whole }),
  requestCash: (guestId: string, whole: boolean) => rpc<number>('request_cash', { p_guest_id: guestId, p_whole: whole }),
  rate: (guestId: string, food: Record<string, number>, staff: Record<string, number>) =>
    rpc('rate', { p_guest_id: guestId, p_food: food, p_staff: staff }),

  // staff
  login: (staffId: string, pin: string) =>
    rpc<{ ok: boolean; role?: string; attempts_left?: number }>('staff_login', { p_staff_id: staffId, p_pin: pin }),
  setFirstPin: (staffId: string, pin: string) => rpc<{ ok: boolean; role?: string }>('set_first_pin', { p_staff_id: staffId, p_pin: pin }),
  resetPin: (staffId: string) => rpc('reset_pin', { p_staff_id: staffId }),
  setPinRequired: (staffId: string, required: boolean) => rpc('set_pin_required', { p_staff_id: staffId, p_required: required }),
  ratingSheet: (guestId: string) => rpc<RatingSheet>('rating_sheet', { p_guest_id: guestId }),
  logout: () => rpc('staff_logout'),
  actAs: (staffId: string | null) => rpc('act_as', { p_staff_id: staffId }),
  accept: (id: string) => rpc('accept_item', { p_id: id }),
  nextStage: (id: string) => rpc('next_stage', { p_id: id }),
  finish: (id: string) => rpc('finish_item', { p_id: id }),
  setAuto: (on: boolean) => rpc('set_auto_stages', { p_on: on }),
  sendMessage: (itemId: string, body: string, options: { ar: string; en: string }[]) =>
    rpc('send_message', { p_item_id: itemId, p_body: body, p_options: options }),
  ackCall: (id: string) => rpc('ack_call', { p_id: id }),
  doneCall: (id: string) => rpc('done_call', { p_id: id }),
  serve: (id: string) => rpc('serve_item', { p_id: id }),
  openWalkin: (tableId: number) => rpc<string>('open_walkin', { p_table_id: tableId }),
  waiterOrder: (sessionId: string, guestId: string | null, newGuest: string | null, lines: CartLine[]) =>
    rpc<number>('waiter_order', { p_session_id: sessionId, p_guest_id: guestId, p_new_guest: newGuest, p_items: cartToItems(lines) }),
  collectCash: (sessionId: string, guestId: string | null) => rpc<number>('collect_cash', { p_session_id: sessionId, p_guest_id: guestId }),
  addGuest: (sessionId: string, name: string) => rpc<string>('staff_add_guest', { p_session_id: sessionId, p_name: name }),
  removeGuest: (guestId: string) => rpc('staff_remove_guest', { p_guest_id: guestId }),
  setSplitParts: (sessionId: string, parts: number | null) => rpc('set_split_parts', { p_session_id: sessionId, p_parts: parts }),
  collectPart: (sessionId: string, part: number) => rpc<number>('collect_part', { p_session_id: sessionId, p_part: part }),
  closeSession: (sessionId: string) => rpc('close_session', { p_session_id: sessionId }),
  handover: (sessionId: string) => rpc<number>('handover', { p_session_id: sessionId }),
  riderPickup: (sessionId: string) => rpc('rider_pickup', { p_session_id: sessionId }),

  // owner
  stats: (from: Date, to: Date) => rpc<OwnerStats>('owner_stats', { p_from: from.toISOString(), p_to: to.toISOString() }),
  exportRows: (from: Date, to: Date) => rpc<ExportRow[]>('owner_export', { p_from: from.toISOString(), p_to: to.toISOString() }),
  updateSettings: (p: Record<string, unknown>) => rpc('update_settings', { p }),
  upsertZone: (p: Record<string, unknown>) => rpc<number>('upsert_zone', { p }),
  upsertTable: (p: Record<string, unknown>) => rpc<number>('upsert_table', { p }),
  regenerateCode: (tableId: number) => rpc<string>('regenerate_table_code', { p_table_id: tableId }),
  upsertCategory: (p: Record<string, unknown>) => rpc<number>('upsert_category', { p }),
  upsertItem: (p: Record<string, unknown>) => rpc<string>('upsert_menu_item', { p }),
  itemFlags: (id: string, active: boolean | null, available: boolean | null) =>
    rpc('set_item_flags', { p_item_id: id, p_active: active, p_available: available }),
  upsertStaff: (p: Record<string, unknown>) => rpc<string>('upsert_staff', { p }),
  staffActive: (id: string, active: boolean) => rpc('set_staff_active', { p_staff_id: id, p_active: active }),
  settle: (staffId: string) => rpc<number>('settle_cash', { p_staff_id: staffId }),
  confirmOrder: (sessionId: string) => rpc('confirm_order', { p_session_id: sessionId }),
  rejectOrder: (sessionId: string, block: boolean, reason?: string) => rpc('reject_order', { p_session_id: sessionId, p_block: block, p_reason: reason ?? null }),
  unblockPhone: (phone: string) => rpc('unblock_phone', { p_phone: phone }),
  answerKitchen: (messageId: string, answer: number) => rpc('answer_kitchen', { p_message_id: messageId, p_answer: answer }),
  editItem: (id: string, qty: number | null, note: string | null) => rpc('staff_edit_item', { p_id: id, p_qty: qty, p_note: note }),
  cancelItem: (id: string) => rpc('staff_cancel_item', { p_id: id }),
  staffReport: (from: Date, to: Date) => rpc<Record<string, StaffStats>>('staff_report', { p_from: from.toISOString(), p_to: to.toISOString() }),
  highlights: () => rpc<Highlights>('menu_highlights'),
}

export interface TableInfo {
  table_id: number; label: number; seats: number; area_ar: string; area_en: string; max_devices: number
  session_id: string | null; guests: { name: string; mine: boolean }[]; devices: number
}

export interface OwnerStats {
  kpis: { orders: number; dine_guests: number; revenue: number; items: number; avg_stay: number; food_rating: number | null; staff_rating: number | null
    food_ratings: number; staff_ratings: number; open_orders: number; in_kitchen: number; calls: number }
  recent_ratings?: { at: string; kind: 'food' | 'staff'; target: string; stars: number }[]
  channels: Partial<Record<Kind, { orders: number; revenue: number; avg_minutes: number }>>
  tables: { table_id: number; label: number; area_ar: string; area_en: string; visits: number; avg_guests: number; avg_stay: number; revenue: number }[]
  hours: Record<string, { orders: number; people: number }>
  items: { item_id: string; qty: number; revenue: number; rating: number | null; ratings: number }[]
  staff: Record<string, { rating: number; ratings: number }>
  settlements: { id: string; staff_id: string; amount: number; created_at: string }[]
}

export interface RatingSheet {
  session: { id: string; kind: Kind; order_no: number; status: string; table_label: number | null; opened_at: string; closed_at: string | null }
  items: string[]; served_by: string[]; rate_roles: Role[]; food: Record<string, number>; staff: Record<string, number>
}

export interface Quote { distance_km: number; zone_id: number; fee: number; drive_min: number; name_ar: string; name_en: string }

export interface StaffStats {
  tables: number; guests: number; calls: number; avg_call_min: number | null; served: number; orders_taken: number
  cooked: number; avg_cook_min: number | null; planned_cook_min: number | null; deliveries: number; avg_delivery_min: number | null
  closed: number; cash: number; rating: number | null; ratings: number
}

export interface Highlights { popular: string[]; top_rated: string[]; ratings: Record<string, { avg: number; n: number }> }

export interface ExportRow {
  closed_at: string; kind: Kind; order_no: number; table_label: number | null; guests: number; minutes: number; items: number; total: number
}
