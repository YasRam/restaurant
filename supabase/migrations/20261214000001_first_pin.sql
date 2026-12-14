-- Staff choose their own PIN the first time they sign in; the owner can reset a PIN so the person picks a new one.

alter table public.staff alter column pin_hash drop not null;

-- everyone may see whether a person still has to choose a PIN (never the PIN itself)
create or replace view public.staff_public with (security_invoker = false) as
  select id, name_ar, name_en, role, photo_path, active, pin_hash is null as needs_pin from public.staff;
grant select on public.staff_public to anon, authenticated;

create or replace function app.pin_ok(p_role text, p_pin text) returns boolean
language sql immutable as $$
  select case when p_role = 'owner' then p_pin ~ '^\d{6,8}$' else p_pin ~ '^\d{4,8}$' end
$$;

create or replace function app.sign_in_device(p_staff uuid) returns void
language sql security definer set search_path = public, app as $$
  insert into public.device_logins(user_id, staff_id) values (auth.uid(), p_staff)
  on conflict (user_id) do update set staff_id = excluded.staff_id, acting_staff_id = null,
    created_at = now(), expires_at = now() + interval '14 hours';
$$;

create or replace function public.staff_login(p_staff_id uuid, p_pin text) returns jsonb
language plpgsql security definer set search_path = public, app as $$
declare st public.staff;
begin
  if auth.uid() is null then raise exception 'sign_in_required'; end if;
  select * into st from public.staff where id = p_staff_id and active for update;
  if not found then raise exception 'staff_not_found'; end if;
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

-- first sign-in: the person picks their PIN, then is signed in
create or replace function public.set_first_pin(p_staff_id uuid, p_pin text) returns jsonb
language plpgsql security definer set search_path = public, app as $$
declare st public.staff;
begin
  if auth.uid() is null then raise exception 'sign_in_required'; end if;
  select * into st from public.staff where id = p_staff_id and active for update;
  if not found then raise exception 'staff_not_found'; end if;
  if st.pin_hash is not null then raise exception 'pin_already_set'; end if;
  if not app.pin_ok(st.role, coalesce(p_pin, '')) then raise exception '%', case when st.role = 'owner' then 'bad_owner_pin' else 'bad_pin' end; end if;
  update public.staff set pin_hash = extensions.crypt(p_pin, extensions.gen_salt('bf')), failed_attempts = 0, locked_until = null where id = st.id;
  perform app.sign_in_device(st.id);
  return jsonb_build_object('ok', true, 'staff_id', st.id, 'role', st.role);
end $$;

-- the owner clears a PIN; the person picks a new one at their next sign-in and is signed out everywhere now
create or replace function public.reset_pin(p_staff_id uuid) returns void
language plpgsql security definer set search_path = public, app as $$
declare me uuid := app.require_role('owner');
begin
  update public.staff set pin_hash = null, failed_attempts = 0, locked_until = null where id = p_staff_id;
  if not found then raise exception 'staff_not_found'; end if;
  delete from public.device_logins where staff_id = p_staff_id;
  update public.device_logins set acting_staff_id = null where acting_staff_id = p_staff_id;
end $$;

-- new staff no longer need a PIN from the owner
create or replace function public.upsert_staff(p jsonb) returns uuid
language plpgsql security definer set search_path = public, app as $$
declare me uuid := app.require_role('owner'); v uuid := (p->>'id')::uuid; v_pin text := nullif(p->>'pin', '');
begin
  if coalesce(btrim(p->>'name_ar'), '') = '' then raise exception 'name_required'; end if;
  if p->>'role' not in ('owner','supervisor','chef','waiter','cashier','driver') then raise exception 'bad_role'; end if;
  if v_pin is not null and not app.pin_ok(p->>'role', v_pin) then raise exception '%', case when p->>'role' = 'owner' then 'bad_owner_pin' else 'bad_pin' end; end if;
  if v is null then
    insert into public.staff(name_ar, name_en, role, phone, photo_path, pin_hash)
    values (btrim(p->>'name_ar'), coalesce(nullif(btrim(p->>'name_en'), ''), btrim(p->>'name_ar')), p->>'role', p->>'phone',
            p->>'photo_path', case when v_pin is null then null else extensions.crypt(v_pin, extensions.gen_salt('bf')) end) returning id into v;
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

-- the first owner, created once from the SQL editor; they choose their PIN on first sign-in
drop function if exists public.bootstrap_owner(text, text);
create or replace function public.bootstrap_owner(p_name text) returns uuid
language plpgsql security definer set search_path = public, app as $$
declare v uuid;
begin
  if exists (select 1 from public.staff where role = 'owner' and active) then raise exception 'owner_exists'; end if;
  insert into public.staff(name_ar, name_en, role) values (p_name, p_name, 'owner') returning id into v;
  return v;
end $$;
revoke execute on function public.bootstrap_owner(text) from public, anon, authenticated;

grant execute on function public.set_first_pin(uuid, text) to authenticated;
grant execute on function public.reset_pin(uuid) to authenticated;
revoke execute on function app.sign_in_device(uuid) from public, anon, authenticated;
