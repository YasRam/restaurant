-- Delivery by location: the customer drops a pin, the distance picks a price tier.
-- Distance = straight line from the restaurant x road_factor (no paid map service).

alter table public.settings
  add column restaurant_lat double precision check (restaurant_lat between -90 and 90),
  add column restaurant_lng double precision check (restaurant_lng between -180 and 180),
  add column road_factor numeric(3,2) not null default 1.3 check (road_factor between 1 and 3);

-- zones are now distance tiers: "up to max_km"
alter table public.zones add column max_km numeric(5,1) check (max_km > 0);
update public.zones set max_km = case sort when 1 then 3 when 2 then 7 else 12 end where max_km is null;

alter table public.sessions
  add column lat double precision check (lat between -90 and 90),
  add column lng double precision check (lng between -180 and 180),
  add column distance_km numeric(5,1);

-- great-circle distance in km
create or replace function app.km(lat1 double precision, lng1 double precision, lat2 double precision, lng2 double precision)
returns double precision language sql immutable as $$
  select 2 * 6371 * asin(sqrt(power(sin(radians(lat2 - lat1) / 2), 2)
         + cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)))
$$;

-- price for a pin: distance and the first active tier that covers it
create or replace function public.delivery_quote(p_lat double precision, p_lng double precision) returns jsonb
language plpgsql stable security definer set search_path = public, app as $$
declare st public.settings := (select s from public.settings s where id = 1); v_km numeric; z public.zones;
begin
  if st.restaurant_lat is null or st.restaurant_lng is null then raise exception 'no_restaurant_location'; end if;
  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then raise exception 'bad_location'; end if;
  v_km := round((app.km(st.restaurant_lat, st.restaurant_lng, p_lat, p_lng) * st.road_factor)::numeric, 1);
  select * into z from public.zones where active and max_km is not null and max_km >= v_km order by max_km limit 1;
  if not found then
    raise exception 'too_far' using hint = (select max(max_km) from public.zones where active)::text;
  end if;
  return jsonb_build_object('distance_km', v_km, 'zone_id', z.id, 'fee', z.fee, 'drive_min', z.drive_min,
                            'name_ar', z.name_ar, 'name_en', z.name_en);
end $$;

-- start_order now takes the pin instead of a tier
drop function if exists public.start_order(text, text, text, text, int, int);
create or replace function public.start_order(p_kind text, p_name text, p_phone text, p_address text default null,
                                              p_lat double precision default null, p_lng double precision default null,
                                              p_pickup_offset int default 0) returns jsonb
language plpgsql security definer set search_path = public, app as $$
declare s public.sessions; g public.guests; v_name text := btrim(p_name); v_phone text := btrim(p_phone);
        v_max int := (select max_open_orders from public.settings where id = 1); q jsonb;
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
    q := public.delivery_quote(p_lat, p_lng);
  end if;
  insert into public.sessions(kind, split_mode, customer_name, customer_phone, address, zone_id, lat, lng, distance_km, pickup_offset, confirmed_at)
  values (p_kind, 'together', v_name, v_phone,
          case when p_kind = 'delivery' then btrim(p_address) end,
          (q->>'zone_id')::int,
          case when p_kind = 'delivery' then p_lat end, case when p_kind = 'delivery' then p_lng end,
          (q->>'distance_km')::numeric,
          greatest(0, least(coalesce(p_pickup_offset, 0), 240)), null)
  returning * into s;
  insert into public.guests(session_id, name, user_id) values (s.id, v_name, auth.uid()) returning * into g;
  return jsonb_build_object('session_id', s.id, 'guest_id', g.id, 'order_no', s.order_no, 'quote', q);
end $$;

create or replace function public.upsert_zone(p jsonb) returns int
language plpgsql security definer set search_path = public, app as $$
declare me uuid := app.require_role('owner'); v int := (p->>'id')::int; v_km numeric := (p->>'max_km')::numeric;
begin
  if v_km is null or v_km <= 0 then raise exception 'bad_km'; end if;
  if v is null then
    insert into public.zones(name_ar, name_en, fee, drive_min, sort, active, max_km)
    values (coalesce(nullif(btrim(p->>'name_ar'), ''), 'لحد ' || v_km || ' كم'),
            coalesce(nullif(btrim(p->>'name_en'), ''), 'Up to ' || v_km || ' km'),
            (p->>'fee')::numeric, coalesce((p->>'drive_min')::int, 15), coalesce((p->>'sort')::int, 0),
            coalesce((p->>'active')::boolean, true), v_km) returning id into v;
  else
    update public.zones set name_ar = coalesce(nullif(btrim(p->>'name_ar'), ''), 'لحد ' || v_km || ' كم'),
      name_en = coalesce(nullif(btrim(p->>'name_en'), ''), 'Up to ' || v_km || ' km'), fee = (p->>'fee')::numeric,
      drive_min = coalesce((p->>'drive_min')::int, drive_min), sort = coalesce((p->>'sort')::int, sort),
      active = coalesce((p->>'active')::boolean, active), max_km = v_km where id = v;
  end if;
  return v;
end $$;

-- settings: restaurant pin and road factor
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
    restaurant_lat = case when p ? 'restaurant_lat' then (p->>'restaurant_lat')::double precision else restaurant_lat end,
    restaurant_lng = case when p ? 'restaurant_lng' then (p->>'restaurant_lng')::double precision else restaurant_lng end,
    road_factor = coalesce((p->>'road_factor')::numeric, road_factor),
    updated_at = now()
  where id = 1;
end $$;

grant execute on function public.delivery_quote(double precision, double precision) to anon, authenticated;
grant execute on function public.start_order(text, text, text, text, double precision, double precision, int) to authenticated;
revoke execute on function public.start_order(text, text, text, text, double precision, double precision, int) from anon;
