-- Sofra: starting data (sample restaurant). Safe to edit or delete from the owner screens later.
-- Demo PINs are listed in README.md. Change them from the owner's Team screen before going live.

insert into public.settings (id, restaurant_name, vat_pct, service_pct, max_devices)
values (1, 'سُفرة', 14, 12, 5) on conflict (id) do nothing;

insert into public.zones (name_ar, name_en, fee, drive_min, sort) values
  ('قريب، لحد 3 كم', 'Near, up to 3 km', 20, 10, 1),
  ('متوسط، من 3 لـ 7 كم', 'Mid, 3 to 7 km', 35, 20, 2),
  ('بعيد، من 7 لـ 12 كم', 'Far, 7 to 12 km', 50, 30, 3);

insert into public.dining_tables (label, seats, area_ar, area_en) values
  (1, 2, 'نافذة', 'Window'), (2, 4, 'نافذة', 'Window'), (3, 2, 'نافذة', 'Window'),
  (4, 4, 'داخلي', 'Inside'), (5, 4, 'داخلي', 'Inside'), (6, 6, 'داخلي', 'Inside'),
  (7, 2, 'داخلي', 'Inside'), (8, 4, 'تراس', 'Terrace'), (9, 4, 'تراس', 'Terrace'),
  (10, 6, 'تراس', 'Terrace'), (11, 8, 'عائلي', 'Family'), (12, 2, 'داخلي', 'Inside');

insert into public.categories (id, name_ar, name_en, course, sort) values
  (1, 'مشروبات', 'Drinks', 1, 1), (2, 'مقبلات وشوربة', 'Starters', 2, 2),
  (3, 'أطباق رئيسية', 'Mains', 3, 3), (4, 'حلويات', 'Desserts', 4, 4);
select setval('public.categories_id_seq', 4);

-- staff (PINs hashed with bcrypt)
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

-- menu: one helper call per dish keeps this readable
create or replace function pg_temp.dish(p_id uuid, p_cat int, p_key text, p_ar text, p_en text, p_price numeric, p_sort int,
  p_stages text[][], p_ings text[][], p_mods text[][]) returns void language plpgsql as $$
declare i int;
begin
  insert into public.menu_items (id, category_id, name_ar, name_en, price, photo_path, spin_paths, sort)
  values (p_id, p_cat, p_ar, p_en, p_price, '/seed/' || p_key || '.webp',
          (select array_agg('/seed/' || p_key || '-' || n || '.webp' order by n) from generate_series(0, 11) n), p_sort);
  for i in 1 .. array_length(p_stages, 1) loop
    insert into public.item_stages (item_id, name_ar, name_en, minutes, sort) values (p_id, p_stages[i][1], p_stages[i][2], p_stages[i][3]::int, i);
  end loop;
  for i in 1 .. array_length(p_ings, 1) loop
    insert into public.item_ingredients (item_id, name_ar, name_en, is_core, sort) values (p_id, p_ings[i][1], p_ings[i][2], p_ings[i][3] = '1', i);
  end loop;
  for i in 1 .. array_length(p_mods, 1) loop
    insert into public.item_modifiers (item_id, name_ar, name_en, price, sort) values (p_id, p_mods[i][1], p_mods[i][2], p_mods[i][3]::numeric, i);
  end loop;
end $$;

select pg_temp.dish('20000000-0000-4000-8000-000000000001', 1, 'tea', 'شاي بالنعناع', 'Mint tea', 35, 1,
  array[['غلي المياه','Boiling water','2'],['تخمير وتقديم','Brew & serve','2']],
  array[['شاي أسود','Black tea','1'],['مياه','Water','1'],['سكر','Sugar','0'],['نعناع فريش','Fresh mint','0']],
  array[['عسل بدل السكر','Honey instead of sugar','5'],['نعناع زيادة','Extra mint','3'],['لبن','Milk','8']]);
select pg_temp.dish('20000000-0000-4000-8000-000000000002', 1, 'mango', 'عصير مانجو', 'Mango juice', 70, 2,
  array[['تقشير وتقطيع','Peel & cut','2'],['خلط وتقديم','Blend & serve','2']],
  array[['مانجو عويسي','Awees mango','1'],['ثلج','Ice','0'],['سكر','Sugar','0']],
  array[['قطع مانجو','Mango chunks','15'],['بولة آيس كريم','Ice cream scoop','20'],['عسل بدل السكر','Honey instead of sugar','5']]);
select pg_temp.dish('20000000-0000-4000-8000-000000000003', 2, 'lentil', 'شوربة عدس', 'Lentil soup', 75, 1,
  array[['تسخين','Heating','3'],['تزيين وتقديم','Garnish & serve','2']],
  array[['عدس أصفر','Yellow lentils','1'],['جزر وبصل','Carrot & onion','1'],['عيش محمص','Croutons','0'],['ليمون','Lemon','0'],['كمون','Cumin','0']],
  array[['عيش محمص زيادة','Extra croutons','10'],['شطة','Chili','0']]);
select pg_temp.dish('20000000-0000-4000-8000-000000000004', 2, 'salad', 'سلطة خضرا', 'Green salad', 65, 2,
  array[['تقطيع','Chopping','4'],['تتبيل وتقديم','Dress & serve','2']],
  array[['خس','Lettuce','1'],['طماطم','Tomato','1'],['خيار','Cucumber','1'],['بصل','Onion','0'],['ليمون وزيت','Lemon & oil','0']],
  array[['جبنة فيتا','Feta cheese','25'],['زيتون','Olives','10']]);
select pg_temp.dish('20000000-0000-4000-8000-000000000005', 3, 'koshari', 'كشري', 'Koshari', 95, 1,
  array[['الرز والعدس','Rice & lentils','3'],['المكرونة والصلصة','Pasta & sauce','4'],['التقديم','Plating','2']],
  array[['رز','Rice','1'],['عدس','Lentils','1'],['مكرونة','Pasta','1'],['صلصة','Tomato sauce','1'],['بصل مقرمش','Crispy onions','0'],['حمص','Chickpeas','0'],['دقة وشطة','Garlic vinegar & chili','0']],
  array[['بصل زيادة','Extra onions','10'],['صلصة زيادة','Extra sauce','10'],['حجم كبير','Large size','30']]);
select pg_temp.dish('20000000-0000-4000-8000-000000000006', 3, 'grill', 'مشويات مشكلة', 'Mixed grill', 420, 2,
  array[['تتبيل','Marinating','3'],['الشوي على الفحم','Charcoal grill','12'],['التقديم','Plating','3']],
  array[['كفتة','Kofta','1'],['كباب','Kebab','1'],['طماطم مشوية','Grilled tomato','0'],['بصل','Onion','0'],['بقدونس','Parsley','0']],
  array[['طحينة','Tahini','15'],['رز بسمتي','Basmati rice','35'],['ريش ضاني','Lamb chops','120']]);
select pg_temp.dish('20000000-0000-4000-8000-000000000007', 4, 'kunafa', 'كنافة بالقشطة', 'Kunafa with cream', 110, 1,
  array[['تسخين','Heating','3'],['الشربات','Syrup','1'],['التقديم','Serving','1']],
  array[['كنافة','Kunafa','1'],['قشطة','Cream','1'],['شربات','Syrup','0'],['فستق','Pistachio','0']],
  array[['نوتيلا','Nutella','30'],['شربات خفيف','Light syrup','0']]);
select pg_temp.dish('20000000-0000-4000-8000-000000000008', 4, 'omali', 'أم علي', 'Om Ali', 95, 2,
  array[['التجهيز','Assembly','3'],['في الفرن','Baking','6'],['التقديم','Serving','1']],
  array[['رقاق','Puff pastry','1'],['لبن','Milk','1'],['مكسرات','Nuts','0'],['زبيب','Raisins','0'],['قشطة','Cream','0']],
  array[['قشطة زيادة','Extra cream','20'],['آيس كريم','Ice cream','20']]);
