-- Sofra: core schema
-- Tables for menu, floor, staff, orders, payments and ratings.

create extension if not exists pgcrypto with schema extensions;

create schema if not exists app;

-- ---------- settings ----------
create table public.settings (
  id               int primary key default 1 check (id = 1),
  restaurant_name  text not null default 'سُفرة',
  vat_pct          numeric(5,2) not null default 14 check (vat_pct between 0 and 100),
  service_pct      numeric(5,2) not null default 12 check (service_pct between 0 and 100),
  max_devices      int not null default 5 check (max_devices between 1 and 20),
  currency         text not null default 'EGP',
  timezone         text not null default 'Africa/Cairo',
  updated_at       timestamptz not null default now()
);

create table public.zones (
  id         serial primary key,
  name_ar    text not null,
  name_en    text not null,
  fee        numeric(10,2) not null default 0 check (fee >= 0),
  drive_min  int not null default 15 check (drive_min >= 0),
  sort       int not null default 0,
  active     boolean not null default true
);

-- ---------- floor ----------
create table public.dining_tables (
  id       serial primary key,
  label    int not null unique,
  seats    int not null default 4 check (seats between 1 and 30),
  area_ar  text not null default 'داخلي',
  area_en  text not null default 'Inside',
  -- secret part of the QR link; regenerate it to invalidate old printed codes
  code     text not null unique default encode(extensions.gen_random_bytes(6), 'hex'),
  active   boolean not null default true
);

-- ---------- staff ----------
create table public.staff (
  id              uuid primary key default gen_random_uuid(),
  name_ar         text not null,
  name_en         text not null,
  role            text not null check (role in ('owner','supervisor','chef','waiter','driver')),
  phone           text,
  photo_path      text,
  pin_hash        text not null,
  active          boolean not null default true,
  failed_attempts int not null default 0,
  locked_until    timestamptz,
  created_at      timestamptz not null default now()
);

-- one row per signed-in device (anonymous Supabase user) that has entered a staff PIN
create table public.device_logins (
  user_id          uuid primary key,
  staff_id         uuid not null references public.staff(id) on delete cascade,
  acting_staff_id  uuid references public.staff(id) on delete set null,
  created_at       timestamptz not null default now(),
  expires_at       timestamptz not null default now() + interval '14 hours'
);

create table public.chef_prefs (
  staff_id     uuid primary key references public.staff(id) on delete cascade,
  auto_stages  boolean not null default true
);

-- ---------- menu ----------
create table public.categories (
  id       serial primary key,
  name_ar  text not null,
  name_en  text not null,
  course   int not null default 3 check (course between 1 and 4),
  sort     int not null default 0,
  active   boolean not null default true
);

create table public.menu_items (
  id           uuid primary key default gen_random_uuid(),
  category_id  int not null references public.categories(id),
  name_ar      text not null,
  name_en      text not null,
  desc_ar      text,
  desc_en      text,
  price        numeric(10,2) not null check (price >= 0),
  vat_pct      numeric(5,2) check (vat_pct between 0 and 100), -- null = restaurant default
  photo_path   text,
  spin_paths   text[] not null default '{}',
  active       boolean not null default true,   -- false = removed from the menu
  available    boolean not null default true,   -- false = sold out today
  sort         int not null default 0,
  created_at   timestamptz not null default now()
);

create table public.item_stages (
  id       serial primary key,
  item_id  uuid not null references public.menu_items(id) on delete cascade,
  name_ar  text not null,
  name_en  text not null,
  minutes  int not null check (minutes between 0 and 600),
  sort     int not null default 0
);

create table public.item_ingredients (
  id       serial primary key,
  item_id  uuid not null references public.menu_items(id) on delete cascade,
  name_ar  text not null,
  name_en  text not null,
  is_core  boolean not null default false,
  sort     int not null default 0
);

create table public.item_modifiers (
  id       serial primary key,
  item_id  uuid not null references public.menu_items(id) on delete cascade,
  name_ar  text not null,
  name_en  text not null,
  price    numeric(10,2) not null default 0 check (price >= 0),
  sort     int not null default 0,
  active   boolean not null default true
);

-- ---------- orders ----------
create sequence public.order_no_seq start 101;

create table public.sessions (
  id               uuid primary key default gen_random_uuid(),
  kind             text not null check (kind in ('dine','takeaway','delivery')),
  order_no         int not null default nextval('public.order_no_seq'),
  table_id         int references public.dining_tables(id),
  status           text not null default 'open' check (status in ('open','closed','cancelled')),
  split_mode       text not null default 'each' check (split_mode in ('together','each')),
  tax_split        text not null default 'by_order' check (tax_split in ('by_order','equal')),
  bill_requested   boolean not null default false,
  customer_name    text,
  customer_phone   text,
  address          text,
  zone_id          int references public.zones(id),
  pickup_offset    int not null default 0,
  rider_id         uuid references public.staff(id),
  out_at           timestamptz,
  opened_at        timestamptz not null default now(),
  closed_at        timestamptz,
  closed_by        uuid references public.staff(id),
  subtotal         numeric(12,2),   -- frozen when the session closes
  total            numeric(12,2),
  check (kind <> 'dine' or table_id is not null),
  check (kind <> 'delivery' or (address is not null and zone_id is not null))
);
create unique index sessions_one_open_per_table on public.sessions(table_id) where status = 'open' and kind = 'dine';
create index sessions_status_idx on public.sessions(status, kind);
create index sessions_closed_idx on public.sessions(closed_at) where status = 'closed';

create table public.guests (
  id          uuid primary key default gen_random_uuid(),
  session_id  uuid not null references public.sessions(id) on delete cascade,
  name        text not null check (length(name) between 1 and 40),
  user_id     uuid,                      -- device that joined; null when added by a waiter
  added_by    uuid references public.staff(id),
  created_at  timestamptz not null default now()
);
create index guests_session_idx on public.guests(session_id);
create index guests_user_idx on public.guests(user_id);

create table public.order_items (
  id                  uuid primary key default gen_random_uuid(),
  session_id          uuid not null references public.sessions(id) on delete cascade,
  guest_id            uuid not null references public.guests(id) on delete cascade,
  item_id             uuid not null references public.menu_items(id),
  qty                 int not null check (qty between 1 and 50),
  unit_price          numeric(10,2) not null,     -- item price + chosen add-ons, frozen at order time
  vat_pct             numeric(5,2) not null,      -- frozen at order time
  modifier_ids        int[] not null default '{}',
  removed_ids         int[] not null default '{}',
  note                text check (length(note) <= 120),
  course              int not null default 3,
  course_mode         text not null default 'together' check (course_mode in ('together','courses')),
  status              text not null default 'queued' check (status in ('queued','cooking','ready','served','cancelled')),
  chef_id             uuid references public.staff(id),
  auto_stages         boolean not null default true,
  stage_index         int not null default 0,
  stage_started_at    timestamptz,
  accepted_at         timestamptz,
  ready_at            timestamptz,
  ordered_by_staff    uuid references public.staff(id),
  created_at          timestamptz not null default now()
);
create index order_items_session_idx on public.order_items(session_id);
create index order_items_status_idx on public.order_items(status);

create table public.order_item_shares (
  order_item_id  uuid not null references public.order_items(id) on delete cascade,
  guest_id       uuid not null references public.guests(id) on delete cascade,
  primary key (order_item_id, guest_id)
);

create table public.kitchen_messages (
  id             uuid primary key default gen_random_uuid(),
  order_item_id  uuid not null references public.order_items(id) on delete cascade,
  session_id     uuid not null references public.sessions(id) on delete cascade,
  chef_id        uuid references public.staff(id),
  body           text not null check (length(body) between 1 and 200),
  options        jsonb not null default '[]',   -- [{"ar":"تمام","en":"OK"}]
  answer         int,
  answered_at    timestamptz,
  created_at     timestamptz not null default now()
);

create table public.waiter_calls (
  id          uuid primary key default gen_random_uuid(),
  session_id  uuid not null references public.sessions(id) on delete cascade,
  guest_id    uuid references public.guests(id) on delete set null,
  reason      text not null check (reason in ('help','order','water','bill')),
  status      text not null default 'open' check (status in ('open','ack','done')),
  waiter_id   uuid references public.staff(id),
  created_at  timestamptz not null default now(),
  acked_at    timestamptz,
  done_at     timestamptz
);

-- ---------- money ----------
create table public.settlements (
  id           uuid primary key default gen_random_uuid(),
  staff_id     uuid not null references public.staff(id),
  amount       numeric(12,2) not null,
  received_by  uuid references public.staff(id),
  created_at   timestamptz not null default now()
);

create table public.payments (
  id             uuid primary key default gen_random_uuid(),
  session_id     uuid not null references public.sessions(id) on delete cascade,
  guest_id       uuid references public.guests(id) on delete set null,  -- null = the whole bill
  amount         numeric(12,2) not null check (amount >= 0),
  method         text not null check (method in ('online','cash')),
  status         text not null default 'pending' check (status in ('pending','paid')),
  provider       text,             -- 'demo' today; 'paymob' later
  provider_ref   text,
  collected_by   uuid references public.staff(id),   -- cash: who holds the money (the debt)
  settlement_id  uuid references public.settlements(id),
  created_at     timestamptz not null default now(),
  paid_at        timestamptz
);
create index payments_session_idx on public.payments(session_id);
create index payments_debt_idx on public.payments(collected_by) where method = 'cash' and status = 'paid' and settlement_id is null;

-- ---------- ratings ----------
create table public.food_ratings (
  id          bigserial primary key,
  session_id  uuid not null references public.sessions(id) on delete cascade,
  guest_id    uuid references public.guests(id) on delete set null,
  item_id     uuid not null references public.menu_items(id),
  stars       int not null check (stars between 1 and 5),
  created_at  timestamptz not null default now(),
  unique (guest_id, item_id)
);

create table public.staff_ratings (
  id          bigserial primary key,
  session_id  uuid not null references public.sessions(id) on delete cascade,
  guest_id    uuid references public.guests(id) on delete set null,
  staff_id    uuid not null references public.staff(id),
  stars       int not null check (stars between 1 and 5),
  created_at  timestamptz not null default now(),
  unique (guest_id, staff_id)
);

-- staff as everyone may see them (no PIN hash, no lock state)
create view public.staff_public with (security_invoker = false) as
  select id, name_ar, name_en, role, photo_path, active from public.staff;
