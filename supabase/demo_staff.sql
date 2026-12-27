-- Sofra: OPTIONAL demo staff for trying the app. Never run this on a live restaurant:
-- anyone who reads this file knows these PINs.
-- With PIN: owner 123456 · chef Mona 2222 · waiter Sara 4444 · rider Islam 6666
-- Without PIN (tap and in): demo supervisor · chef Karim · waiter Ahmed · rider Mahmoud · cashier Youssef

insert into public.staff (id, name_ar, name_en, role, pin_hash) values
('10000000-0000-4000-8000-000000000001', 'أ. حسام', 'Mr. Hossam', 'owner',      extensions.crypt('123456', extensions.gen_salt('bf'))),
  ('10000000-0000-4000-8000-000000000002', 'مشرف التجربة', 'Demo supervisor', 'supervisor', extensions.crypt('9999', extensions.gen_salt('bf'))),
  ('10000000-0000-4000-8000-000000000003', 'شيف كريم', 'Chef Karim', 'chef',      extensions.crypt('1111', extensions.gen_salt('bf'))),
  ('10000000-0000-4000-8000-000000000004', 'شيف منى', 'Chef Mona', 'chef',        extensions.crypt('2222', extensions.gen_salt('bf'))),
  ('10000000-0000-4000-8000-000000000005', 'أحمد', 'Ahmed', 'waiter',            extensions.crypt('3333', extensions.gen_salt('bf'))),
  ('10000000-0000-4000-8000-000000000006', 'سارة', 'Sara', 'waiter',             extensions.crypt('4444', extensions.gen_salt('bf'))),
  ('10000000-0000-4000-8000-000000000007', 'محمود', 'Mahmoud', 'driver',         extensions.crypt('5555', extensions.gen_salt('bf'))),
  ('10000000-0000-4000-8000-000000000008', 'إسلام', 'Islam', 'driver',           extensions.crypt('6666', extensions.gen_salt('bf'))),
  ('10000000-0000-4000-8000-000000000009', 'يوسف', 'Youssef', 'cashier',         extensions.crypt('8888', extensions.gen_salt('bf')));

-- testers get in with one tap; a few keep a PIN to show that flow
update public.staff set pin_required = false where id in (
  '10000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000005',
  '10000000-0000-4000-8000-000000000007', '10000000-0000-4000-8000-000000000009');
