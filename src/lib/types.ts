// Shapes returned by the database. Names follow the SQL columns.

export type Role = 'owner' | 'supervisor' | 'chef' | 'waiter' | 'cashier' | 'driver'
export type Kind = 'dine' | 'takeaway' | 'delivery'
export type ItemStatus = 'queued' | 'cooking' | 'ready' | 'served' | 'cancelled'

export interface Named { name_ar: string; name_en: string }

export interface Settings {
  id: 1; restaurant_name: string; vat_pct: number; service_pct: number; max_devices: number; currency: string; timezone: string; cash_handler: 'waiter' | 'cashier'
  online_payments: boolean; rate_roles: Role[]; max_open_orders: number
  restaurant_lat: number | null; restaurant_lng: number | null; road_factor: number
}
export interface Zone extends Named { id: number; fee: number; drive_min: number; sort: number; active: boolean; max_km: number | null }
export interface Category extends Named { id: number; course: number; sort: number; active: boolean }
export interface Stage extends Named { id: number; item_id: string; minutes: number; sort: number }
export interface Ingredient extends Named { id: number; item_id: string; is_core: boolean; sort: number }
export interface Modifier extends Named { id: number; item_id: string; price: number; sort: number; active: boolean }
export interface MenuItem extends Named {
  id: string; category_id: number; desc_ar: string | null; desc_en: string | null; price: number; vat_pct: number | null
  photo_path: string | null; spin_paths: string[]; active: boolean; available: boolean; sort: number
  stages: Stage[]; ingredients: Ingredient[]; modifiers: Modifier[]; prep: number
}
export interface Menu {
  settings: Settings; zones: Zone[]; categories: Category[]; items: MenuItem[]; byId: Record<string, MenuItem>
}

export interface StaffPublic extends Named { id: string; role: Role; photo_path: string | null; active: boolean; needs_pin?: boolean; pin_required?: boolean }

export interface Bill {
  subtotal: number; vat: number; service: number; fee: number; total: number
  guests: Record<string, { sub: number; share: number }>
}
export interface Session {
  id: string; kind: Kind; order_no: number; table_id: number | null; table_label: number | null
  status: 'open' | 'closed' | 'cancelled'; split_mode: 'together' | 'each'; tax_split: 'by_order' | 'equal'
  split_parts: number | null; parts_paid: number[]
  bill_requested: boolean; customer_name: string | null; customer_phone: string | null; address: string | null
  zone_id: number | null; zone_fee: number | null; drive_min: number | null; pickup_offset: number
  lat: number | null; lng: number | null; distance_km: number | null
  rider_id: string | null; out_at: string | null; opened_at: string; closed_at: string | null; total: number | null
  confirmed_at: string | null; bill: Bill; fully_paid: boolean; paid_total: number
}
export interface Guest { id: string; session_id: string; name: string; mine: boolean; by_staff: boolean }
export interface OrderItem {
  id: string; session_id: string; guest_id: string; item_id: string; qty: number; unit_price: number; vat_pct: number
  modifier_ids: number[]; removed_ids: number[]; note: string | null; course: number; course_mode: 'together' | 'courses'
  status: ItemStatus; chef_id: string | null; auto_stages: boolean; stage_index: number; stage_started_at: string | null
  accepted_at: string | null; ready_at: string | null; ordered_by_staff: string | null; served_by: string | null; created_at: string
}
export interface Share { order_item_id: string; guest_id: string }
export interface KitchenMessage {
  id: string; order_item_id: string; session_id: string; chef_id: string | null; body: string
  options: { ar: string; en: string }[]; answer: number | null; created_at: string
}
export interface WaiterCall {
  id: string; session_id: string; guest_id: string | null; reason: 'help' | 'order' | 'water' | 'bill'
  status: 'open' | 'ack' | 'done'; waiter_id: string | null; created_at: string
}
export interface Payment {
  id: string; session_id: string; guest_id: string | null; amount: number; method: 'online' | 'cash'
  status: 'pending' | 'paid'; collected_by: string | null; created_at: string; paid_at: string | null
}
export interface Me { user_id: string | null; real_staff_id: string | null; staff_id: string | null; role: Role | null; real_role: Role | null }

export interface Snapshot {
  now: string; cash_handler: 'waiter' | 'cashier'; online_payments: boolean; rate_roles: Role[]; me: Me; sessions: Session[]; guests: Guest[]; items: OrderItem[]; shares: Share[]
  messages: KitchenMessage[]; calls: WaiterCall[]; payments: Payment[]; queue: Record<string, number>
  cooking: number; chefs_on: number; chef_auto: boolean; debts: Record<string, number>
}

export interface CartLine {
  key: string; item_id: string; qty: number; modifier_ids: number[]; removed_ids: number[]
  note: string; share_with: string[]; course: number
}
