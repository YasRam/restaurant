-- Sofra: what each screen reads.

-- One call returns everything a screen needs; realtime events only tell the app to call it again.
-- Staff see every open order. A customer sees only the orders their device joined.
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
    -- place of each queued dish in the kitchen line, for the customer's estimate
    'queue', (select coalesce(jsonb_object_agg(q.id, q.pos), '{}') from (
                select id, session_id, row_number() over (
                  order by case when course_mode = 'courses' then course else 0 end, created_at) - 1 as pos
                from public.order_items where status = 'queued') q
              where q.session_id = any(v_ids)),
    'cooking', (select count(*) from public.order_items where status = 'cooking'),
    'chefs_on', (select count(distinct d.staff_id) from public.device_logins d
                 join public.staff s on s.id = d.staff_id where s.role = 'chef' and s.active and d.expires_at > now()),
    'chef_auto', coalesce((select auto_stages from public.chef_prefs where staff_id = v_me), true),
    'debts', case when v_staff then (select coalesce(jsonb_object_agg(collected_by, amt), '{}') from (
                 select collected_by, sum(amount) as amt from public.payments
                 where method = 'cash' and status = 'paid' and settlement_id is null and collected_by is not null
                 group by collected_by) d) else '{}' end
  );
end $$;

-- the owner's dashboard for a time range (closed orders only)
create or replace function public.owner_stats(p_from timestamptz, p_to timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public, app as $$
declare me uuid := app.require_role('owner'); v_tz text := (select timezone from public.settings where id = 1);
begin
  return (
  with ss as (
    select s.*, extract(epoch from (s.closed_at - s.opened_at)) / 60 as minutes,
           (select count(*) from public.guests g where g.session_id = s.id) as n_guests
    from public.sessions s where s.status = 'closed' and s.closed_at >= p_from and s.closed_at < p_to
  ), oi as (
    select o.* from public.order_items o join ss on ss.id = o.session_id where o.status <> 'cancelled'
  )
  select jsonb_build_object(
    'kpis', jsonb_build_object(
      'orders', (select count(*) from ss),
      'dine_guests', (select coalesce(sum(n_guests), 0) from ss where kind = 'dine'),
      'revenue', (select coalesce(sum(total), 0) from ss),
      'items', (select coalesce(sum(qty), 0) from oi),
      'avg_stay', (select coalesce(avg(minutes), 0) from ss where kind = 'dine'),
      'food_rating', (select avg(stars) from public.food_ratings fr join ss on ss.id = fr.session_id),
      'staff_rating', (select avg(stars) from public.staff_ratings sr join ss on ss.id = sr.session_id)),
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
        select jsonb_build_object('item_id', m.id, 'qty', coalesce(sum(oi.qty), 0), 'revenue', coalesce(sum(oi.qty * oi.unit_price), 0),
          'rating', (select avg(stars) from public.food_ratings fr join ss on ss.id = fr.session_id where fr.item_id = m.id),
          'ratings', (select count(*) from public.food_ratings fr join ss on ss.id = fr.session_id where fr.item_id = m.id)) as x
        from public.menu_items m left join oi on oi.item_id = m.id group by m.id) ii),
    'staff', (select coalesce(jsonb_object_agg(staff_id, x), '{}') from (
        select sr.staff_id, jsonb_build_object('rating', avg(stars), 'ratings', count(*)) as x
        from public.staff_ratings sr join ss on ss.id = sr.session_id group by sr.staff_id) st),
    'settlements', (select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc), '[]') from (
        select * from public.settlements order by created_at desc limit 10) x)
  ));
end $$;

-- the owner's export: one row per closed order
create or replace function public.owner_export(p_from timestamptz, p_to timestamptz) returns table (
  closed_at timestamptz, kind text, order_no int, table_label int, guests bigint, minutes int, items bigint, total numeric)
language plpgsql stable security definer set search_path = public, app as $$
begin
  perform app.require_role('owner');
  return query
  select s.closed_at, s.kind, s.order_no, t.label,
         (select count(*) from public.guests g where g.session_id = s.id),
         (extract(epoch from (s.closed_at - s.opened_at)) / 60)::int,
         (select coalesce(sum(qty), 0) from public.order_items o where o.session_id = s.id and o.status <> 'cancelled'),
         s.total
  from public.sessions s left join public.dining_tables t on t.id = s.table_id
  where s.status = 'closed' and s.closed_at >= p_from and s.closed_at < p_to
  order by s.closed_at;
end $$;
