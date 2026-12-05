-- Sofra: row level security, grants, realtime and storage.

-- ---------- RLS on every table ----------
do $$ declare t text; begin
  foreach t in array array['settings','zones','dining_tables','staff','device_logins','chef_prefs','categories','menu_items',
    'item_stages','item_ingredients','item_modifiers','sessions','guests','order_items','order_item_shares',
    'kitchen_messages','waiter_calls','settlements','payments','food_ratings','staff_ratings'] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- ---------- menu and settings: everyone reads ----------
create policy read_all on public.settings         for select to anon, authenticated using (true);
create policy read_all on public.zones            for select to anon, authenticated using (true);
create policy read_all on public.categories       for select to anon, authenticated using (true);
create policy read_all on public.menu_items       for select to anon, authenticated using (true);
create policy read_all on public.item_stages      for select to anon, authenticated using (true);
create policy read_all on public.item_ingredients for select to anon, authenticated using (true);
create policy read_all on public.item_modifiers   for select to anon, authenticated using (true);

-- ---------- staff-only ----------
-- table codes are the QR secret: customers reach a table through table_info(code) instead
create policy staff_read on public.dining_tables for select to authenticated using (app.is_staff());
create policy owner_read on public.staff         for select to authenticated using (app.role() = 'owner');
create policy owner_read on public.settlements   for select to authenticated using (app.role() = 'owner');
create policy owner_read on public.food_ratings  for select to authenticated using (app.role() = 'owner');
create policy owner_read on public.staff_ratings for select to authenticated using (app.role() = 'owner');
create policy own_read   on public.device_logins for select to authenticated using (user_id = auth.uid());
create policy own_read   on public.chef_prefs    for select to authenticated using (staff_id = app.staff_id());

-- ---------- orders: staff, or the customers of that order ----------
create policy member_read on public.sessions          for select to authenticated using (app.can_see_session(id));
create policy member_read on public.guests            for select to authenticated using (app.can_see_session(session_id));
create policy member_read on public.order_items       for select to authenticated using (app.can_see_session(session_id));
create policy member_read on public.kitchen_messages  for select to authenticated using (app.can_see_session(session_id));
create policy member_read on public.waiter_calls      for select to authenticated using (app.can_see_session(session_id));
create policy member_read on public.payments          for select to authenticated using (app.can_see_session(session_id));
create policy member_read on public.order_item_shares for select to authenticated using (
  exists (select 1 from public.order_items oi where oi.id = order_item_id and app.can_see_session(oi.session_id)));

-- no insert/update/delete policies: every change goes through the functions

-- ---------- grants ----------
grant usage on schema app to anon, authenticated;
grant execute on all functions in schema app to anon, authenticated;
grant select on public.staff_public to anon, authenticated;

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
-- the menu and table pages work before the anonymous sign-in finishes
grant execute on function public.table_info(text) to anon;

-- ---------- realtime: these changes wake the screens ----------
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.sessions, public.guests, public.order_items, public.order_item_shares,
      public.kitchen_messages, public.waiter_calls, public.payments, public.menu_items, public.settings;
  end if;
end $$;

-- ---------- storage: dish and staff photos ----------
insert into storage.buckets (id, name, public) values ('media', 'media', true) on conflict (id) do nothing;

create policy media_read on storage.objects for select to anon, authenticated using (bucket_id = 'media');
create policy media_owner_write on storage.objects for insert to authenticated with check (bucket_id = 'media' and app.role() = 'owner');
create policy media_owner_update on storage.objects for update to authenticated using (bucket_id = 'media' and app.role() = 'owner');
create policy media_owner_delete on storage.objects for delete to authenticated using (bucket_id = 'media' and app.role() = 'owner');
