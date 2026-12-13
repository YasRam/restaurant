-- Sofra: cashier role, owner's choice of who collects cash, and customer accounts.

-- ---------- cashier role + who collects cash ----------
alter table public.staff drop constraint if exists staff_role_check;
alter table public.staff add constraint staff_role_check check (role in ('owner','supervisor','chef','waiter','cashier','driver'));

alter table public.settings add column if not exists cash_handler text not null default 'waiter'
  check (cash_handler in ('waiter','cashier'));

-- cash a rider hands to the cashier moves the debt to the cashier until the owner receives it
alter table public.settlements add column if not exists passed_to uuid references public.settlements(id);

create or replace function app.cash_role() returns text
language sql stable security definer set search_path = public, app as $$
  select cash_handler from public.settings where id = 1
$$;

-- cash this person holds and still owes the restaurant
create or replace function app.debt(p_staff uuid) returns numeric
language sql stable security definer set search_path = public, app as $$
  select coalesce((select sum(amount) from public.payments
                   where collected_by = p_staff and method = 'cash' and status = 'paid' and settlement_id is null), 0)
       + coalesce((select sum(amount) from public.settlements
                   where received_by = p_staff and passed_to is null
                     and received_by <> all (select id from public.staff where role = 'owner')), 0)
$$;

-- who may take cash for this order
create or replace function app.assert_can_collect(s public.sessions) returns uuid
language plpgsql stable security definer set search_path = public, app as $$
declare me uuid := app.staff_id(); r text := app.role();
begin
  if r = 'owner' then return me; end if;
  if s.kind = 'delivery' then
    if r = 'driver' and s.rider_id = me then return me; end if;
    raise exception 'not_your_delivery';
  end if;
  if r = app.cash_role() then return me; end if;
  raise exception 'not_allowed' using hint = 'cash is collected by the ' || app.cash_role();
end $$;

create or replace function public.collect_cash(p_session_id uuid, p_guest_id uuid default null) returns numeric
language plpgsql security definer set search_path = public, app as $$
declare s public.sessions := app.open_session(p_session_id); me uuid := app.assert_can_collect(s);
        v_whole boolean := p_guest_id is null or s.split_mode = 'together'; v_amt numeric;
begin
  if (v_whole and app.fully_paid(s.id)) or (not v_whole and app.is_paid(s.id, p_guest_id)) then raise exception 'already_paid'; end if;
  v_amt := app.amount_due(s, p_guest_id, v_whole);
  if v_amt <= 0 then raise exception 'nothing_to_pay'; end if;
  delete from public.payments where session_id = s.id and status = 'pending'
    and (v_whole or guest_id = p_guest_id);
  insert into public.payments(session_id, guest_id, amount, method, status, collected_by, paid_at)
  values (s.id, case when v_whole then null else p_guest_id end, v_amt, 'cash', 'paid', me, now());
  return v_amt;
end $$;

create or replace function public.close_session(p_session_id uuid) returns void
language plpgsql security definer set search_path = public, app as $$
declare me uuid := app.require_role('waiter','cashier','driver','owner'); s public.sessions := app.open_session(p_session_id);
begin
  if s.kind = 'delivery' and app.role() in ('waiter','cashier') then raise exception 'not_allowed'; end if;
  if s.kind = 'delivery' and app.role() = 'driver' and s.rider_id is distinct from me then raise exception 'not_your_delivery'; end if;
  if s.kind <> 'delivery' and app.role() = 'driver' then raise exception 'not_allowed'; end if;
  if not app.fully_paid(s.id) then raise exception 'unpaid_balance'; end if;
  update public.order_items set status = 'served' where session_id = s.id and status = 'ready';
  update public.waiter_calls set status = 'done', done_at = now() where session_id = s.id and status <> 'done';
  update public.sessions set status = 'closed', closed_at = now(), closed_by = me,
    subtotal = (app.bill(s.id)->>'subtotal')::numeric, total = (app.bill(s.id)->>'total')::numeric
  where id = s.id;
end $$;

create or replace function public.handover(p_session_id uuid) returns numeric
language plpgsql security definer set search_path = public, app as $$
declare s public.sessions := app.open_session(p_session_id); v_amt numeric := 0;
begin
  if s.kind = 'dine' then raise exception 'not_allowed'; end if;
  perform app.require_role(case when s.kind = 'delivery' then 'driver' else app.cash_role() end, 'owner');
  if not app.fully_paid(s.id) then v_amt := public.collect_cash(s.id, null); end if;
  perform public.close_session(s.id);
  return v_amt;
end $$;

-- the owner receives anyone's cash; in cashier mode the cashier receives the riders' cash
create or replace function public.settle_cash(p_staff_id uuid) returns numeric
language plpgsql security definer set search_path = public, app as $$
declare me uuid := app.require_role('owner','cashier'); v_amt numeric; v_id uuid;
begin
  if app.role() = 'cashier' and (app.cash_role() <> 'cashier'
     or not exists (select 1 from public.staff where id = p_staff_id and role = 'driver')) then
    raise exception 'not_allowed';
  end if;
  v_amt := app.debt(p_staff_id);
  if v_amt <= 0 then return 0; end if;
  insert into public.settlements(staff_id, amount, received_by) values (p_staff_id, v_amt, me) returning id into v_id;
  update public.payments set settlement_id = v_id
  where collected_by = p_staff_id and method = 'cash' and status = 'paid' and settlement_id is null;
  update public.settlements set passed_to = v_id where received_by = p_staff_id and passed_to is null and id <> v_id;
  return v_amt;
end $$;

create or replace function public.update_settings(p jsonb) returns void
language plpgsql security definer set search_path = public, app as $$
declare me uuid := app.require_role('owner');
begin
  if p ? 'cash_handler' and p->>'cash_handler' not in ('waiter','cashier') then raise exception 'bad_option'; end if;
  update public.settings set
    restaurant_name = coalesce(nullif(btrim(p->>'restaurant_name'), ''), restaurant_name),
    vat_pct = coalesce((p->>'vat_pct')::numeric, vat_pct),
    service_pct = coalesce((p->>'service_pct')::numeric, service_pct),
    max_devices = coalesce((p->>'max_devices')::int, max_devices),
    cash_handler = coalesce(p->>'cash_handler', cash_handler),
    updated_at = now()
  where id = 1;
end $$;

create or replace function public.upsert_staff(p jsonb) returns uuid
language plpgsql security definer set search_path = public, app as $$
declare me uuid := app.require_role('owner'); v uuid := (p->>'id')::uuid; v_pin text := p->>'pin';
begin
  if coalesce(btrim(p->>'name_ar'), '') = '' then raise exception 'name_required'; end if;
  if p->>'role' not in ('owner','supervisor','chef','waiter','cashier','driver') then raise exception 'bad_role'; end if;
  if v_pin is not null and v_pin !~ '^\d{4,8}$' then raise exception 'bad_pin'; end if;
  if v is null then
    if v_pin is null then raise exception 'pin_required'; end if;
    insert into public.staff(name_ar, name_en, role, phone, photo_path, pin_hash)
    values (btrim(p->>'name_ar'), coalesce(nullif(btrim(p->>'name_en'), ''), btrim(p->>'name_ar')), p->>'role', p->>'phone',
            p->>'photo_path', extensions.crypt(v_pin, extensions.gen_salt('bf'))) returning id into v;
  else
    if v = me and p->>'role' <> 'owner' then raise exception 'cannot_demote_self'; end if;
    update public.staff set name_ar = btrim(p->>'name_ar'), name_en = coalesce(nullif(btrim(p->>'name_en'), ''), btrim(p->>'name_ar')),
      role = p->>'role', phone = p->>'phone', photo_path = p->>'photo_path',
      pin_hash = case when v_pin is null then pin_hash else extensions.crypt(v_pin, extensions.gen_salt('bf')) end,
      failed_attempts = case when v_pin is null then failed_attempts else 0 end,
      locked_until = case when v_pin is null then locked_until end
    where id = v;
  end if;
  return v;
end $$;

-- debts in the live view now include cash a cashier received from riders
create or replace function app.debts() returns jsonb
language sql stable security definer set search_path = public, app as $$
  select coalesce(jsonb_object_agg(id, d), '{}') from (
    select id, app.debt(id) as d from public.staff where role <> 'owner') x where d > 0
$$;

-- ---------- customer accounts ----------
-- Customers start anonymous. Signing in with Google or a phone code keeps the same user,
-- so their table and past orders stay with them.
create table if not exists public.customers (
  user_id     uuid primary key,
  name        text check (length(name) <= 40),
  phone       text check (length(phone) <= 20),
  addresses   jsonb not null default '[]',   -- [{"label":"البيت","address":"...","zone_id":1}]
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
alter table public.customers enable row level security;
create policy own_read on public.customers for select to authenticated using (user_id = auth.uid());

create or replace function public.save_profile(p jsonb) returns void
language plpgsql security definer set search_path = public, app as $$
begin
  if auth.uid() is null then raise exception 'sign_in_required'; end if;
  if jsonb_typeof(coalesce(p->'addresses', '[]')) <> 'array' or jsonb_array_length(coalesce(p->'addresses', '[]')) > 10 then
    raise exception 'bad_address';
  end if;
  insert into public.customers(user_id, name, phone, addresses)
  values (auth.uid(), nullif(left(btrim(p->>'name'), 40), ''), nullif(left(btrim(p->>'phone'), 20), ''), coalesce(p->'addresses', '[]'))
  on conflict (user_id) do update set name = excluded.name, phone = excluded.phone, addresses = excluded.addresses, updated_at = now();
end $$;

create or replace function public.my_profile() returns jsonb
language sql stable security definer set search_path = public, app as $$
  select coalesce((select to_jsonb(c) from public.customers c where c.user_id = auth.uid()), '{}')
$$;

-- every order this user has been part of, newest first
create or replace function public.my_orders(p_limit int default 30) returns jsonb
language sql stable security definer set search_path = public, app as $$
  select coalesce(jsonb_agg(x order by (x->>'opened_at') desc), '[]') from (
    select jsonb_build_object(
      'session_id', s.id, 'guest_id', g.id, 'kind', s.kind, 'order_no', s.order_no, 'status', s.status,
      'table_label', t.label, 'opened_at', s.opened_at, 'closed_at', s.closed_at,
      'total', coalesce(s.total, (app.bill(s.id)->>'total')::numeric),
      'items', (select coalesce(jsonb_agg(jsonb_build_object('item_id', oi.item_id, 'qty', oi.qty) order by oi.created_at), '[]')
                from public.order_items oi where oi.guest_id = g.id and oi.status <> 'cancelled')) as x
    from public.guests g join public.sessions s on s.id = g.session_id
    left join public.dining_tables t on t.id = s.table_id
    where g.user_id = auth.uid() and auth.uid() is not null
    order by s.opened_at desc limit greatest(1, least(p_limit, 100))) q
$$;

-- ---------- live view: debts by the new rule, and the cash setting ----------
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
    'me', jsonb_build_object('user_id', auth.uid(), 'real_staff_id', app.real_staff_id(), 'staff_id', v_me,
                             'role', app.role(), 'real_role', app.real_role()),
    'sessions', (select coalesce(jsonb_agg(to_jsonb(s) || jsonb_build_object(
                    'table_label', t.label, 'bill', app.bill(s.id), 'fully_paid', app.fully_paid(s.id),
                    'zone_fee', z.fee, 'drive_min', z.drive_min) order by s.opened_at), '[]')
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
    'messages', (select coalesce(jsonb_agg(to_jsonb(m) order by m.created_at), '[]')
                 from public.kitchen_messages m where m.session_id = any(v_ids)),
    'calls', (select coalesce(jsonb_agg(to_jsonb(c) order by c.created_at), '[]')
              from public.waiter_calls c where c.session_id = any(v_ids) and c.status <> 'done'),
    'payments', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'session_id', p.session_id, 'guest_id', p.guest_id,
                    'amount', p.amount, 'method', p.method, 'status', p.status, 'collected_by', p.collected_by,
                    'created_at', p.created_at, 'paid_at', p.paid_at) order by p.created_at), '[]')
                 from public.payments p where p.session_id = any(v_ids)),
    'queue', (select coalesce(jsonb_object_agg(q.id, q.pos), '{}') from (
                select id, session_id, row_number() over (
                  order by case when course_mode = 'courses' then course else 0 end, created_at) - 1 as pos
                from public.order_items where status = 'queued') q
              where q.session_id = any(v_ids)),
    'cooking', (select count(*) from public.order_items where status = 'cooking'),
    'chefs_on', (select count(distinct d.staff_id) from public.device_logins d
                 join public.staff s on s.id = d.staff_id where s.role = 'chef' and s.active and d.expires_at > now()),
    'chef_auto', coalesce((select auto_stages from public.chef_prefs where staff_id = v_me), true),
    'debts', case when v_staff then app.debts() else '{}' end
  );
end $$;

-- ---------- grants for the new functions ----------
grant execute on all functions in schema app to anon, authenticated;
revoke execute on function public.save_profile(jsonb), public.my_profile(), public.my_orders(int) from public, anon;
grant execute on function public.save_profile(jsonb), public.my_profile(), public.my_orders(int) to authenticated;
