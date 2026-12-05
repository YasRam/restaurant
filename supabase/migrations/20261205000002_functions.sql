-- Sofra: business logic.
-- Every write goes through one of these functions; tables have no write policies.

-- =====================================================================
-- identity helpers
-- =====================================================================

-- the device's staff login (null for customers or when expired)
create or replace function app.login() returns public.device_logins
language sql stable security definer set search_path = public, app as $$
  select d.* from public.device_logins d
  join public.staff s on s.id = d.staff_id and s.active
  where d.user_id = auth.uid() and d.expires_at > now()
$$;

create or replace function app.real_staff_id() returns uuid
language sql stable security definer set search_path = public, app as $$
  select (app.login()).staff_id
$$;

create or replace function app.real_role() returns text
language sql stable security definer set search_path = public, app as $$
  select role from public.staff where id = app.real_staff_id()
$$;

-- owners and supervisors can view and act as anyone
create or replace function app.can_impersonate() returns boolean
language sql stable security definer set search_path = public, app as $$
  select coalesce(app.real_role() in ('owner','supervisor'), false)
$$;

-- the staff member this device is acting as right now
create or replace function app.staff_id() returns uuid
language sql stable security definer set search_path = public, app as $$
  select case when app.can_impersonate() and (app.login()).acting_staff_id is not null
              then (app.login()).acting_staff_id
              else app.real_staff_id() end
$$;

create or replace function app.role() returns text
language sql stable security definer set search_path = public, app as $$
  select role from public.staff where id = app.staff_id()
$$;

create or replace function app.is_staff() returns boolean
language sql stable security definer set search_path = public, app as $$
  select app.real_staff_id() is not null
$$;

create or replace function app.require_role(variadic p_roles text[]) returns uuid
language plpgsql stable security definer set search_path = public, app as $$
declare v_role text := app.role();
begin
  if v_role is null or not (v_role = any(p_roles)) then
    raise exception 'not_allowed' using hint = 'role ' || coalesce(v_role,'guest') || ' cannot do this';
  end if;
  return app.staff_id();
end $$;

-- sessions this device belongs to as a customer
create or replace function app.my_session_ids() returns setof uuid
language sql stable security definer set search_path = public, app as $$
  select distinct session_id from public.guests where user_id = auth.uid() and auth.uid() is not null
$$;

create or replace function app.can_see_session(p_session uuid) returns boolean
language sql stable security definer set search_path = public, app as $$
  select app.is_staff() or p_session in (select app.my_session_ids())
$$;

-- returns the guest row if this device may act as that guest
create or replace function app.guest_for_action(p_guest uuid) returns public.guests
language plpgsql stable security definer set search_path = public, app as $$
declare g public.guests;
begin
  select * into g from public.guests where id = p_guest;
  if not found then raise exception 'guest_not_found'; end if;
  if not (coalesce(g.user_id = auth.uid(), false) or app.can_impersonate() or coalesce(app.role() in ('waiter','owner'), false)) then
    raise exception 'not_allowed';
  end if;
  return g;
end $$;

create or replace function app.open_session(p_session uuid) returns public.sessions
language plpgsql stable security definer set search_path = public, app as $$
declare s public.sessions;
begin
  select * into s from public.sessions where id = p_session;
  if not found then raise exception 'session_not_found'; end if;
  if s.status <> 'open' then raise exception 'session_closed'; end if;
  return s;
end $$;

-- =====================================================================
-- money
-- =====================================================================

-- the authoritative bill of a session
create or replace function app.bill(p_session uuid) returns jsonb
language plpgsql stable security definer set search_path = public, app as $$
declare
  s public.sessions; st public.settings;
  v_sub numeric := 0; v_vat numeric := 0; v_svc numeric := 0; v_fee numeric := 0; v_extra numeric;
  v_guests jsonb := '{}'; g record; v_n int; v_share numeric;
begin
  select * into s from public.sessions where id = p_session;
  select * into st from public.settings where id = 1;

  select coalesce(sum(oi.unit_price * oi.qty), 0), coalesce(sum(oi.unit_price * oi.qty * oi.vat_pct / 100), 0)
    into v_sub, v_vat
  from public.order_items oi where oi.session_id = p_session and oi.status <> 'cancelled';

  if s.kind = 'dine' then v_svc := v_sub * st.service_pct / 100; end if;
  if s.kind = 'delivery' and v_sub > 0 then select fee into v_fee from public.zones where id = s.zone_id; end if;
  v_extra := v_vat + v_svc + coalesce(v_fee, 0);

  select count(*) into v_n from public.guests where session_id = p_session;
  for g in
    with lines as (
      select oi.id, oi.unit_price * oi.qty as amt, oi.guest_id from public.order_items oi
      where oi.session_id = p_session and oi.status <> 'cancelled'
    ), payers as (
      select l.id, l.amt, p.guest_id from lines l
      cross join lateral (select l.guest_id union select sh.guest_id from public.order_item_shares sh where sh.order_item_id = l.id) p(guest_id)
    ), parts as (
      select guest_id, amt / count(*) over (partition by id) as part from payers
    )
    select gu.id, coalesce((select sum(part) from parts where parts.guest_id = gu.id), 0) as sub
    from public.guests gu where gu.session_id = p_session
  loop
    v_share := case when s.tax_split = 'equal' then g.sub + v_extra / greatest(v_n, 1)
                    when v_sub > 0 then g.sub + v_extra * g.sub / v_sub else 0 end;
    v_guests := v_guests || jsonb_build_object(g.id::text, jsonb_build_object('sub', round(g.sub, 2), 'share', round(v_share, 2)));
  end loop;

  return jsonb_build_object(
    'subtotal', round(v_sub, 2), 'vat', round(v_vat, 2), 'service', round(v_svc, 2),
    'fee', round(coalesce(v_fee, 0), 2), 'total', round(v_sub + v_extra, 2), 'guests', v_guests);
end $$;

create or replace function app.is_paid(p_session uuid, p_guest uuid) returns boolean
language sql stable security definer set search_path = public, app as $$
  select exists (select 1 from public.payments where session_id = p_session and status = 'paid'
                 and (guest_id is null or guest_id = p_guest))
$$;

create or replace function app.fully_paid(p_session uuid) returns boolean
language plpgsql stable security definer set search_path = public, app as $$
declare b jsonb := app.bill(p_session); k text;
begin
  if (b->>'total')::numeric <= 0 then return false; end if;
  if exists (select 1 from public.payments where session_id = p_session and guest_id is null and status = 'paid') then return true; end if;
  for k in select jsonb_object_keys(b->'guests') loop
    if (b->'guests'->k->>'share')::numeric > 0.009 and not app.is_paid(p_session, k::uuid) then return false; end if;
  end loop;
  return true;
end $$;

-- =====================================================================
-- customers
-- =====================================================================

create or replace function public.table_info(p_code text) returns jsonb
language plpgsql stable security definer set search_path = public, app as $$
declare t public.dining_tables; s public.sessions;
begin
  select * into t from public.dining_tables where code = p_code and active;
  if not found then raise exception 'table_not_found'; end if;
  select * into s from public.sessions where table_id = t.id and status = 'open' and kind = 'dine';
  return jsonb_build_object(
    'table_id', t.id, 'label', t.label, 'seats', t.seats, 'area_ar', t.area_ar, 'area_en', t.area_en,
    'max_devices', (select max_devices from public.settings where id = 1),
    'session_id', s.id,
    'guests', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'mine', user_id = auth.uid()) order by created_at)
                        from public.guests where session_id = s.id), '[]'),
    'devices', (select count(*) from public.guests where session_id = s.id and user_id is not null));
end $$;

create or replace function public.join_table(p_code text, p_name text) returns jsonb
language plpgsql security definer set search_path = public, app as $$
declare t public.dining_tables; s public.sessions; g public.guests; v_max int; v_name text := btrim(p_name);
begin
  if auth.uid() is null then raise exception 'sign_in_required'; end if;
  if v_name is null or length(v_name) = 0 or length(v_name) > 40 then raise exception 'bad_name'; end if;
  select * into t from public.dining_tables where code = p_code and active;
  if not found then raise exception 'table_not_found'; end if;

  perform pg_advisory_xact_lock(t.id);
  select * into s from public.sessions where table_id = t.id and status = 'open' and kind = 'dine';
  if not found then
    insert into public.sessions(kind, table_id) values ('dine', t.id) returning * into s;
  end if;

  select * into g from public.guests where session_id = s.id and user_id = auth.uid() limit 1;
  if found then return jsonb_build_object('session_id', s.id, 'guest_id', g.id); end if;

  select max_devices into v_max from public.settings where id = 1;
  if (select count(*) from public.guests where session_id = s.id and user_id is not null) >= v_max
     and not app.can_impersonate() then
    raise exception 'table_full';
  end if;
  insert into public.guests(session_id, name, user_id) values (s.id, v_name, auth.uid()) returning * into g;
  return jsonb_build_object('session_id', s.id, 'guest_id', g.id);
end $$;

create or replace function public.start_order(p_kind text, p_name text, p_phone text, p_address text default null,
                                              p_zone_id int default null, p_pickup_offset int default 0) returns jsonb
language plpgsql security definer set search_path = public, app as $$
declare s public.sessions; g public.guests; v_name text := btrim(p_name); v_phone text := btrim(p_phone);
begin
  if auth.uid() is null then raise exception 'sign_in_required'; end if;
  if p_kind not in ('takeaway','delivery') then raise exception 'bad_kind'; end if;
  if v_name is null or length(v_name) = 0 or length(v_name) > 40 then raise exception 'bad_name'; end if;
  if v_phone is null or length(regexp_replace(v_phone, '\D', '', 'g')) < 8 then raise exception 'bad_phone'; end if;
  if p_kind = 'delivery' then
    if p_address is null or length(btrim(p_address)) < 5 then raise exception 'bad_address'; end if;
    if not exists (select 1 from public.zones where id = p_zone_id and active) then raise exception 'bad_zone'; end if;
  end if;
  insert into public.sessions(kind, split_mode, customer_name, customer_phone, address, zone_id, pickup_offset)
  values (p_kind, 'together', v_name, v_phone,
          case when p_kind = 'delivery' then btrim(p_address) end,
          case when p_kind = 'delivery' then p_zone_id end,
          greatest(0, least(coalesce(p_pickup_offset, 0), 240)))
  returning * into s;
  insert into public.guests(session_id, name, user_id) values (s.id, v_name, auth.uid()) returning * into g;
  return jsonb_build_object('session_id', s.id, 'guest_id', g.id, 'order_no', s.order_no);
end $$;

-- shared by customers and waiters
create or replace function app.insert_items(s public.sessions, p_guest uuid, p_items jsonb, p_mode text, p_staff uuid)
returns int language plpgsql security definer set search_path = public, app as $$
declare
  it jsonb; m public.menu_items; v_mods int[]; v_rm int[]; v_price numeric; v_oi uuid; v_course int;
  v_vat numeric; v_n int := 0; sh text; v_mode text := case when s.kind = 'dine' and p_mode = 'courses' then 'courses' else 'together' end;
begin
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'empty_order'; end if;
  if jsonb_array_length(p_items) > 40 then raise exception 'order_too_large'; end if;
  select vat_pct into v_vat from public.settings where id = 1;

  for it in select * from jsonb_array_elements(p_items) loop
    select * into m from public.menu_items where id = (it->>'item_id')::uuid;
    if not found or not m.active then raise exception 'item_not_found'; end if;
    if not m.available then raise exception 'item_sold_out' using hint = m.name_en; end if;

    select coalesce(array_agg(x::int), '{}') into v_mods from jsonb_array_elements_text(coalesce(it->'modifier_ids','[]')) x;
    select coalesce(array_agg(x::int), '{}') into v_rm   from jsonb_array_elements_text(coalesce(it->'removed_ids','[]')) x;

    if exists (select 1 from unnest(v_mods) mid where not exists
               (select 1 from public.item_modifiers im where im.id = mid and im.item_id = m.id and im.active)) then
      raise exception 'bad_modifier';
    end if;
    if exists (select 1 from unnest(v_rm) rid where not exists
               (select 1 from public.item_ingredients ii where ii.id = rid and ii.item_id = m.id and not ii.is_core)) then
      raise exception 'cannot_remove_core_ingredient';
    end if;

    select m.price + coalesce(sum(price), 0) into v_price from public.item_modifiers where id = any(v_mods);
    v_course := coalesce((it->>'course')::int, (select course from public.categories where id = m.category_id), 3);

    insert into public.order_items(session_id, guest_id, item_id, qty, unit_price, vat_pct, modifier_ids, removed_ids,
                                   note, course, course_mode, ordered_by_staff, auto_stages)
    values (s.id, p_guest, m.id, greatest(1, least(coalesce((it->>'qty')::int, 1), 50)), v_price, coalesce(m.vat_pct, v_vat),
            v_mods, v_rm, nullif(left(btrim(coalesce(it->>'note','')), 120), ''),
            greatest(1, least(v_course, 4)), v_mode, p_staff, true)
    returning id into v_oi;

    for sh in select * from jsonb_array_elements_text(coalesce(it->'share_with','[]')) loop
      if sh::uuid <> p_guest and exists (select 1 from public.guests where id = sh::uuid and session_id = s.id) then
        insert into public.order_item_shares values (v_oi, sh::uuid) on conflict do nothing;
      end if;
    end loop;
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

create or replace function public.place_order(p_guest_id uuid, p_items jsonb, p_course_mode text default 'together') returns int
language plpgsql security definer set search_path = public, app as $$
declare g public.guests := app.guest_for_action(p_guest_id); s public.sessions := app.open_session(g.session_id);
begin
  return app.insert_items(s, g.id, p_items, p_course_mode, case when g.user_id = auth.uid() then null else app.staff_id() end);
end $$;

create or replace function public.call_waiter(p_guest_id uuid, p_reason text) returns uuid
language plpgsql security definer set search_path = public, app as $$
declare g public.guests := app.guest_for_action(p_guest_id); s public.sessions := app.open_session(g.session_id); v uuid;
begin
  if s.kind <> 'dine' then raise exception 'dine_only'; end if;
  if p_reason not in ('help','order','water','bill') then raise exception 'bad_reason'; end if;
  select id into v from public.waiter_calls where session_id = s.id and reason = p_reason and status = 'open';
  if found then return v; end if;
  if p_reason = 'bill' then update public.sessions set bill_requested = true where id = s.id; end if;
  insert into public.waiter_calls(session_id, guest_id, reason) values (s.id, g.id, p_reason) returning id into v;
  return v;
end $$;

create or replace function public.answer_message(p_guest_id uuid, p_message_id uuid, p_answer int) returns void
language plpgsql security definer set search_path = public, app as $$
declare g public.guests := app.guest_for_action(p_guest_id); km public.kitchen_messages;
begin
  select * into km from public.kitchen_messages where id = p_message_id and session_id = g.session_id;
  if not found then raise exception 'message_not_found'; end if;
  if p_answer < 0 or p_answer >= jsonb_array_length(km.options) then raise exception 'bad_answer'; end if;
  update public.kitchen_messages set answer = p_answer, answered_at = now() where id = km.id and answer is null;
end $$;

create or replace function public.set_bill_options(p_session_id uuid, p_split_mode text, p_tax_split text) returns void
language plpgsql security definer set search_path = public, app as $$
declare s public.sessions := app.open_session(p_session_id);
begin
  if not (app.is_staff() or p_session_id in (select app.my_session_ids())) then raise exception 'not_allowed'; end if;
  if p_split_mode not in ('together','each') or p_tax_split not in ('by_order','equal') then raise exception 'bad_option'; end if;
  if exists (select 1 from public.payments where session_id = s.id) then raise exception 'payment_started'; end if;
  update public.sessions set split_mode = case when kind = 'dine' then p_split_mode else 'together' end, tax_split = p_tax_split
  where id = s.id;
end $$;

-- the amount a guest (or the whole table) owes right now
create or replace function app.amount_due(s public.sessions, p_guest uuid, p_whole boolean) returns numeric
language plpgsql stable security definer set search_path = public, app as $$
declare b jsonb := app.bill(s.id); v_paid numeric;
begin
  if p_whole or s.split_mode = 'together' then
    select coalesce(sum(amount), 0) into v_paid from public.payments where session_id = s.id and status = 'paid';
    return greatest(0, (b->>'total')::numeric - v_paid);
  end if;
  return coalesce((b->'guests'->p_guest::text->>'share')::numeric, 0);
end $$;

create or replace function public.pay_online_demo(p_guest_id uuid, p_whole boolean default false) returns numeric
language plpgsql security definer set search_path = public, app as $$
declare g public.guests := app.guest_for_action(p_guest_id); s public.sessions := app.open_session(g.session_id);
        v_whole boolean := p_whole or s.split_mode = 'together'; v_amt numeric;
begin
  if (v_whole and app.fully_paid(s.id)) or (not v_whole and app.is_paid(s.id, g.id)) then raise exception 'already_paid'; end if;
  delete from public.payments where session_id = s.id and status = 'pending'
    and (guest_id is null or (not v_whole and guest_id = g.id) or v_whole);
  v_amt := app.amount_due(s, g.id, v_whole);
  if v_amt <= 0 then raise exception 'nothing_to_pay'; end if;
  insert into public.payments(session_id, guest_id, amount, method, status, provider, paid_at)
  values (s.id, case when v_whole then null else g.id end, v_amt, 'online', 'paid', 'demo', now());
  return v_amt;
end $$;

create or replace function public.request_cash(p_guest_id uuid, p_whole boolean default false) returns numeric
language plpgsql security definer set search_path = public, app as $$
declare g public.guests := app.guest_for_action(p_guest_id); s public.sessions := app.open_session(g.session_id);
        v_whole boolean := p_whole or s.split_mode = 'together'; v_amt numeric;
begin
  if (v_whole and app.fully_paid(s.id)) or (not v_whole and app.is_paid(s.id, g.id)) then raise exception 'already_paid'; end if;
  v_amt := app.amount_due(s, g.id, v_whole);
  if v_amt <= 0 then raise exception 'nothing_to_pay'; end if;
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

create or replace function public.rate(p_guest_id uuid, p_food jsonb, p_staff jsonb) returns void
language plpgsql security definer set search_path = public, app as $$
declare g public.guests := app.guest_for_action(p_guest_id); k text;
begin
  for k in select jsonb_object_keys(coalesce(p_food, '{}')) loop
    if exists (select 1 from public.order_items where session_id = g.session_id and item_id = k::uuid) then
      insert into public.food_ratings(session_id, guest_id, item_id, stars)
      values (g.session_id, g.id, k::uuid, greatest(1, least((p_food->>k)::int, 5)))
      on conflict (guest_id, item_id) do update set stars = excluded.stars;
    end if;
  end loop;
  for k in select jsonb_object_keys(coalesce(p_staff, '{}')) loop
    if exists (select 1 from public.staff where id = k::uuid and role in ('chef','waiter','driver')) then
      insert into public.staff_ratings(session_id, guest_id, staff_id, stars)
      values (g.session_id, g.id, k::uuid, greatest(1, least((p_staff->>k)::int, 5)))
      on conflict (guest_id, staff_id) do update set stars = excluded.stars;
    end if;
  end loop;
end $$;

-- =====================================================================
-- staff sign-in and the supervisor's "view as"
-- =====================================================================

create or replace function public.staff_login(p_staff_id uuid, p_pin text) returns jsonb
language plpgsql security definer set search_path = public, app as $$
declare st public.staff;
begin
  if auth.uid() is null then raise exception 'sign_in_required'; end if;
  select * into st from public.staff where id = p_staff_id and active for update;
  if not found then raise exception 'staff_not_found'; end if;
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
  insert into public.device_logins(user_id, staff_id) values (auth.uid(), st.id)
  on conflict (user_id) do update set staff_id = excluded.staff_id, acting_staff_id = null,
    created_at = now(), expires_at = now() + interval '14 hours';
  return jsonb_build_object('ok', true, 'staff_id', st.id, 'role', st.role);
end $$;

create or replace function public.staff_logout() returns void
language sql security definer set search_path = public, app as $$
  delete from public.device_logins where user_id = auth.uid();
$$;

create or replace function public.act_as(p_staff_id uuid) returns void
language plpgsql security definer set search_path = public, app as $$
begin
  if not app.can_impersonate() then raise exception 'not_allowed'; end if;
  if p_staff_id is not null and not exists (select 1 from public.staff where id = p_staff_id and active) then
    raise exception 'staff_not_found';
  end if;
  update public.device_logins set acting_staff_id = p_staff_id where user_id = auth.uid();
end $$;

-- =====================================================================
-- kitchen
-- =====================================================================

create or replace function public.set_auto_stages(p_on boolean) returns void
language plpgsql security definer set search_path = public, app as $$
declare me uuid := app.require_role('chef','owner');
begin
  insert into public.chef_prefs values (me, p_on) on conflict (staff_id) do update set auto_stages = p_on;
  -- items already on this chef's station follow the new setting; keep elapsed time sane
  update public.order_items oi set auto_stages = p_on,
    stage_started_at = case when p_on and not oi.auto_stages then greatest(oi.stage_started_at,
        now() - make_interval(mins => (select minutes from public.item_stages st where st.item_id = oi.item_id order by sort, id offset oi.stage_index limit 1)))
      else oi.stage_started_at end
  where chef_id = me and status = 'cooking';
end $$;

create or replace function public.accept_item(p_id uuid) returns void
language plpgsql security definer set search_path = public, app as $$
declare me uuid := app.require_role('chef','owner');
begin
  update public.order_items set status = 'cooking', chef_id = me, accepted_at = now(), stage_index = 0, stage_started_at = now(),
    auto_stages = coalesce((select auto_stages from public.chef_prefs where staff_id = me), true)
  where id = p_id and status = 'queued';
  if not found then raise exception 'already_taken'; end if;
end $$;

create or replace function public.next_stage(p_id uuid) returns void
language plpgsql security definer set search_path = public, app as $$
declare me uuid := app.require_role('chef','owner'); oi public.order_items; n int;
begin
  select * into oi from public.order_items where id = p_id and status = 'cooking' for update;
  if not found then raise exception 'not_cooking'; end if;
  select count(*) into n from public.item_stages where item_id = oi.item_id;
  if oi.stage_index + 1 < n then
    update public.order_items set stage_index = stage_index + 1, stage_started_at = now() where id = p_id;
  else
    update public.order_items set status = 'ready', ready_at = now() where id = p_id;
  end if;
end $$;

create or replace function public.finish_item(p_id uuid) returns void
language plpgsql security definer set search_path = public, app as $$
declare me uuid := app.require_role('chef','owner');
begin
  update public.order_items set status = 'ready', ready_at = now() where id = p_id and status in ('queued','cooking');
  if not found then raise exception 'not_cooking'; end if;
end $$;

create or replace function public.send_message(p_item_id uuid, p_body text, p_options jsonb) returns uuid
language plpgsql security definer set search_path = public, app as $$
declare me uuid := app.require_role('chef','owner'); oi public.order_items; v uuid;
begin
  select * into oi from public.order_items where id = p_item_id;
  if not found then raise exception 'item_not_found'; end if;
  if jsonb_typeof(p_options) <> 'array' or jsonb_array_length(p_options) not between 1 and 4 then raise exception 'bad_options'; end if;
  insert into public.kitchen_messages(order_item_id, session_id, chef_id, body, options)
  values (oi.id, oi.session_id, me, left(btrim(p_body), 200), p_options) returning id into v;
  return v;
end $$;

-- moves auto-staged items forward by the clock; safe to call from anywhere, any time
create or replace function public.advance_auto_items() returns int
language plpgsql security definer set search_path = public, app as $$
declare oi record; st record; v_at timestamptz; v_idx int; v_n int := 0; v_done boolean;
begin
  for oi in select * from public.order_items where status = 'cooking' and auto_stages for update skip locked loop
    v_at := oi.stage_started_at; v_idx := oi.stage_index; v_done := false;
    for st in select minutes, row_number() over (order by sort, id) - 1 as idx
              from public.item_stages where item_id = oi.item_id order by sort, id offset oi.stage_index loop
      exit when v_at + make_interval(mins => st.minutes) > now();
      v_at := v_at + make_interval(mins => st.minutes);
      v_idx := st.idx + 1;
    end loop;
    if v_idx >= (select count(*) from public.item_stages where item_id = oi.item_id) then v_done := true; end if;
    if v_done then
      update public.order_items set status = 'ready', ready_at = v_at where id = oi.id;
      v_n := v_n + 1;
    elsif v_idx <> oi.stage_index then
      update public.order_items set stage_index = v_idx, stage_started_at = v_at where id = oi.id;
      v_n := v_n + 1;
    end if;
  end loop;
  return v_n;
end $$;

-- =====================================================================
-- floor (waiter)
-- =====================================================================

create or replace function public.ack_call(p_id uuid) returns void
language plpgsql security definer set search_path = public, app as $$
declare me uuid := app.require_role('waiter','owner');
begin
  update public.waiter_calls set status = 'ack', waiter_id = me, acked_at = now() where id = p_id and status = 'open';
end $$;

create or replace function public.done_call(p_id uuid) returns void
language plpgsql security definer set search_path = public, app as $$
declare me uuid := app.require_role('waiter','owner');
begin
  update public.waiter_calls set status = 'done', waiter_id = coalesce(waiter_id, me), done_at = now() where id = p_id and status <> 'done';
end $$;

create or replace function public.serve_item(p_id uuid) returns void
language plpgsql security definer set search_path = public, app as $$
declare me uuid := app.require_role('waiter','owner');
begin
  update public.order_items set status = 'served' where id = p_id and status = 'ready';
end $$;

create or replace function public.open_walkin(p_table_id int) returns uuid
language plpgsql security definer set search_path = public, app as $$
declare me uuid := app.require_role('waiter','owner'); v uuid;
begin
  perform pg_advisory_xact_lock(p_table_id);
  select id into v from public.sessions where table_id = p_table_id and status = 'open' and kind = 'dine';
  if found then return v; end if;
  insert into public.sessions(kind, table_id) values ('dine', p_table_id) returning id into v;
  insert into public.guests(session_id, name, added_by) values (v, 'ضيف', me);
  return v;
end $$;

create or replace function public.waiter_order(p_session_id uuid, p_guest_id uuid, p_new_guest text, p_items jsonb) returns int
language plpgsql security definer set search_path = public, app as $$
declare me uuid := app.require_role('waiter','owner'); s public.sessions := app.open_session(p_session_id); v_g uuid;
begin
  if p_guest_id is not null then
    select id into v_g from public.guests where id = p_guest_id and session_id = s.id;
    if not found then raise exception 'guest_not_found'; end if;
  else
    insert into public.guests(session_id, name, added_by)
    values (s.id, coalesce(nullif(left(btrim(p_new_guest), 40), ''), 'ضيف'), me) returning id into v_g;
  end if;
  return app.insert_items(s, v_g, p_items, 'together', me);
end $$;

-- staff collects cash for one guest's share, or for the whole remaining bill (p_guest_id null)
create or replace function public.collect_cash(p_session_id uuid, p_guest_id uuid default null) returns numeric
language plpgsql security definer set search_path = public, app as $$
declare me uuid := app.require_role('waiter','driver','owner'); s public.sessions := app.open_session(p_session_id);
        v_whole boolean := p_guest_id is null or s.split_mode = 'together'; v_amt numeric;
begin
  if s.kind = 'delivery' and app.role() = 'driver' and s.rider_id is distinct from me then raise exception 'not_your_delivery'; end if;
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
declare me uuid := app.require_role('waiter','driver','owner'); s public.sessions := app.open_session(p_session_id);
begin
  if s.kind = 'delivery' and app.role() = 'waiter' then raise exception 'not_allowed'; end if;
  if s.kind = 'delivery' and app.role() = 'driver' and s.rider_id is distinct from me then raise exception 'not_your_delivery'; end if;
  if s.kind <> 'delivery' and app.role() = 'driver' then raise exception 'not_allowed'; end if;
  if not app.fully_paid(s.id) then raise exception 'unpaid_balance'; end if;
  update public.order_items set status = 'served' where session_id = s.id and status = 'ready';
  update public.waiter_calls set status = 'done', done_at = now() where session_id = s.id and status <> 'done';
  update public.sessions set status = 'closed', closed_at = now(), closed_by = me,
    subtotal = (app.bill(s.id)->>'subtotal')::numeric, total = (app.bill(s.id)->>'total')::numeric
  where id = s.id;
end $$;

-- takeaway handed over at the counter / delivery handed to the customer: collect what is left, then close
create or replace function public.handover(p_session_id uuid) returns numeric
language plpgsql security definer set search_path = public, app as $$
declare s public.sessions := app.open_session(p_session_id); v_amt numeric := 0;
begin
  if s.kind = 'dine' then raise exception 'not_allowed'; end if;
  perform app.require_role(case when s.kind = 'delivery' then 'driver' else 'waiter' end, 'owner');
  if not app.fully_paid(s.id) then v_amt := public.collect_cash(s.id, null); end if;
  perform public.close_session(s.id);
  return v_amt;
end $$;

-- =====================================================================
-- delivery riders
-- =====================================================================

create or replace function public.rider_pickup(p_session_id uuid) returns void
language plpgsql security definer set search_path = public, app as $$
declare me uuid := app.require_role('driver','owner'); s public.sessions := app.open_session(p_session_id);
begin
  if s.kind <> 'delivery' then raise exception 'not_delivery'; end if;
  if s.rider_id is not null then raise exception 'already_out'; end if;
  if not exists (select 1 from public.order_items where session_id = s.id and status <> 'cancelled') or
     exists (select 1 from public.order_items where session_id = s.id and status in ('queued','cooking')) then
    raise exception 'not_ready';
  end if;
  update public.sessions set rider_id = me, out_at = now() where id = s.id;
  update public.order_items set status = 'served' where session_id = s.id and status = 'ready';
end $$;

-- =====================================================================
-- owner
-- =====================================================================

create or replace function public.update_settings(p jsonb) returns void
language plpgsql security definer set search_path = public, app as $$
declare me uuid := app.require_role('owner');
begin
  update public.settings set
    restaurant_name = coalesce(nullif(btrim(p->>'restaurant_name'), ''), restaurant_name),
    vat_pct = coalesce((p->>'vat_pct')::numeric, vat_pct),
    service_pct = coalesce((p->>'service_pct')::numeric, service_pct),
    max_devices = coalesce((p->>'max_devices')::int, max_devices),
    updated_at = now()
  where id = 1;
end $$;

create or replace function public.upsert_zone(p jsonb) returns int
language plpgsql security definer set search_path = public, app as $$
declare me uuid := app.require_role('owner'); v int := (p->>'id')::int;
begin
  if v is null then
    insert into public.zones(name_ar, name_en, fee, drive_min, sort, active)
    values (p->>'name_ar', coalesce(p->>'name_en', p->>'name_ar'), (p->>'fee')::numeric, coalesce((p->>'drive_min')::int, 15),
            coalesce((p->>'sort')::int, 0), coalesce((p->>'active')::boolean, true)) returning id into v;
  else
    update public.zones set name_ar = p->>'name_ar', name_en = coalesce(p->>'name_en', p->>'name_ar'), fee = (p->>'fee')::numeric,
      drive_min = coalesce((p->>'drive_min')::int, drive_min), sort = coalesce((p->>'sort')::int, sort),
      active = coalesce((p->>'active')::boolean, active) where id = v;
  end if;
  return v;
end $$;

create or replace function public.upsert_table(p jsonb) returns int
language plpgsql security definer set search_path = public, app as $$
declare me uuid := app.require_role('owner'); v int := (p->>'id')::int;
begin
  if v is null then
    insert into public.dining_tables(label, seats, area_ar, area_en)
    values ((p->>'label')::int, coalesce((p->>'seats')::int, 4), coalesce(p->>'area_ar', 'داخلي'), coalesce(p->>'area_en', 'Inside'))
    returning id into v;
  else
    update public.dining_tables set label = coalesce((p->>'label')::int, label), seats = coalesce((p->>'seats')::int, seats),
      area_ar = coalesce(p->>'area_ar', area_ar), area_en = coalesce(p->>'area_en', area_en),
      active = coalesce((p->>'active')::boolean, active) where id = v;
  end if;
  return v;
end $$;

create or replace function public.regenerate_table_code(p_table_id int) returns text
language plpgsql security definer set search_path = public, app as $$
declare me uuid := app.require_role('owner'); v text;
begin
  update public.dining_tables set code = encode(extensions.gen_random_bytes(6), 'hex') where id = p_table_id returning code into v;
  return v;
end $$;

create or replace function public.upsert_category(p jsonb) returns int
language plpgsql security definer set search_path = public, app as $$
declare me uuid := app.require_role('owner'); v int := (p->>'id')::int;
begin
  if v is null then
    insert into public.categories(name_ar, name_en, course, sort)
    values (p->>'name_ar', coalesce(p->>'name_en', p->>'name_ar'), coalesce((p->>'course')::int, 3), coalesce((p->>'sort')::int, 0))
    returning id into v;
  else
    update public.categories set name_ar = p->>'name_ar', name_en = coalesce(p->>'name_en', p->>'name_ar'),
      course = coalesce((p->>'course')::int, course), sort = coalesce((p->>'sort')::int, sort),
      active = coalesce((p->>'active')::boolean, active) where id = v;
  end if;
  return v;
end $$;

-- the whole dish in one call: fields, stages, ingredients, add-ons
create or replace function public.upsert_menu_item(p jsonb) returns uuid
language plpgsql security definer set search_path = public, app as $$
declare me uuid := app.require_role('owner'); v uuid := (p->>'id')::uuid; x jsonb; i int := 0; keep int[]; new_id int;
begin
  if coalesce(btrim(p->>'name_ar'), '') = '' then raise exception 'name_required'; end if;
  if (p->>'price')::numeric is null or (p->>'price')::numeric < 0 then raise exception 'bad_price'; end if;
  if jsonb_array_length(coalesce(p->'stages', '[]')) = 0 then raise exception 'stages_required'; end if;

  if v is null then
    insert into public.menu_items(category_id, name_ar, name_en, desc_ar, desc_en, price, vat_pct, photo_path, spin_paths, sort)
    values ((p->>'category_id')::int, btrim(p->>'name_ar'), coalesce(nullif(btrim(p->>'name_en'), ''), btrim(p->>'name_ar')),
            p->>'desc_ar', p->>'desc_en', (p->>'price')::numeric, (p->>'vat_pct')::numeric, p->>'photo_path',
            coalesce((select array_agg(x2) from jsonb_array_elements_text(coalesce(p->'spin_paths', '[]')) x2), '{}'),
            coalesce((p->>'sort')::int, 0))
    returning id into v;
  else
    update public.menu_items set category_id = (p->>'category_id')::int, name_ar = btrim(p->>'name_ar'),
      name_en = coalesce(nullif(btrim(p->>'name_en'), ''), btrim(p->>'name_ar')), desc_ar = p->>'desc_ar', desc_en = p->>'desc_en',
      price = (p->>'price')::numeric, vat_pct = (p->>'vat_pct')::numeric, photo_path = p->>'photo_path',
      spin_paths = coalesce((select array_agg(x2) from jsonb_array_elements_text(coalesce(p->'spin_paths', '[]')) x2), '{}'),
      sort = coalesce((p->>'sort')::int, sort)
    where id = v;
    if not found then raise exception 'item_not_found'; end if;
  end if;

  delete from public.item_stages where item_id = v;
  for x in select * from jsonb_array_elements(p->'stages') loop
    insert into public.item_stages(item_id, name_ar, name_en, minutes, sort)
    values (v, x->>'name_ar', coalesce(nullif(x->>'name_en', ''), x->>'name_ar'), (x->>'minutes')::int, i);
    i := i + 1;
  end loop;

  -- ingredients and add-ons keep their ids, so past orders still read correctly
  i := 0; keep := '{}';
  for x in select * from jsonb_array_elements(coalesce(p->'ingredients', '[]')) loop
    if (x->>'id') is not null and exists (select 1 from public.item_ingredients where id = (x->>'id')::int and item_id = v) then
      update public.item_ingredients set name_ar = x->>'name_ar', name_en = coalesce(nullif(x->>'name_en', ''), x->>'name_ar'),
        is_core = coalesce((x->>'is_core')::boolean, false), sort = i where id = (x->>'id')::int;
      keep := keep || (x->>'id')::int;
    else
      insert into public.item_ingredients(item_id, name_ar, name_en, is_core, sort)
      values (v, x->>'name_ar', coalesce(nullif(x->>'name_en', ''), x->>'name_ar'), coalesce((x->>'is_core')::boolean, false), i)
      returning id into new_id;
      keep := keep || new_id;
    end if;
    i := i + 1;
  end loop;
  delete from public.item_ingredients where item_id = v and not (id = any(keep));

  i := 0; keep := '{}';
  for x in select * from jsonb_array_elements(coalesce(p->'modifiers', '[]')) loop
    if (x->>'id') is not null and exists (select 1 from public.item_modifiers where id = (x->>'id')::int and item_id = v) then
      update public.item_modifiers set name_ar = x->>'name_ar', name_en = coalesce(nullif(x->>'name_en', ''), x->>'name_ar'),
        price = coalesce((x->>'price')::numeric, 0), sort = i, active = true where id = (x->>'id')::int;
      keep := keep || (x->>'id')::int;
    else
      insert into public.item_modifiers(item_id, name_ar, name_en, price, sort)
      values (v, x->>'name_ar', coalesce(nullif(x->>'name_en', ''), x->>'name_ar'), coalesce((x->>'price')::numeric, 0), i)
      returning id into new_id;
      keep := keep || new_id;
    end if;
    i := i + 1;
  end loop;
  update public.item_modifiers set active = false where item_id = v and not (id = any(keep));
  return v;
end $$;

create or replace function public.set_item_flags(p_item_id uuid, p_active boolean default null, p_available boolean default null) returns void
language plpgsql security definer set search_path = public, app as $$
declare me uuid := app.require_role('owner','chef');
begin
  if p_active is not null and app.role() <> 'owner' then raise exception 'not_allowed'; end if;
  update public.menu_items set active = coalesce(p_active, active), available = coalesce(p_available, available) where id = p_item_id;
end $$;

create or replace function public.upsert_staff(p jsonb) returns uuid
language plpgsql security definer set search_path = public, app as $$
declare me uuid := app.require_role('owner'); v uuid := (p->>'id')::uuid; v_pin text := p->>'pin';
begin
  if coalesce(btrim(p->>'name_ar'), '') = '' then raise exception 'name_required'; end if;
  if p->>'role' not in ('owner','supervisor','chef','waiter','driver') then raise exception 'bad_role'; end if;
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

create or replace function public.set_staff_active(p_staff_id uuid, p_active boolean) returns void
language plpgsql security definer set search_path = public, app as $$
declare me uuid := app.require_role('owner');
begin
  if p_staff_id = me and not p_active then raise exception 'cannot_disable_self'; end if;
  update public.staff set active = p_active where id = p_staff_id;
  if not p_active then delete from public.device_logins where staff_id = p_staff_id; end if;
end $$;

-- the owner receives the cash a waiter or rider is holding
create or replace function public.settle_cash(p_staff_id uuid) returns numeric
language plpgsql security definer set search_path = public, app as $$
declare me uuid := app.require_role('owner'); v_amt numeric; v_id uuid;
begin
  select coalesce(sum(amount), 0) into v_amt from public.payments
  where collected_by = p_staff_id and method = 'cash' and status = 'paid' and settlement_id is null;
  if v_amt <= 0 then return 0; end if;
  insert into public.settlements(staff_id, amount, received_by) values (p_staff_id, v_amt, me) returning id into v_id;
  update public.payments set settlement_id = v_id
  where collected_by = p_staff_id and method = 'cash' and status = 'paid' and settlement_id is null;
  return v_amt;
end $$;
