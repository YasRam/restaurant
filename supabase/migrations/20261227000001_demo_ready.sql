-- Demo-ready: staff who sign in without a PIN, a rating page for guests, and a dashboard that counts
-- dishes and ratings when they happen (not only when the order closes).

-- ---------- sign-in without a PIN (never for the owner) ----------
alter table public.staff add column pin_required boolean not null default true;
alter table public.staff add constraint owner_needs_pin check (role <> 'owner' or pin_required);

create or replace view public.staff_public with (security_invoker = false) as
  select id, name_ar, name_en, role, photo_path, active, (pin_hash is null and pin_required) as needs_pin, pin_required
  from public.staff;
grant select on public.staff_public to anon, authenticated;

create or replace function public.staff_login(p_staff_id uuid, p_pin text) returns jsonb
language plpgsql security definer set search_path = public, app as $$
declare st public.staff;
begin
  if auth.uid() is null then raise exception 'sign_in_required'; end if;
  select * into st from public.staff where id = p_staff_id and active for update;
  if not found then raise exception 'staff_not_found'; end if;
  if not st.pin_required then
    perform app.sign_in_device(st.id);
    return jsonb_build_object('ok', true, 'staff_id', st.id, 'role', st.role);
  end if;
  if st.pin_hash is null then raise exception 'pin_not_set'; end if;
  if st.locked_until is not null and st.locked_until > now() then
    raise exception 'locked' using hint = to_char(st.locked_until, 'HH24:MI');
  end if;
  if st.pin_hash <> extensions.crypt(coalesce(p_pin, ''), st.pin_hash) then
    update public.staff set failed_attempts = failed_attempts + 1,
      locked_until = case when failed_attempts + 1 >= 5 then now() + interval '5 minutes' end
    where id = st.id;
    return jsonb_build_object('ok', false, 'attempts_left', greatest(0, 4 - st.failed_attempts));
  end if;
  update public.staff set failed_attempts = 0, locked_until = null where id = st.id;
  perform app.sign_in_device(st.id);
  return jsonb_build_object('ok', true, 'staff_id', st.id, 'role', st.role);
end $$;

create or replace function public.set_first_pin(p_staff_id uuid, p_pin text) returns jsonb
language plpgsql security definer set search_path = public, app as $$
declare st public.staff;
begin
  if auth.uid() is null then raise exception 'sign_in_required'; end if;
  select * into st from public.staff where id = p_staff_id and active for update;
  if not found then raise exception 'staff_not_found'; end if;
  if not st.pin_required then raise exception 'no_pin_needed'; end if;
  if st.pin_hash is not null then raise exception 'pin_already_set'; end if;
  if not app.pin_ok(st.role, coalesce(p_pin, '')) then raise exception '%', case when st.role = 'owner' then 'bad_owner_pin' else 'bad_pin' end; end if;
  update public.staff set pin_hash = extensions.crypt(p_pin, extensions.gen_salt('bf')), failed_attempts = 0, locked_until = null where id = st.id;
  perform app.sign_in_device(st.id);
  return jsonb_build_object('ok', true, 'staff_id', st.id, 'role', st.role);
end $$;

-- the owner switches "sign in without PIN" per person
create or replace function public.set_pin_required(p_staff_id uuid, p_required boolean) returns void
language plpgsql security definer set search_path = public, app as $$
declare me uuid := app.require_role('owner');
begin
  if not p_required and (select role from public.staff where id = p_staff_id) = 'owner' then raise exception 'owner_needs_pin'; end if;
  update public.staff set pin_required = p_required where id = p_staff_id;
  if not found then raise exception 'staff_not_found'; end if;
end $$;
grant execute on function public.set_pin_required(uuid, boolean) to authenticated;

-- ---------- the guest's rating page ----------
-- what this guest can rate: their dishes (all of them when the table pays together), the people who served
-- the order, the people they may still pick, and the stars they already gave
create or replace function public.rating_sheet(p_guest_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public, app as $$
declare g public.guests := app.guest_for_action(p_guest_id); s public.sessions;
        v_roles text[] := (select rate_roles from public.settings where id = 1);
begin
  select * into s from public.sessions where id = g.session_id;
  return jsonb_build_object(
    'session', jsonb_build_object('id', s.id, 'kind', s.kind, 'order_no', s.order_no, 'status', s.status,
      'table_label', (select label from public.dining_tables where id = s.table_id), 'opened_at', s.opened_at, 'closed_at', s.closed_at),
    'items', (select coalesce(jsonb_agg(distinct oi.item_id), '[]') from public.order_items oi
              where oi.session_id = s.id and oi.status <> 'cancelled'
                and (s.split_mode = 'together' or oi.guest_id = g.id
                     or exists (select 1 from public.order_item_shares sh where sh.order_item_id = oi.id and sh.guest_id = g.id))),
    'served_by', (select coalesce(jsonb_agg(distinct x), '[]') from (
        select chef_id as x from public.order_items where session_id = s.id
        union select served_by from public.order_items where session_id = s.id
        union select ordered_by_staff from public.order_items where session_id = s.id
        union select waiter_id from public.waiter_calls where session_id = s.id
        union select collected_by from public.payments where session_id = s.id
        union select s.rider_id) q
      where x is not null and exists (select 1 from public.staff st where st.id = x and st.role = any(v_roles))),
    'rate_roles', to_jsonb(v_roles),
    'food', (select coalesce(jsonb_object_agg(item_id, stars), '{}') from public.food_ratings where guest_id = g.id),
    'staff', (select coalesce(jsonb_object_agg(staff_id, stars), '{}') from public.staff_ratings where guest_id = g.id));
end $$;
grant execute on function public.rating_sheet(uuid) to authenticated;

-- ---------- owner dashboard: count when it happens ----------
create or replace function public.owner_stats(p_from timestamptz, p_to timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public, app as $$
declare me uuid := app.require_role('owner'); v_tz text := (select timezone from public.settings where id = 1);
begin
  return (
  with ss as (
    select s.*, extract(epoch from (s.closed_at - s.opened_at)) / 60 as minutes,
           (select count(*) from public.guests g where g.session_id = s.id) as n_guests
    from public.sessions s where s.status = 'closed' and s.closed_at >= p_from and s.closed_at < p_to
  ), oi as (  -- every dish ordered in the period, open orders included
    select o.* from public.order_items o where o.status <> 'cancelled' and o.created_at >= p_from and o.created_at < p_to
  ), fr as (select * from public.food_ratings where created_at >= p_from and created_at < p_to
  ), sr as (select * from public.staff_ratings where created_at >= p_from and created_at < p_to)
  select jsonb_build_object(
    'kpis', jsonb_build_object(
      'orders', (select count(*) from ss),
      'dine_guests', (select coalesce(sum(n_guests), 0) from ss where kind = 'dine'),
      'revenue', (select coalesce(sum(total), 0) from ss),
      'items', (select coalesce(sum(qty), 0) from oi),
      'avg_stay', (select coalesce(avg(minutes), 0) from ss where kind = 'dine'),
      'food_rating', (select avg(stars) from fr),
      'staff_rating', (select avg(stars) from sr),
      'food_ratings', (select count(*) from fr),
      'staff_ratings', (select count(*) from sr),
      'open_orders', (select count(*) from public.sessions where status = 'open'),
      'in_kitchen', (select count(*) from public.order_items o join public.sessions x on x.id = o.session_id
                     where x.status = 'open' and o.status in ('queued','cooking')),
      'calls', (select count(*) from public.waiter_calls where created_at >= p_from and created_at < p_to)),
    'channels', (select coalesce(jsonb_object_agg(kind, x), '{}') from (
        select kind, jsonb_build_object('orders', count(*), 'revenue', coalesce(sum(total), 0), 'avg_minutes', coalesce(avg(minutes), 0)) as x
        from ss group by kind) c),
    'tables', (select coalesce(jsonb_agg(x order by (x->>'label')::int), '[]') from (
        select jsonb_build_object('table_id', t.id, 'label', t.label, 'area_ar', t.area_ar, 'area_en', t.area_en,
          'visits', count(ss.id), 'avg_guests', coalesce(avg(ss.n_guests), 0), 'avg_stay', coalesce(avg(ss.minutes), 0),
          'revenue', coalesce(sum(ss.total), 0)) as x
        from public.dining_tables t left join ss on ss.table_id = t.id where t.active group by t.id) tt),
    'hours', (select coalesce(jsonb_object_agg(h, x), '{}') from (
        select extract(hour from opened_at at time zone v_tz)::int as h,
               jsonb_build_object('orders', count(*), 'people', sum(case when kind = 'dine' then n_guests else 1 end)) as x
        from ss group by 1) hh),
    'items', (select coalesce(jsonb_agg(x), '[]') from (
        select jsonb_build_object('item_id', m.id,
          'qty', (select coalesce(sum(qty), 0) from oi where oi.item_id = m.id),
          'revenue', (select coalesce(sum(qty * unit_price), 0) from oi where oi.item_id = m.id),
          'rating', (select avg(stars) from fr where fr.item_id = m.id),
          'ratings', (select count(*) from fr where fr.item_id = m.id)) as x
        from public.menu_items m) ii),
    'staff', (select coalesce(jsonb_object_agg(staff_id, x), '{}') from (
        select sr.staff_id, jsonb_build_object('rating', avg(stars), 'ratings', count(*)) as x from sr group by sr.staff_id) st),
    'recent_ratings', (select coalesce(jsonb_agg(x order by x->>'at' desc), '[]') from (
        select jsonb_build_object('at', created_at, 'kind', 'food', 'target', item_id, 'stars', stars) as x from fr
        union all
        select jsonb_build_object('at', created_at, 'kind', 'staff', 'target', staff_id, 'stars', stars) from sr
        order by 1 desc limit 12) rr),
    'settlements', (select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc), '[]') from (
        select * from public.settlements order by created_at desc limit 10) x)
  ));
end $$;

-- ---------- the waiter manages the table: guests and splitting the check ----------
create or replace function public.staff_add_guest(p_session_id uuid, p_name text) returns uuid
language plpgsql security definer set search_path = public, app as $$
declare me uuid := app.require_role('waiter','cashier','owner'); s public.sessions := app.open_session(p_session_id); v uuid;
begin
  if s.kind <> 'dine' then raise exception 'bad_kind'; end if;
  insert into public.guests(session_id, name, added_by)
  values (s.id, coalesce(nullif(left(btrim(p_name), 40), ''), 'ضيف'), me) returning id into v;
  return v;
end $$;

-- a guest with nothing ordered and nothing paid can leave the table (never the last one)
create or replace function public.staff_remove_guest(p_guest_id uuid) returns void
language plpgsql security definer set search_path = public, app as $$
declare me uuid := app.require_role('waiter','cashier','owner'); g public.guests; s public.sessions;
begin
  select * into g from public.guests where id = p_guest_id;
  if not found then raise exception 'guest_not_found'; end if;
  s := app.open_session(g.session_id);
  if (select count(*) from public.guests where session_id = s.id) <= 1 then raise exception 'last_guest'; end if;
  if exists (select 1 from public.order_items where guest_id = g.id and status <> 'cancelled')
     or exists (select 1 from public.order_item_shares sh join public.order_items oi on oi.id = sh.order_item_id
                where sh.guest_id = g.id and oi.status <> 'cancelled')
     or exists (select 1 from public.payments where guest_id = g.id) then raise exception 'guest_has_orders'; end if;
  delete from public.order_item_shares where guest_id = g.id;
  delete from public.guests where id = g.id;
end $$;

-- split the check into any number of equal parts, whatever the number of guests
alter table public.sessions add column split_parts int check (split_parts between 2 and 30),
                            add column parts_paid int[] not null default '{}';

create or replace function app.part_due(s public.sessions) returns numeric
language plpgsql stable security definer set search_path = public, app as $$
declare v_left numeric := (app.bill(s.id)->>'total')::numeric - app.paid_total(s.id);
        v_open int := s.split_parts - coalesce(array_length(s.parts_paid, 1), 0);
begin
  if v_open <= 0 then return 0; end if;
  return greatest(0, round(v_left / v_open, 2));
end $$;

create or replace function public.set_split_parts(p_session_id uuid, p_parts int) returns void
language plpgsql security definer set search_path = public, app as $$
declare me uuid := app.require_role('waiter','cashier','owner'); s public.sessions := app.open_session(p_session_id);
begin
  if s.kind <> 'dine' then raise exception 'bad_kind'; end if;
  if p_parts is null then
    if coalesce(array_length(s.parts_paid, 1), 0) > 0 then raise exception 'payment_started'; end if;
    update public.sessions set split_parts = null where id = s.id;
    return;
  end if;
  if p_parts < 2 or p_parts > 30 then raise exception 'bad_parts'; end if;
  if s.split_parts is null and exists (select 1 from public.payments where session_id = s.id and status = 'paid') then raise exception 'payment_started'; end if;
  if p_parts <= coalesce(array_length(s.parts_paid, 1), 0) then raise exception 'bad_parts'; end if;
  update public.sessions set split_mode = 'together', split_parts = p_parts where id = s.id;
end $$;

-- cash for one part; the last open part takes whatever is left so the total is exact
create or replace function public.collect_part(p_session_id uuid, p_part int) returns numeric
language plpgsql security definer set search_path = public, app as $$
declare s public.sessions := app.open_session(p_session_id); me uuid := app.assert_can_collect(s); v_amt numeric; v_open int;
begin
  if s.split_parts is null then raise exception 'not_split'; end if;
  if p_part < 1 or p_part > s.split_parts then raise exception 'bad_parts'; end if;
  if p_part = any(s.parts_paid) then raise exception 'already_paid'; end if;
  v_open := s.split_parts - coalesce(array_length(s.parts_paid, 1), 0);
  v_amt := case when v_open = 1 then greatest(0, round((app.bill(s.id)->>'total')::numeric - app.paid_total(s.id), 2)) else app.part_due(s) end;
  if v_amt <= 0 then raise exception 'nothing_to_pay'; end if;
  delete from public.payments where session_id = s.id and status = 'pending';
  insert into public.payments(session_id, guest_id, amount, method, status, collected_by, paid_at)
  values (s.id, null, v_amt, 'cash', 'paid', me, now());
  update public.sessions set parts_paid = parts_paid || p_part where id = s.id;
  perform app.auto_close(s.id);
  return v_amt;
end $$;

-- switching back to "one bill" or "each" ends the parts split
create or replace function public.set_bill_options(p_session_id uuid, p_split_mode text, p_tax_split text) returns void
language plpgsql security definer set search_path = public, app as $$
declare s public.sessions := app.open_session(p_session_id);
begin
  if not (app.is_staff() or p_session_id in (select app.my_session_ids())) then raise exception 'not_allowed'; end if;
  if p_split_mode not in ('together','each') or p_tax_split not in ('by_order','equal') then raise exception 'bad_option'; end if;
  if exists (select 1 from public.payments where session_id = s.id) then raise exception 'payment_started'; end if;
  update public.sessions set split_mode = case when kind = 'dine' then p_split_mode else 'together' end, tax_split = p_tax_split, split_parts = null
  where id = s.id;
end $$;

grant execute on function public.staff_add_guest(uuid, text), public.staff_remove_guest(uuid),
  public.set_split_parts(uuid, int), public.collect_part(uuid, int) to authenticated;
