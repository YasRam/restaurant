-- Sofra: OPTIONAL sample history (30 days of closed orders) so the owner dashboard has something to show.
-- Run it once after seed.sql on a demo project. Do not run it on a live restaurant.

do $$
declare
  d int; k int; n int; v_s uuid; v_g uuid; v_kind text; v_table int; v_guests int; v_open timestamptz; v_min int;
  v_item record; v_sub numeric; v_total numeric; v_zone int; v_fee numeric; v_waiter uuid; v_chef uuid; v_rider uuid; i int; j int;
  v_tz text := (select timezone from public.settings where id = 1);
  v_day timestamptz; v_hours int[] := array[12,13,13,14,14,14,15,15,15,16,16,17,18,19,19,20,20,20,21,21,21,21,22,22,23];
begin
  perform setseed(0.42);
  for d in reverse 29 .. 0 loop
    v_day := date_trunc('day', now() at time zone v_tz) - make_interval(days => d);
    n := 24 + floor(random() * 14)::int;
    for k in 1 .. n loop
      v_open := (v_day + make_interval(hours => v_hours[1 + floor(random() * array_length(v_hours, 1))::int],
                                       mins => floor(random() * 60)::int)) at time zone v_tz;
      v_kind := case when random() < .6 then 'dine' when random() < .5 then 'takeaway' else 'delivery' end;
      v_min := case v_kind when 'dine' then 25 + floor(random() * 70)::int when 'takeaway' then 12 + floor(random() * 18)::int
                           else 30 + floor(random() * 30)::int end;
      continue when v_open + make_interval(mins => v_min) > now();

      v_table := case when v_kind = 'dine' then (select id from public.dining_tables order by -ln(1 - random()) / (case when area_en = 'Window' then 1.6 when area_en = 'Terrace' then 1.3 else 1 end) limit 1) end;
      v_guests := case when v_kind = 'dine' then 1 + floor(random() * least(5, (select seats from public.dining_tables where id = v_table)))::int else 1 end;
      v_zone := case when v_kind = 'delivery' then (select id from public.zones order by random() limit 1) end;
      v_waiter := (select id from public.staff where role = 'waiter' order by random() limit 1);
      v_chef := (select id from public.staff where role = 'chef' order by random() limit 1);
      v_rider := case when v_kind = 'delivery' then (select id from public.staff where role = 'driver' order by random() limit 1) end;

      insert into public.sessions (kind, table_id, status, split_mode, customer_name, customer_phone, address, zone_id,
                                   rider_id, out_at, opened_at, closed_at, closed_by)
      values (v_kind, v_table, 'closed', 'together',
              case when v_kind <> 'dine' then 'عميل' end, case when v_kind <> 'dine' then '0100 555 0100' end,
              case when v_kind = 'delivery' then 'عنوان تجريبي' end, v_zone, v_rider,
              case when v_kind = 'delivery' then v_open + make_interval(mins => v_min - 15) end,
              v_open, v_open + make_interval(mins => v_min), coalesce(v_rider, v_waiter))
      returning id into v_s;

      v_sub := 0;
      for i in 1 .. v_guests loop
        insert into public.guests (session_id, name, created_at) values (v_s, 'ضيف ' || i, v_open) returning id into v_g;
        for j in 1 .. 1 + floor(random() * 3)::int loop
          select * into v_item from public.menu_items where active order by random() limit 1;
          insert into public.order_items (session_id, guest_id, item_id, qty, unit_price, vat_pct, status, chef_id,
                                          accepted_at, ready_at, created_at)
          values (v_s, v_g, v_item.id, 1, v_item.price, 14, 'served', v_chef, v_open + interval '2 min', v_open + interval '15 min', v_open);
          v_sub := v_sub + v_item.price;
          if random() < .45 then
            insert into public.food_ratings (session_id, guest_id, item_id, stars, created_at)
            values (v_s, v_g, v_item.id, greatest(1, least(5, round(4.4 + (random() - .5) * 2)))::int, v_open)
            on conflict do nothing;
          end if;
        end loop;
      end loop;

      v_fee := coalesce((select fee from public.zones where id = v_zone), 0);
      v_total := round(v_sub * (1.14 + case when v_kind = 'dine' then .12 else 0 end) + v_fee, 2);
      update public.sessions set subtotal = v_sub, total = v_total where id = v_s;

      insert into public.payments (session_id, amount, method, status, provider, collected_by, paid_at, created_at, settlement_id)
      values (v_s, v_total, case when random() < .55 then 'cash' else 'online' end, 'paid', null,
              case when v_kind = 'delivery' then v_rider else v_waiter end, v_open + make_interval(mins => v_min), v_open, null);

      if random() < .55 then
        insert into public.staff_ratings (session_id, guest_id, staff_id, stars, created_at)
        values (v_s, v_g, coalesce(v_rider, v_waiter), greatest(1, least(5, round(4.4 + (random() - .5) * 2)))::int, v_open),
               (v_s, v_g, v_chef, greatest(1, least(5, round(4.5 + (random() - .5) * 2)))::int, v_open)
        on conflict do nothing;
      end if;
    end loop;
  end loop;

  -- older cash was already handed to the owner; keep only today's cash as an open debt
  insert into public.settlements (staff_id, amount, received_by, created_at)
  select collected_by, sum(amount), (select id from public.staff where role = 'owner' limit 1), now() - interval '1 day'
  from public.payments where method = 'cash' and status = 'paid' and paid_at < date_trunc('day', now()) group by collected_by;
  update public.payments p set settlement_id = s.id from public.settlements s
  where p.collected_by = s.staff_id and p.method = 'cash' and p.status = 'paid' and p.paid_at < date_trunc('day', now());
  update public.payments set method = 'online', collected_by = null where method = 'online';
end $$;
