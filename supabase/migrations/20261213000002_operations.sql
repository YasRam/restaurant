-- Sofra: payment rules by amount, tables that close and renew their QR, order confirmation for
-- takeaway/delivery, waiter-only contact with guests, staff reports, menu highlights, owner-chosen ratings.

-- ---------- settings ----------
alter table public.settings add column if not exists online_payments boolean not null default false;
alter table public.settings add column if not exists rate_roles text[] not null default '{waiter,chef,driver}';
alter table public.settings add column if not exists max_open_orders int not null default 2 check (max_open_orders between 1 and 20);

-- ---------- columns ----------
alter table public.order_items add column if not exists served_by uuid references public.staff(id);
-- takeaway and delivery reach the kitchen only after the restaurant confirms them
alter table public.sessions add column if not exists confirmed_at timestamptz default now();
alter table public.sessions add column if not exists confirmed_by uuid references public.staff(id);

create table if not exists public.blocked_phones (
  phone       text primary key,          -- last 10 digits, e.g. 1005550142
  reason      text,
  created_by  uuid references public.staff(id),
  created_at  timestamptz not null default now()
);
alter table public.blocked_phones enable row level security;
create policy owner_read on public.blocked_phones for select to authenticated using (app.role() = 'owner');

create or replace function app.phone_key(p text) returns text
language sql immutable as $$ select right(regexp_replace(coalesce(p, ''), '\D', '', 'g'), 10) $$;

-- ---------- paid means the money is in, not that someone paid once ----------
create or replace function app.paid_total(p_session uuid) returns numeric
language sql stable security definer set search_path = public, app as $$
  select coalesce(sum(amount), 0) from public.payments where session_id = p_session and status = 'paid'
$$;

create or replace function app.is_paid(p_session uuid, p_guest uuid) returns boolean
language plpgsql stable security definer set search_path = public, app as $$
declare b jsonb := app.bill(p_session); v_share numeric; v_paid numeric;
begin
  if exists (select 1 from public.payments where session_id = p_session and guest_id is null and status = 'paid') then
    return app.paid_total(p_session) >= (b->>'total')::numeric - 0.01;
  end if;
  v_share := coalesce((b->'guests'->p_guest::text->>'share')::numeric, 0);
  select coalesce(sum(amount), 0) into v_paid from public.payments where session_id = p_session and guest_id = p_guest and status = 'paid';
  return v_paid >= v_share - 0.01;
end $$;

create or replace function app.fully_paid(p_session uuid) returns boolean
language plpgsql stable security definer set search_path = public, app as $$
declare b jsonb := app.bill(p_session); n int;
begin
  if (b->>'total')::numeric <= 0 then return false; end if;
  select count(*) into n from public.guests where session_id = p_session;
  -- each guest's share is rounded to the piaster, so allow that much per guest
  return app.paid_total(p_session) >= (b->>'total')::numeric - 0.01 * greatest(n, 1);
end $$;

create or replace function app.amount_due(s public.sessions, p_guest uuid, p_whole boolean) returns numeric
language plpgsql stable security definer set search_path = public, app as $$
declare b jsonb := app.bill(s.id); v_paid numeric;
begin
  if p_whole or s.split_mode = 'together' then
    return greatest(0, round((b->>'total')::numeric - app.paid_total(s.id), 2));
  end if;
  select coalesce(sum(amount), 0) into v_paid from public.payments where session_id = s.id and guest_id = p_guest and status = 'paid';
  return greatest(0, round(coalesce((b->'guests'->p_guest::text->>'share')::numeric, 0) - v_paid, 2));
end $$;

-- ---------- closing: the table frees itself and gets a new QR ----------
create or replace function app.finish_session(p_session uuid, p_by uuid) returns void
language plpgsql security definer set search_path = public, app as $$
declare s public.sessions;
begin
  select * into s from public.sessions where id = p_session and status = 'open' for update;
  if not found then return; end if;
  update public.order_items set status = 'served' where session_id = s.id and status = 'ready';
  update public.waiter_calls set status = 'done', done_at = now() where session_id = s.id and status <> 'done';
  update public.sessions set status = 'closed', closed_at = now(), closed_by = p_by,
    subtotal = (app.bill(s.id)->>'subtotal')::numeric, total = (app.bill(s.id)->>'total')::numeric
  where id = s.id;
  -- the old QR stops working; the waiter shows the new one to the next guests
  if s.kind = 'dine' then
    update public.dining_tables set code = encode(extensions.gen_random_bytes(6), 'hex') where id = s.table_id;
  end if;
end $$;

-- a dine-in table closes by itself once every piaster is paid and every dish has reached the guests
create or replace function app.auto_close(p_session uuid) returns boolean
language plpgsql security definer set search_path = public, app as $$
declare s public.sessions;
begin
  select * into s from public.sessions where id = p_session;
  if s.status <> 'open' or s.kind <> 'dine' or not app.fully_paid(s.id) then return false; end if;
  if exists (select 1 from public.order_items where session_id = s.id and status in ('queued','cooking','ready')) then return false; end if;
  perform app.finish_session(s.id, app.staff_id());
  return true;
end $$;

create or replace function public.close_session(p_session_id uuid) returns void
language plpgsql security definer set search_path = public, app as $$
declare me uuid := app.require_role('waiter','cashier','driver','owner'); s public.sessions := app.open_session(p_session_id);
begin
  if s.kind = 'delivery' and app.role() in ('waiter','cashier') then raise exception 'not_allowed'; end if;
  if s.kind = 'delivery' and app.role() = 'driver' and s.rider_id is distinct from me then raise exception 'not_your_delivery'; end if;
  if s.kind <> 'delivery' and app.role() = 'driver' then raise exception 'not_allowed'; end if;
  if not app.fully_paid(s.id) then raise exception 'unpaid_balance'; end if;
  perform app.finish_session(s.id, me);
end $$;

-- ---------- payments: online only when the owner turns it on; tables close when settled ----------
create or replace function public.pay_online_demo(p_guest_id uuid, p_whole boolean default false) returns numeric
language plpgsql security definer set search_path = public, app as $$
declare g public.guests := app.guest_for_action(p_guest_id); s public.sessions := app.open_session(g.session_id);
        v_whole boolean := p_whole or s.split_mode = 'together'; v_amt numeric;
begin
  if not (select online_payments from public.settings where id = 1) then raise exception 'online_disabled'; end if;
  v_amt := app.amount_due(s, g.id, v_whole);
  if v_amt <= 0 then raise exception 'already_paid'; end if;
  delete from public.payments where session_id = s.id and status = 'pending'
    and (v_whole or guest_id = g.id or guest_id is null);
  insert into public.payments(session_id, guest_id, amount, method, status, provider, paid_at)
  values (s.id, case when v_whole then null else g.id end, v_amt, 'online', 'paid', 'demo', now());
  perform app.auto_close(s.id);
  return v_amt;
end $$;

create or replace function public.request_cash(p_guest_id uuid, p_whole boolean default false) returns numeric
language plpgsql security definer set search_path = public, app as $$
declare g public.guests := app.guest_for_action(p_guest_id); s public.sessions := app.open_session(g.session_id);
        v_whole boolean := p_whole or s.split_mode = 'together'; v_amt numeric;
begin
  v_amt := app.amount_due(s, g.id, v_whole);
  if v_amt <= 0 then raise exception 'already_paid'; end if;
  delete from public.payments where session_id = s.id and status = 'pending'
    and ((v_whole and guest_id is null) or (not v_whole and guest_id = g.id));
  insert into public.payments(session_id, guest_id, amount, method, status)
  values (s.id, case when v_whole then null else g.id end, v_amt, 'cash', 'pending');
  if s.kind = 'dine' then
    update public.sessions set bill_requested = true where id = s.id;
    if not exists (select 1 from public.waiter_calls where session_id = s.id and reason = 'bill' and status <> 'done') then
      insert into public.waiter_calls(session_id, guest_id, reason) values (s.id, g.id, 'bill');
    end if;
  end if;
  return v_amt;
end $$;

create or replace function public.collect_cash(p_session_id uuid, p_guest_id uuid default null) returns numeric
language plpgsql security definer set search_path = public, app as $$
declare s public.sessions := app.open_session(p_session_id); me uuid := app.assert_can_collect(s);
        v_whole boolean := p_guest_id is null or s.split_mode = 'together'; v_amt numeric;
begin
  v_amt := app.amount_due(s, p_guest_id, v_whole);
  if v_amt <= 0 then raise exception 'already_paid'; end if;
  delete from public.payments where session_id = s.id and status = 'pending' and (v_whole or guest_id = p_guest_id);
  insert into public.payments(session_id, guest_id, amount, method, status, collected_by, paid_at)
  values (s.id, case when v_whole then null else p_guest_id end, v_amt, 'cash', 'paid', me, now());
  perform app.auto_close(s.id);
  return v_amt;
end $$;

create or replace function public.serve_item(p_id uuid) returns void
language plpgsql security definer set search_path = public, app as $$
declare me uuid := app.require_role('waiter','owner'); v_s uuid;
begin
  update public.order_items set status = 'served', served_by = me where id = p_id and status = 'ready' returning session_id into v_s;
  if v_s is not null then perform app.auto_close(v_s); end if;
end $$;

-- ---------- takeaway/delivery: limits, blocked numbers, confirmation ----------
create or replace function public.start_order(p_kind text, p_name text, p_phone text, p_address text default null,
                                              p_zone_id int default null, p_pickup_offset int default 0) returns jsonb
language plpgsql security definer set search_path = public, app as $$
declare s public.sessions; g public.guests; v_name text := btrim(p_name); v_phone text := btrim(p_phone);
        v_max int := (select max_open_orders from public.settings where id = 1);
begin
  if auth.uid() is null then raise exception 'sign_in_required'; end if;
  if p_kind not in ('takeaway','delivery') then raise exception 'bad_kind'; end if;
  if v_name is null or length(v_name) = 0 or length(v_name) > 40 then raise exception 'bad_name'; end if;
  if v_phone is null or length(regexp_replace(v_phone, '\D', '', 'g')) < 8 then raise exception 'bad_phone'; end if;
  if exists (select 1 from public.blocked_phones where phone = app.phone_key(v_phone)) then raise exception 'phone_blocked'; end if;
  if (select count(distinct s2.id) from public.sessions s2 join public.guests g2 on g2.session_id = s2.id
      where s2.status = 'open' and s2.kind <> 'dine'
        and (g2.user_id = auth.uid() or app.phone_key(s2.customer_phone) = app.phone_key(v_phone))) >= v_max then
    raise exception 'too_many_orders';
  end if;
  if p_kind = 'delivery' then
    if p_address is null or length(btrim(p_address)) < 5 then raise exception 'bad_address'; end if;
    if not exists (select 1 from public.zones where id = p_zone_id and active) then raise exception 'bad_zone'; end if;
  end if;
  insert into public.sessions(kind, split_mode, customer_name, customer_phone, address, zone_id, pickup_offset, confirmed_at)
  values (p_kind, 'together', v_name, v_phone,
          case when p_kind = 'delivery' then btrim(p_address) end,
          case when p_kind = 'delivery' then p_zone_id end,
          greatest(0, least(coalesce(p_pickup_offset, 0), 240)), null)
  returning * into s;
  insert into public.guests(session_id, name, user_id) values (s.id, v_name, auth.uid()) returning * into g;
  return jsonb_build_object('session_id', s.id, 'guest_id', g.id, 'order_no', s.order_no);
end $$;

create or replace function public.confirm_order(p_session_id uuid) returns void
language plpgsql security definer set search_path = public, app as $$
declare me uuid := app.require_role('waiter','cashier','owner'); s public.sessions := app.open_session(p_session_id);
begin
  if s.kind = 'dine' then raise exception 'not_allowed'; end if;
  update public.sessions set confirmed_at = now(), confirmed_by = me where id = s.id and confirmed_at is null;
end $$;

create or replace function public.reject_order(p_session_id uuid, p_block boolean default false, p_reason text default null) returns void
language plpgsql security definer set search_path = public, app as $$
declare me uuid := app.require_role('waiter','cashier','owner'); s public.sessions := app.open_session(p_session_id);
begin
  if s.kind = 'dine' then raise exception 'not_allowed'; end if;
  update public.order_items set status = 'cancelled' where session_id = s.id and status <> 'served';
  delete from public.payments where session_id = s.id and status = 'pending';
  update public.sessions set status = 'cancelled', closed_at = now(), closed_by = me where id = s.id;
  if p_block and s.customer_phone is not null then
    insert into public.blocked_phones(phone, reason, created_by) values (app.phone_key(s.customer_phone), left(p_reason, 200), me)
    on conflict (phone) do nothing;
  end if;
end $$;

create or replace function public.unblock_phone(p_phone text) returns void
language plpgsql security definer set search_path = public, app as $$
declare me uuid := app.require_role('owner');
begin
  delete from public.blocked_phones where phone = app.phone_key(p_phone);
end $$;

-- the kitchen only works on confirmed orders
create or replace function public.accept_item(p_id uuid) returns void
language plpgsql security definer set search_path = public, app as $$
declare me uuid := app.require_role('chef','owner');
begin
  if exists (select 1 from public.order_items oi join public.sessions s on s.id = oi.session_id
             where oi.id = p_id and s.confirmed_at is null) then raise exception 'not_confirmed'; end if;
  update public.order_items set status = 'cooking', chef_id = me, accepted_at = now(), stage_index = 0, stage_started_at = now(),
    auto_stages = coalesce((select auto_stages from public.chef_prefs where staff_id = me), true)
  where id = p_id and status = 'queued';
  if not found then raise exception 'already_taken'; end if;
end $$;

-- ---------- the waiter talks to guests; the kitchen talks to the waiter ----------
create or replace function public.answer_kitchen(p_message_id uuid, p_answer int) returns void
language plpgsql security definer set search_path = public, app as $$
declare me uuid := app.require_role('waiter','cashier','owner'); km public.kitchen_messages;
begin
  select * into km from public.kitchen_messages where id = p_message_id;
  if not found then raise exception 'message_not_found'; end if;
  if p_answer < 0 or p_answer >= jsonb_array_length(km.options) then raise exception 'bad_answer'; end if;
  update public.kitchen_messages set answer = p_answer, answered_at = now() where id = km.id and answer is null;
end $$;

-- guests no longer answer kitchen messages themselves
revoke execute on function public.answer_message(uuid, uuid, int) from authenticated;

-- the waiter (or whoever confirms takeaway) changes what a guest ordered
create or replace function public.staff_edit_item(p_id uuid, p_qty int default null, p_note text default null) returns void
language plpgsql security definer set search_path = public, app as $$
declare me uuid := app.require_role('waiter','cashier','owner'); oi public.order_items;
begin
  select * into oi from public.order_items where id = p_id for update;
  if not found then raise exception 'item_not_found'; end if;
  perform app.open_session(oi.session_id);
  if p_qty is not null then
    if oi.status <> 'queued' then raise exception 'already_cooking'; end if;
    if p_qty < 1 or p_qty > 50 then raise exception 'bad_qty'; end if;
    update public.order_items set qty = p_qty where id = p_id;
  end if;
  if p_note is not null then
    if oi.status not in ('queued','cooking') then raise exception 'already_cooking'; end if;
    update public.order_items set note = nullif(left(btrim(p_note), 120), '') where id = p_id;
  end if;
end $$;

create or replace function public.staff_cancel_item(p_id uuid) returns void
language plpgsql security definer set search_path = public, app as $$
declare me uuid := app.require_role('waiter','cashier','owner'); oi public.order_items;
begin
  select * into oi from public.order_items where id = p_id for update;
  if not found then raise exception 'item_not_found'; end if;
  perform app.open_session(oi.session_id);
  if oi.status not in ('queued','cooking') then raise exception 'already_cooking'; end if;
  update public.order_items set status = 'cancelled' where id = p_id;
  perform app.auto_close(oi.session_id);
end $$;

-- ---------- ratings: only the roles the owner chose ----------
create or replace function public.rate(p_guest_id uuid, p_food jsonb, p_staff jsonb) returns void
language plpgsql security definer set search_path = public, app as $$
declare g public.guests := app.guest_for_action(p_guest_id); k text; v_roles text[] := (select rate_roles from public.settings where id = 1);
begin
  for k in select jsonb_object_keys(coalesce(p_food, '{}')) loop
    if exists (select 1 from public.order_items where session_id = g.session_id and item_id = k::uuid) then
      insert into public.food_ratings(session_id, guest_id, item_id, stars)
      values (g.session_id, g.id, k::uuid, greatest(1, least((p_food->>k)::int, 5)))
      on conflict (guest_id, item_id) do update set stars = excluded.stars;
    end if;
  end loop;
  for k in select jsonb_object_keys(coalesce(p_staff, '{}')) loop
    if exists (select 1 from public.staff where id = k::uuid and role = any(v_roles)) then
      insert into public.staff_ratings(session_id, guest_id, staff_id, stars)
      values (g.session_id, g.id, k::uuid, greatest(1, least((p_staff->>k)::int, 5)))
      on conflict (guest_id, staff_id) do update set stars = excluded.stars;
    end if;
  end loop;
end $$;

create or replace function public.update_settings(p jsonb) returns void
language plpgsql security definer set search_path = public, app as $$
declare me uuid := app.require_role('owner');
begin
  if p ? 'cash_handler' and p->>'cash_handler' not in ('waiter','cashier') then raise exception 'bad_option'; end if;
  if p ? 'rate_roles' and exists (select 1 from jsonb_array_elements_text(p->'rate_roles') r where r not in ('waiter','chef','driver','cashier')) then
    raise exception 'bad_option';
  end if;
  update public.settings set
    restaurant_name = coalesce(nullif(btrim(p->>'restaurant_name'), ''), restaurant_name),
    vat_pct = coalesce((p->>'vat_pct')::numeric, vat_pct),
    service_pct = coalesce((p->>'service_pct')::numeric, service_pct),
    max_devices = coalesce((p->>'max_devices')::int, max_devices),
    cash_handler = coalesce(p->>'cash_handler', cash_handler),
    online_payments = coalesce((p->>'online_payments')::boolean, online_payments),
    max_open_orders = coalesce((p->>'max_open_orders')::int, max_open_orders),
    rate_roles = case when p ? 'rate_roles' then (select coalesce(array_agg(r), '{}') from jsonb_array_elements_text(p->'rate_roles') r) else rate_roles end,
    updated_at = now()
  where id = 1;
end $$;

-- ---------- what guests see first on the menu ----------
create or replace function public.menu_highlights() returns jsonb
language sql stable security definer set search_path = public, app as $$
  select jsonb_build_object(
    'popular', (select coalesce(jsonb_agg(item_id order by n desc), '[]') from (
        select oi.item_id, sum(oi.qty) as n from public.order_items oi join public.menu_items m on m.id = oi.item_id
        where oi.created_at > now() - interval '30 days' and oi.status <> 'cancelled' and m.active
        group by oi.item_id order by n desc limit 5) p),
    'top_rated', (select coalesce(jsonb_agg(item_id order by avg_stars desc, n desc), '[]') from (
        select fr.item_id, avg(stars) as avg_stars, count(*) as n from public.food_ratings fr join public.menu_items m on m.id = fr.item_id
        where fr.created_at > now() - interval '90 days' and m.active
        group by fr.item_id having count(*) >= 3 order by avg(stars) desc, count(*) desc limit 5) r),
    'ratings', (select coalesce(jsonb_object_agg(item_id, jsonb_build_object('avg', round(avg_stars, 1), 'n', n)), '{}') from (
        select item_id, avg(stars) as avg_stars, count(*) as n from public.food_ratings
        where created_at > now() - interval '90 days' group by item_id) a))
$$;

-- ---------- what each staff member did ----------
create or replace function public.staff_report(p_from timestamptz, p_to timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public, app as $$
declare me uuid := app.require_role('owner');
begin
  return (
  with ss as (select * from public.sessions where status = 'closed' and closed_at >= p_from and closed_at < p_to),
  touched as (  -- every (waiter, table visit) pair the waiter worked on
    select distinct w, sid from (
      select c.waiter_id as w, c.session_id as sid from public.waiter_calls c join ss on ss.id = c.session_id where c.waiter_id is not null
      union all select oi.served_by, oi.session_id from public.order_items oi join ss on ss.id = oi.session_id where oi.served_by is not null
      union all select oi.ordered_by_staff, oi.session_id from public.order_items oi join ss on ss.id = oi.session_id where oi.ordered_by_staff is not null
      union all select ss.closed_by, ss.id from ss where ss.kind = 'dine' and ss.closed_by is not null
    ) t)
  select coalesce(jsonb_object_agg(st.id, jsonb_build_object(
    'tables', (select count(*) from touched t join ss on ss.id = t.sid where t.w = st.id and ss.kind = 'dine'),
    'guests', (select count(*) from touched t join public.guests g on g.session_id = t.sid join ss on ss.id = t.sid where t.w = st.id and ss.kind = 'dine'),
    'calls', (select count(*) from public.waiter_calls c join ss on ss.id = c.session_id where c.waiter_id = st.id),
    'avg_call_min', (select avg(extract(epoch from (c.acked_at - c.created_at)) / 60) from public.waiter_calls c join ss on ss.id = c.session_id where c.waiter_id = st.id and c.acked_at is not null),
    'served', (select coalesce(sum(qty), 0) from public.order_items oi join ss on ss.id = oi.session_id where oi.served_by = st.id),
    'orders_taken', (select count(*) from public.order_items oi join ss on ss.id = oi.session_id where oi.ordered_by_staff = st.id),
    'cooked', (select coalesce(sum(qty), 0) from public.order_items oi join ss on ss.id = oi.session_id where oi.chef_id = st.id and oi.status <> 'cancelled'),
    'avg_cook_min', (select avg(extract(epoch from (oi.ready_at - oi.accepted_at)) / 60) from public.order_items oi join ss on ss.id = oi.session_id where oi.chef_id = st.id and oi.ready_at is not null),
    'planned_cook_min', (select avg(p.m) from public.order_items oi join ss on ss.id = oi.session_id
                         join (select item_id, sum(minutes) as m from public.item_stages group by item_id) p on p.item_id = oi.item_id where oi.chef_id = st.id),
    'deliveries', (select count(*) from ss where ss.rider_id = st.id),
    'avg_delivery_min', (select avg(extract(epoch from (ss.closed_at - ss.out_at)) / 60) from ss where ss.rider_id = st.id and ss.out_at is not null),
    'closed', (select count(*) from ss where ss.closed_by = st.id),
    'cash', (select coalesce(sum(p.amount), 0) from public.payments p join ss on ss.id = p.session_id where p.collected_by = st.id and p.method = 'cash' and p.status = 'paid'),
    'rating', (select avg(stars) from public.staff_ratings r join ss on ss.id = r.session_id where r.staff_id = st.id),
    'ratings', (select count(*) from public.staff_ratings r join ss on ss.id = r.session_id where r.staff_id = st.id)
  )), '{}')
  from public.staff st where st.role in ('chef','waiter','cashier','driver'));
end $$;

-- ---------- the first owner, set once from the Supabase SQL editor (never from the app) ----------
create or replace function public.bootstrap_owner(p_name text, p_pin text) returns uuid
language plpgsql security definer set search_path = public, app as $$
declare v uuid;
begin
  if exists (select 1 from public.staff where role = 'owner' and active) then raise exception 'owner_exists'; end if;
  if p_pin !~ '^\d{6,8}$' then raise exception 'owner PIN must be 6 to 8 digits'; end if;
  insert into public.staff(name_ar, name_en, role, pin_hash) values (p_name, p_name, 'owner', extensions.crypt(p_pin, extensions.gen_salt('bf')))
  returning id into v;
  return v;
end $$;
revoke execute on function public.bootstrap_owner(text, text) from public, anon, authenticated;

-- ---------- live view: guests no longer see kitchen messages; confirmation and queue by confirmed orders ----------
create or replace function public.live_snapshot() returns jsonb
language plpgsql volatile security definer set search_path = public, app as $$
declare v_staff boolean := app.is_staff(); v_ids uuid[]; v_me uuid := app.staff_id();
begin
  perform public.advance_auto_items();

  if v_staff then
    select coalesce(array_agg(id), '{}') into v_ids from public.sessions where status = 'open';
  else
    select coalesce(array_agg(id), '{}') into v_ids from public.sessions
    where id in (select app.my_session_ids()) and (status = 'open' or closed_at > now() - interval '12 hours');
  end if;

  return jsonb_build_object(
    'now', now(),
    'cash_handler', app.cash_role(),
    'online_payments', (select online_payments from public.settings where id = 1),
    'rate_roles', (select to_jsonb(rate_roles) from public.settings where id = 1),
    'me', jsonb_build_object('user_id', auth.uid(), 'real_staff_id', app.real_staff_id(), 'staff_id', v_me,
                             'role', app.role(), 'real_role', app.real_role()),
    'sessions', (select coalesce(jsonb_agg(to_jsonb(s) || jsonb_build_object(
                    'table_label', t.label, 'bill', app.bill(s.id), 'fully_paid', app.fully_paid(s.id),
                    'paid_total', app.paid_total(s.id), 'zone_fee', z.fee, 'drive_min', z.drive_min) order by s.opened_at), '[]')
                 from public.sessions s
                 left join public.dining_tables t on t.id = s.table_id
                 left join public.zones z on z.id = s.zone_id
                 where s.id = any(v_ids)),
    'guests', (select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'session_id', g.session_id, 'name', g.name,
                    'mine', g.user_id = auth.uid(), 'by_staff', g.added_by is not null) order by g.created_at), '[]')
               from public.guests g where g.session_id = any(v_ids)),
    'items', (select coalesce(jsonb_agg(to_jsonb(oi) order by oi.created_at), '[]')
              from public.order_items oi where oi.session_id = any(v_ids)),
    'shares', (select coalesce(jsonb_agg(to_jsonb(sh)), '[]') from public.order_item_shares sh
               join public.order_items oi on oi.id = sh.order_item_id where oi.session_id = any(v_ids)),
    'messages', case when v_staff then (select coalesce(jsonb_agg(to_jsonb(m) order by m.created_at), '[]')
                 from public.kitchen_messages m where m.session_id = any(v_ids)) else '[]' end,
    'calls', (select coalesce(jsonb_agg(to_jsonb(c) order by c.created_at), '[]')
              from public.waiter_calls c where c.session_id = any(v_ids) and c.status <> 'done'),
    'payments', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'session_id', p.session_id, 'guest_id', p.guest_id,
                    'amount', p.amount, 'method', p.method, 'status', p.status, 'collected_by', p.collected_by,
                    'created_at', p.created_at, 'paid_at', p.paid_at) order by p.created_at), '[]')
                 from public.payments p where p.session_id = any(v_ids)),
    'queue', (select coalesce(jsonb_object_agg(q.id, q.pos), '{}') from (
                select oi.id, oi.session_id, row_number() over (
                  order by case when oi.course_mode = 'courses' then oi.course else 0 end, oi.created_at) - 1 as pos
                from public.order_items oi join public.sessions s on s.id = oi.session_id
                where oi.status = 'queued' and s.confirmed_at is not null) q
              where q.session_id = any(v_ids)),
    'cooking', (select count(*) from public.order_items where status = 'cooking'),
    'chefs_on', (select count(distinct d.staff_id) from public.device_logins d
                 join public.staff s on s.id = d.staff_id where s.role = 'chef' and s.active and d.expires_at > now()),
    'chef_auto', coalesce((select auto_stages from public.chef_prefs where staff_id = v_me), true),
    'debts', case when v_staff then app.debts() else '{}' end
  );
end $$;

-- the customer's join page only needs to know the table is open; nothing else changes there
-- ---------- grants ----------
grant execute on all functions in schema app to anon, authenticated;
revoke execute on function public.confirm_order(uuid), public.reject_order(uuid, boolean, text), public.unblock_phone(text),
  public.answer_kitchen(uuid, int), public.staff_edit_item(uuid, int, text), public.staff_cancel_item(uuid),
  public.staff_report(timestamptz, timestamptz) from public, anon;
grant execute on function public.confirm_order(uuid), public.reject_order(uuid, boolean, text), public.unblock_phone(text),
  public.answer_kitchen(uuid, int), public.staff_edit_item(uuid, int, text), public.staff_cancel_item(uuid),
  public.staff_report(timestamptz, timestamptz) to authenticated;
revoke execute on function public.menu_highlights() from public;
grant execute on function public.menu_highlights() to anon, authenticated;
