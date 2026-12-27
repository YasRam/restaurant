\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on
\pset format unaligned
-- users (device ids)
\set c1 '''aaaaaaaa-0000-4000-8000-000000000001'''
\set c2 '''aaaaaaaa-0000-4000-8000-000000000002'''
\set c3 '''aaaaaaaa-0000-4000-8000-000000000003'''
\set c4 '''aaaaaaaa-0000-4000-8000-000000000004'''
\set dchef '''bbbbbbbb-0000-4000-8000-000000000001'''
\set dwait '''bbbbbbbb-0000-4000-8000-000000000002'''
\set ddrv '''bbbbbbbb-0000-4000-8000-000000000003'''
\set dsup '''bbbbbbbb-0000-4000-8000-000000000004'''
\set down '''bbbbbbbb-0000-4000-8000-000000000005'''
create or replace function public.t_expect_fail(p_sql text, p_msg text) returns text language plpgsql as $$
begin execute p_sql; raise exception 'EXPECTED FAILURE DID NOT HAPPEN: %', p_sql;
exception when others then
  if sqlerrm like 'EXPECTED FAILURE%' then raise; end if;
  if p_msg is not null and sqlerrm not like '%'||p_msg||'%' then raise exception 'wrong error for %: got %', p_sql, sqlerrm; end if;
  return 'ok-fail: '||sqlerrm; end $$;
grant execute on function public.t_expect_fail(text,text) to authenticated;
update settings set online_payments = true, restaurant_lat = 31.2001, restaurant_lng = 29.9187;
select code as t2code from dining_tables where label=2 \gset
select code as t5code from dining_tables where label=5 \gset

\echo '--- customers join table 2'
select set_config('request.jwt.claims', json_build_object('sub',:c1,'role','authenticated')::text, false); set role authenticated;
select table_info(:'t2code')->>'devices';
select (join_table(:'t2code','منة')) as j1 \gset
select :'j1'::jsonb->>'session_id' as s1, :'j1'::jsonb->>'guest_id' as g1 \gset
select join_table(:'t2code','منة 2')->>'guest_id' = :'g1' as same_guest_rejoin;
reset role; select set_config('request.jwt.claims', json_build_object('sub',:c2,'role','authenticated')::text, false); set role authenticated;
select join_table(:'t2code','عمر')->>'guest_id' as g2 \gset
\echo '--- order with add-ons, removal, share, courses'
select id as mod_honey from item_modifiers where item_id='20000000-0000-4000-8000-000000000001' and sort=1 \gset
select id as ing_sugar from item_ingredients where item_id='20000000-0000-4000-8000-000000000001' and name_en='Sugar' \gset
select id as ing_core from item_ingredients where item_id='20000000-0000-4000-8000-000000000001' and is_core limit 1 \gset
select place_order(:'g2', jsonb_build_array(
  jsonb_build_object('item_id','20000000-0000-4000-8000-000000000001','qty',2,'modifier_ids',jsonb_build_array(:mod_honey),'removed_ids',jsonb_build_array(:ing_sugar),'course',1),
  jsonb_build_object('item_id','20000000-0000-4000-8000-000000000006','qty',1,'share_with',jsonb_build_array(:'g1'),'note','well done','course',3)), 'courses');
select t_expect_fail(format('select place_order(%L, %L::jsonb)', :'g2', jsonb_build_array(jsonb_build_object('item_id','20000000-0000-4000-8000-000000000001','removed_ids',jsonb_build_array(:ing_core)))), 'cannot_remove_core');
select t_expect_fail(format('select place_order(%L, %L::jsonb)', :'g1', '[{"item_id":"20000000-0000-4000-8000-000000000001"}]'), 'not_allowed');
select 'tea unit price (35+5) = '||unit_price||' mode '||course_mode from order_items where session_id=:'s1' and item_id='20000000-0000-4000-8000-000000000001';
select 'bill '||(app.bill(:'s1'))::text;
select 'call '||call_waiter(:'g2','water') is not null;
\echo '--- RLS: customer sees only own; stranger sees nothing'
select 'c2 sessions visible: '||count(*) from sessions;
select 'c2 staff rows: '||count(*)||' tables rows: '||(select count(*) from dining_tables) from staff;
reset role; select set_config('request.jwt.claims', json_build_object('sub',:c4,'role','authenticated')::text, false); set role authenticated;
select 'stranger sees sessions: '||count(*)||' items: '||(select count(*) from order_items) from sessions;
select 'stranger snapshot sessions: '||jsonb_array_length(live_snapshot()->'sessions');
select t_expect_fail(format('select call_waiter(%L,''help'')', :'g2'), 'not_allowed');

\echo '--- chef login + kitchen'
reset role; select set_config('request.jwt.claims', json_build_object('sub',:dchef,'role','authenticated')::text, false); set role authenticated;
select 'wrong pin: '||(staff_login('10000000-0000-4000-8000-000000000003','0000'))::text;
select 'right pin: '||(staff_login('10000000-0000-4000-8000-000000000003','1111'))::text;
select 'snapshot role '||(live_snapshot()->'me'->>'role')||' sessions '||jsonb_array_length(live_snapshot()->'sessions');
select id as oi_tea from order_items where session_id=:'s1' and item_id='20000000-0000-4000-8000-000000000001' \gset
select id as oi_grill from order_items where session_id=:'s1' and item_id='20000000-0000-4000-8000-000000000006' \gset
select 'queue '||((live_snapshot()->'queue'))::text;
select set_auto_stages(false);
select accept_item(:'oi_grill');
select t_expect_fail(format('select accept_item(%L)', :'oi_grill'), 'already_taken');
select send_message(:'oi_grill','الكفتة خلصت، ينفع كباب؟','[{"ar":"اه","en":"Yes"},{"ar":"لأ","en":"No"}]') as msg \gset
select next_stage(:'oi_grill');
select 'grill stage '||stage_index||' '||status||' auto '||auto_stages from order_items where id=:'oi_grill';
select t_expect_fail('select ack_call(gen_random_uuid())','not_allowed');
\echo '--- the waiter answers the kitchen, guests cannot'
reset role; select set_config('request.jwt.claims', json_build_object('sub',:c1,'role','authenticated')::text, false); set role authenticated;
select t_expect_fail(format('select answer_message(%L,%L,0)', :'g1', :'msg'), 'permission denied');
select 'guest sees kitchen messages: '||jsonb_array_length(live_snapshot()->'messages');
reset role; select set_config('request.jwt.claims', json_build_object('sub',:dwait,'role','authenticated')::text, false); set role authenticated;
select staff_login('10000000-0000-4000-8000-000000000005','3333')->>'ok';
select answer_kitchen(:'msg', 0);
select t_expect_fail(format('select answer_kitchen(%L,5)', :'msg'), 'bad_answer');
\echo '--- auto stages by clock'
reset role;
update order_items set status='cooking', chef_id='10000000-0000-4000-8000-000000000004', auto_stages=true, stage_index=0,
  stage_started_at=now()-interval '3 min', accepted_at=now()-interval '3 min' where id=:'oi_tea';
select 'advanced '||advance_auto_items();
select 'tea after 3min (stages 2+2): stage '||stage_index||' '||status from order_items where id=:'oi_tea';
update order_items set stage_started_at=now()-interval '10 min' where id=:'oi_tea';
select 'advanced '||advance_auto_items();
select 'tea now: '||status from order_items where id=:'oi_tea';
\echo '--- waiter'
select set_config('request.jwt.claims', json_build_object('sub',:dwait,'role','authenticated')::text, false); set role authenticated;
select staff_login('10000000-0000-4000-8000-000000000005','3333')->>'ok';
select ack_call(id) from waiter_calls where session_id=:'s1';
select serve_item(:'oi_tea');
select waiter_order(:'s1', null, 'ضيف الويتر', '[{"item_id":"20000000-0000-4000-8000-000000000003"}]');
select t_expect_fail(format('select close_session(%L)', :'s1'), 'unpaid_balance');
\echo '--- paying: each, equal tax'
reset role; select set_config('request.jwt.claims', json_build_object('sub',:c1,'role','authenticated')::text, false); set role authenticated;
select set_bill_options(:'s1','each','equal');
select 'bill each/equal '||(app.bill(:'s1'))::text;
select 'c1 paid online '||pay_online_demo(:'g1');
select t_expect_fail(format('select pay_online_demo(%L)', :'g1'), 'already_paid');
select t_expect_fail(format('select set_bill_options(%L,''together'',''equal'')', :'s1'), 'payment_started');
reset role; select set_config('request.jwt.claims', json_build_object('sub',:c2,'role','authenticated')::text, false); set role authenticated;
select 'c2 asks cash '||request_cash(:'g2');
reset role; select set_config('request.jwt.claims', json_build_object('sub',:dwait,'role','authenticated')::text, false); set role authenticated;
select 'waiter collects c2 '||collect_cash(:'s1', :'g2');
select id as g3 from guests where session_id=:'s1' and added_by is not null \gset
select 'waiter collects g3 '||collect_cash(:'s1', :'g3');
select 'fully paid '||app.fully_paid(:'s1');
select close_session(:'s1');
select 'closed total '||total||' status '||status from sessions where id=:'s1';
select 'waiter debt '||(live_snapshot()->'debts'->>'10000000-0000-4000-8000-000000000005');
\echo '--- rating after close'
reset role; select set_config('request.jwt.claims', json_build_object('sub',:c1,'role','authenticated')::text, false); set role authenticated;
select 'c1 still sees closed: '||jsonb_array_length(live_snapshot()->'sessions');
select rate(:'g1', jsonb_build_object('20000000-0000-4000-8000-000000000006',5), jsonb_build_object('10000000-0000-4000-8000-000000000004',4,'10000000-0000-4000-8000-000000000005',5));
select t_expect_fail(format('select place_order(%L, %L::jsonb)', :'g1', '[{"item_id":"20000000-0000-4000-8000-000000000001"}]'), 'session_closed');

\echo '--- delivery'
reset role; select set_config('request.jwt.claims', json_build_object('sub',:c3,'role','authenticated')::text, false); set role authenticated;
select t_expect_fail('select start_order(''delivery'',''هالة'',''0100'')','bad_phone');
select start_order('delivery','هالة','0100 555 0142','12 ش الجيش، الدور 3',31.2301,29.9187,0) as d \gset
select 'delivery quote '||(:'d'::jsonb->'quote')::text;
select :'d'::jsonb->>'session_id' as sd, :'d'::jsonb->>'guest_id' as gd \gset
select place_order(:'gd','[{"item_id":"20000000-0000-4000-8000-000000000005","qty":2}]');
reset role; select set_config('request.jwt.claims', json_build_object('sub',:dchef,'role','authenticated')::text, false); set role authenticated;
select id as oid_unconf from order_items where session_id=:'sd' limit 1 \gset
select t_expect_fail(format('select accept_item(%L)', :'oid_unconf'), 'not_confirmed');
reset role; select set_config('request.jwt.claims', json_build_object('sub',:dwait,'role','authenticated')::text, false); set role authenticated;
select confirm_order(:'sd');
reset role; select set_config('request.jwt.claims', json_build_object('sub',:c3,'role','authenticated')::text, false); set role authenticated;
select 'delivery bill (no service, fee 35) '||(app.bill(:'sd'))::text;
select t_expect_fail(format('select call_waiter(%L,''help'')', :'gd'), 'dine_only');
select 'cash on delivery pending '||request_cash(:'gd', true);
reset role; select set_config('request.jwt.claims', json_build_object('sub',:ddrv,'role','authenticated')::text, false); set role authenticated;
select staff_login('10000000-0000-4000-8000-000000000007','5555')->>'ok';
select t_expect_fail(format('select rider_pickup(%L)', :'sd'), 'not_ready');
reset role; update order_items set status='ready', ready_at=now() where session_id=:'sd'; select set_config('request.jwt.claims', json_build_object('sub',:ddrv,'role','authenticated')::text, false); set role authenticated;
select rider_pickup(:'sd');
select t_expect_fail(format('select close_session(%L)', :'s1'), '');
select 'rider handover collected '||handover(:'sd');
select 'rider debt '||(live_snapshot()->'debts'->>'10000000-0000-4000-8000-000000000007');

\echo '--- takeaway'
reset role; select set_config('request.jwt.claims', json_build_object('sub',:c3,'role','authenticated')::text, false); set role authenticated;
select start_order('takeaway','سامح','0122 555 0188',null,null,null,30) as t \gset
select :'t'::jsonb->>'session_id' as st, :'t'::jsonb->>'guest_id' as gt \gset
select place_order(:'gt','[{"item_id":"20000000-0000-4000-8000-000000000007"}]');
select 'takeaway paid online '||pay_online_demo(:'gt', true);
reset role; update order_items set status='ready' where session_id=:'st';
select set_config('request.jwt.claims', json_build_object('sub',:dwait,'role','authenticated')::text, false); set role authenticated;
select 'takeaway handover collected '||handover(:'st');
select t_expect_fail(format('select handover(%L)', :'sd'), 'session_closed');

\echo '--- supervisor view-as'
reset role; select set_config('request.jwt.claims', json_build_object('sub',:c4,'role','authenticated')::text, false); set role authenticated;
select (join_table(:'t5code','زبون تجربة'))->>'guest_id' as g5 \gset
select place_order(:'g5','[{"item_id":"20000000-0000-4000-8000-000000000002"}]');
select id as oi5 from order_items where guest_id=:'g5' \gset
reset role; select set_config('request.jwt.claims', json_build_object('sub',:dsup,'role','authenticated')::text, false); set role authenticated;
select staff_login('10000000-0000-4000-8000-000000000002','9999')->>'role';
select t_expect_fail(format('select accept_item(%L)', :'oi5'), 'not_allowed');
select act_as('10000000-0000-4000-8000-000000000003');
select 'acting role '||(live_snapshot()->'me'->>'role')||' real '||(live_snapshot()->'me'->>'real_role');
select accept_item(:'oi5');
select act_as('10000000-0000-4000-8000-000000000001');
select 'as owner stats orders '||(owner_stats(now()-interval '30 days', now())->'kpis'->>'orders');
select act_as(null);
select 'supervisor orders as customer: '||place_order(:'g5','[{"item_id":"20000000-0000-4000-8000-000000000001"}]');
select 'ordered_by_staff set: '||(ordered_by_staff is not null) from order_items where guest_id=:'g5' and item_id='20000000-0000-4000-8000-000000000001';
reset role; select set_config('request.jwt.claims', json_build_object('sub',:dchef,'role','authenticated')::text, false); set role authenticated;
select t_expect_fail('select act_as(''10000000-0000-4000-8000-000000000001'')','not_allowed');

\echo '--- owner'
reset role; select set_config('request.jwt.claims', json_build_object('sub',:down,'role','authenticated')::text, false); set role authenticated;
select staff_login('10000000-0000-4000-8000-000000000001','123456')->>'role';
select 'owner sees staff rows '||count(*) from staff;
select upsert_menu_item('{"category_id":3,"name_ar":"فتة","name_en":"Fattah","price":180,"stages":[{"name_ar":"تجهيز","minutes":5},{"name_ar":"تقديم","minutes":2}],"ingredients":[{"name_ar":"رز","is_core":true},{"name_ar":"ثوم"}],"modifiers":[{"name_ar":"لحمة زيادة","price":60}]}') as fattah \gset
select 'fattah parts '||(select count(*) from item_stages where item_id=:'fattah')||'/'||(select count(*) from item_ingredients where item_id=:'fattah')||'/'||(select count(*) from item_modifiers where item_id=:'fattah');
select id as ing_rice from item_ingredients where item_id=:'fattah' and is_core \gset
select upsert_menu_item(jsonb_build_object('id',:'fattah','category_id',3,'name_ar','فتة','price',190,'stages','[{"name_ar":"كله","minutes":6}]'::jsonb,'ingredients',jsonb_build_array(jsonb_build_object('id',:ing_rice,'name_ar','رز مصري','is_core',true)),'modifiers','[]'::jsonb));
select 'fattah after edit '||price||' ings '||(select string_agg(name_ar,',') from item_ingredients where item_id=:'fattah')||' active mods '||(select count(*) from item_modifiers where item_id=:'fattah' and active) from menu_items where id=:'fattah';
select set_item_flags(:'fattah', null, false);
select upsert_staff('{"name_ar":"ياسمين","name_en":"Yasmin","role":"waiter","pin":"7777"}') as newstaff \gset
select t_expect_fail('select upsert_staff(''{"name_ar":"x","role":"waiter","pin":"12"}'')','bad_pin');
select t_expect_fail('select set_staff_active(''10000000-0000-4000-8000-000000000001'', false)','cannot_disable_self');
select 'settle rider '||settle_cash('10000000-0000-4000-8000-000000000007');
select 'stats '||jsonb_pretty(owner_stats(now()-interval '7 days', now())->'kpis');
select 'channels '||((owner_stats(now()-interval '7 days', now())->'channels'))::text;
select 'export rows '||count(*) from owner_export(now()-interval '7 days', now());
update settings set vat_pct=99;
select 'direct update blocked? vat='||vat_pct from settings;
select update_settings('{"vat_pct":14,"service_pct":10}');
reset role; select set_config('request.jwt.claims', json_build_object('sub',:c4,'role','authenticated')::text, false); set role authenticated;
select t_expect_fail(format('select place_order(%L, %L::jsonb)', :'g5', jsonb_build_array(jsonb_build_object('item_id',:'fattah'))), 'item_sold_out');
\echo '--- new waiter logs in; lockout'
select staff_login(:'newstaff','7777')->>'ok';
select staff_login('10000000-0000-4000-8000-000000000006','0') from generate_series(1,5);
select t_expect_fail('select staff_login(''10000000-0000-4000-8000-000000000006'',''4444'')','locked');
\echo '--- device limit'
reset role; update settings set max_devices=1;
select set_config('request.jwt.claims', json_build_object('sub','cccccccc-0000-4000-8000-000000000009','role','authenticated')::text, false); set role authenticated;
select t_expect_fail(format('select join_table(%L,''x'')', :'t5code'), 'table_full');
\echo ALL FLOWS PASSED
\echo '--- cashier mode'
reset role; update settings set max_devices=5;
select code as t2code from dining_tables where label=2 \gset
select set_config('request.jwt.claims', json_build_object('sub',:down,'role','authenticated')::text, false); set role authenticated;
select update_settings('{"cash_handler":"cashier"}');
reset role; select set_config('request.jwt.claims', json_build_object('sub','cccccccc-0000-4000-8000-000000000011','role','authenticated')::text, false); set role authenticated;
select (join_table(:'t2code','كاشير تست'))->>'guest_id' as gk \gset
select session_id as sk from guests where id=:'gk' \gset
select place_order(:'gk','[{"item_id":"20000000-0000-4000-8000-000000000005"}]');
select 'cash pending '||request_cash(:'gk');
reset role; select set_config('request.jwt.claims', json_build_object('sub',:dwait,'role','authenticated')::text, false); set role authenticated;
select t_expect_fail(format('select collect_cash(%L, %L)', :'sk', :'gk'), 'not_allowed');
reset role; select set_config('request.jwt.claims', json_build_object('sub','bbbbbbbb-0000-4000-8000-000000000009','role','authenticated')::text, false); set role authenticated;
select staff_login('10000000-0000-4000-8000-000000000009','8888')->>'role';
select 'cashier collects '||collect_cash(:'sk', :'gk');
select close_session(:'sk');
select 'cashier debt '||app.debt('10000000-0000-4000-8000-000000000009');
\echo '--- rider pays cashier, cashier pays owner'
reset role; select set_config('request.jwt.claims', json_build_object('sub',:c3,'role','authenticated')::text, false); set role authenticated;
select start_order('delivery','نور','0100 555 0199','5 ش فؤاد، الدور 2',31.2101,29.9187,0) as d2 \gset
select :'d2'::jsonb->>'session_id' as sd2, :'d2'::jsonb->>'guest_id' as gd2 \gset
select place_order(:'gd2','[{"item_id":"20000000-0000-4000-8000-000000000001"}]');
reset role; update order_items set status='ready' where session_id=:'sd2';
select set_config('request.jwt.claims', json_build_object('sub',:ddrv,'role','authenticated')::text, false); set role authenticated;
select rider_pickup(:'sd2'); select 'rider collected '||handover(:'sd2');
select 'rider debt before '||app.debt('10000000-0000-4000-8000-000000000007');
reset role; select set_config('request.jwt.claims', json_build_object('sub','bbbbbbbb-0000-4000-8000-000000000009','role','authenticated')::text, false); set role authenticated;
select 'cashier receives from rider '||settle_cash('10000000-0000-4000-8000-000000000007');
select t_expect_fail('select settle_cash(''10000000-0000-4000-8000-000000000005'')','not_allowed');
select 'rider after '||app.debt('10000000-0000-4000-8000-000000000007')||' cashier now '||app.debt('10000000-0000-4000-8000-000000000009');
select 'snapshot debts '||(live_snapshot()->'debts')::text||' handler '||(live_snapshot()->>'cash_handler');
reset role; select set_config('request.jwt.claims', json_build_object('sub',:down,'role','authenticated')::text, false); set role authenticated;
select 'owner receives from cashier '||settle_cash('10000000-0000-4000-8000-000000000009');
select 'cashier after '||app.debt('10000000-0000-4000-8000-000000000009');
\echo '--- customer profile and history'
reset role; select set_config('request.jwt.claims', json_build_object('sub',:c1,'role','authenticated')::text, false); set role authenticated;
select save_profile('{"name":"منة","phone":"0100 555 0101","addresses":[{"label":"البيت","address":"7 ش النصر","zone_id":1}]}');
select 'profile '||(my_profile()->>'name')||' addresses '||jsonb_array_length(my_profile()->'addresses');
select 'history '||jsonb_array_length(my_orders())||' first items '||jsonb_array_length(my_orders()->0->'items');
select 'customers visible '||count(*) from customers;
reset role; select set_config('request.jwt.claims', json_build_object('sub',:c4,'role','authenticated')::text, false); set role authenticated;
select 'other customer sees profiles '||count(*) from customers;
\echo ALL CASHIER AND ACCOUNT FLOWS PASSED
\echo '--- paid means the full amount: ordering after paying reopens the balance'
reset role; update settings set cash_handler='waiter';
select code as t4code from dining_tables where label=4 \gset
select set_config('request.jwt.claims', json_build_object('sub','dddddddd-0000-4000-8000-000000000001','role','authenticated')::text, false); set role authenticated;
select (join_table(:'t4code','أ'))->>'guest_id' as ga \gset
select session_id as s4 from guests where id=:'ga' \gset
reset role; select set_config('request.jwt.claims', json_build_object('sub','dddddddd-0000-4000-8000-000000000002','role','authenticated')::text, false); set role authenticated;
select (join_table(:'t4code','ب'))->>'guest_id' as gb \gset
select place_order(:'gb','[{"item_id":"20000000-0000-4000-8000-000000000001"}]');
reset role; select set_config('request.jwt.claims', json_build_object('sub','dddddddd-0000-4000-8000-000000000001','role','authenticated')::text, false); set role authenticated;
select place_order(:'ga','[{"item_id":"20000000-0000-4000-8000-000000000002"}]');
select 'A pays '||pay_online_demo(:'ga');
select 'A paid? '||app.is_paid(:'s4', :'ga')||' table fully paid? '||app.fully_paid(:'s4');
select place_order(:'ga','[{"item_id":"20000000-0000-4000-8000-000000000001"}]');
select 'after more food A paid? '||app.is_paid(:'s4', :'ga')||' A owes '||app.amount_due((select s from sessions s where id=:'s4'), :'ga', false);
select 'A pays the rest '||pay_online_demo(:'ga');
reset role; select set_config('request.jwt.claims', json_build_object('sub','dddddddd-0000-4000-8000-000000000002','role','authenticated')::text, false); set role authenticated;
select 'B pays '||pay_online_demo(:'gb');
select 'fully paid, food not served yet, still open: '||status from sessions where id=:'s4';
reset role; update order_items set status='ready' where session_id=:'s4';
select set_config('request.jwt.claims', json_build_object('sub',:dwait,'role','authenticated')::text, false); set role authenticated;
select serve_item(id) from order_items where session_id=:'s4';
reset role;
select 'after last dish served: '||status||' code changed: '||((select code from dining_tables where label=4) <> :'t4code') from sessions where id=:'s4';
select set_config('request.jwt.claims', json_build_object('sub','dddddddd-0000-4000-8000-000000000003','role','authenticated')::text, false); set role authenticated;
select t_expect_fail(format('select join_table(%L,''x'')', :'t4code'), 'table_not_found');
\echo '--- online payments off by default'
reset role; update settings set online_payments=false;
select code as t6code from dining_tables where label=6 \gset
select set_config('request.jwt.claims', json_build_object('sub','dddddddd-0000-4000-8000-000000000004','role','authenticated')::text, false); set role authenticated;
select (join_table(:'t6code','ج'))->>'guest_id' as gc \gset
select place_order(:'gc','[{"item_id":"20000000-0000-4000-8000-000000000001","qty":3}]');
select t_expect_fail(format('select pay_online_demo(%L)', :'gc'), 'online_disabled');
\echo '--- waiter edits and cancels'
select id as oic from order_items where guest_id=:'gc' \gset
reset role; select set_config('request.jwt.claims', json_build_object('sub',:dwait,'role','authenticated')::text, false); set role authenticated;
select staff_edit_item(:'oic', 1, 'من غير سكر');
select 'edited qty '||qty||' note '||note from order_items where id=:'oic';
select staff_cancel_item(:'oic');
select 'cancelled '||status from order_items where id=:'oic';
reset role; select set_config('request.jwt.claims', json_build_object('sub',:dchef,'role','authenticated')::text, false); set role authenticated;
select t_expect_fail(format('select staff_cancel_item(%L)', :'oic'), 'not_allowed');
\echo '--- fake orders: limit, reject and block'
reset role; select set_config('request.jwt.claims', json_build_object('sub','eeeeeeee-0000-4000-8000-000000000001','role','authenticated')::text, false); set role authenticated;
select start_order('takeaway','وهمي','0111 222 3333')->>'session_id' as f1 \gset
select start_order('takeaway','وهمي','0111 222 3333')->>'session_id' as f2 \gset
select t_expect_fail('select start_order(''takeaway'',''وهمي'',''0111 222 3333'')','too_many_orders');
reset role; select set_config('request.jwt.claims', json_build_object('sub',:dwait,'role','authenticated')::text, false); set role authenticated;
select reject_order(:'f1', true, 'أوردر وهمي'); select reject_order(:'f2', false);
reset role; select set_config('request.jwt.claims', json_build_object('sub','eeeeeeee-0000-4000-8000-000000000002','role','authenticated')::text, false); set role authenticated;
select t_expect_fail('select start_order(''takeaway'',''تاني'',''+20 111 222 3333'')','phone_blocked');
reset role; select set_config('request.jwt.claims', json_build_object('sub',:down,'role','authenticated')::text, false); set role authenticated;
select 'blocked list '||count(*) from blocked_phones;
select unblock_phone('01112223333');
\echo '--- ratings only for chosen roles; report; highlights'
select update_settings('{"rate_roles":["chef"]}');
reset role; select set_config('request.jwt.claims', json_build_object('sub',:c1,'role','authenticated')::text, false); set role authenticated;
select rate(:'g1', '{}'::jsonb, jsonb_build_object('10000000-0000-4000-8000-000000000006',1,'10000000-0000-4000-8000-000000000003',5));
reset role;
select 'waiter rating stored (should be 0): '||count(*) from staff_ratings where guest_id=:'g1' and staff_id='10000000-0000-4000-8000-000000000006';
select set_config('request.jwt.claims', json_build_object('sub',:down,'role','authenticated')::text, false); set role authenticated;
select 'report waiter Ahmed '||(staff_report(now()-interval '1 day', now()+interval '1 minute')->'10000000-0000-4000-8000-000000000005')::text;
select 'report chef Karim cooked '||(staff_report(now()-interval '1 day', now()+interval '1 minute')->'10000000-0000-4000-8000-000000000003'->>'cooked');
reset role; select set_config('request.jwt.claims', json_build_object('sub',:c4,'role','authenticated')::text, false); set role authenticated;
select 'highlights popular '||jsonb_array_length(menu_highlights()->'popular')||' top rated '||jsonb_array_length(menu_highlights()->'top_rated');
select t_expect_fail('select staff_report(now()-interval ''1 day'', now())','not_allowed');
select t_expect_fail('select bootstrap_owner(''x'')','permission denied');
reset role;
select t_expect_fail('select bootstrap_owner(''x'')','owner_exists');
\echo ALL OPERATIONS FLOWS PASSED

\echo '--- first PIN chosen by the person, owner resets'
select set_config('request.jwt.claims', json_build_object('sub',:down,'role','authenticated')::text, false); set role authenticated;
select upsert_staff('{"name_ar":"جديد","role":"waiter"}') as newbie \gset
select 'needs pin '||needs_pin from staff_public where id=:'newbie';
reset role; select set_config('request.jwt.claims', json_build_object('sub','eeeeeeee-0000-4000-8000-000000000009','role','authenticated')::text, false); set role authenticated;
select t_expect_fail(format('select staff_login(%L,''1234'')', :'newbie'),'pin_not_set');
select t_expect_fail(format('select set_first_pin(%L,''12'')', :'newbie'),'bad_pin');
select 'first pin '||(set_first_pin(:'newbie','4321')->>'ok');
select t_expect_fail(format('select set_first_pin(%L,''9999'')', :'newbie'),'pin_already_set');
select 'login after first pin '||(staff_login(:'newbie','4321')->>'ok');
select t_expect_fail(format('select reset_pin(%L)', :'newbie'),'not_allowed');
reset role; select set_config('request.jwt.claims', json_build_object('sub',:down,'role','authenticated')::text, false); set role authenticated;
select reset_pin(:'newbie');
reset role;
select 'after reset: needs pin '||needs_pin||', devices '||(select count(*) from device_logins where staff_id=:'newbie') from staff_public where id=:'newbie';
\echo ALL FIRST PIN FLOWS PASSED

\echo '--- delivery by location'
select set_config('request.jwt.claims', json_build_object('sub','eeeeeeee-0000-4000-8000-000000000011','role','authenticated')::text, false); set role authenticated;
select 'near '||(delivery_quote(31.2101, 29.9187)->>'distance_km')||' km fee '||(delivery_quote(31.2101, 29.9187)->>'fee');
select 'mid '||(delivery_quote(31.2301, 29.9187)->>'distance_km')||' km fee '||(delivery_quote(31.2301, 29.9187)->>'fee');
select t_expect_fail('select delivery_quote(31.40, 29.9187)','too_far');
select t_expect_fail('select start_order(''delivery'',''بعيد'',''0109 555 0000'',''ش بعيد جداً'',31.40,29.9187)','too_far');
select t_expect_fail('select start_order(''delivery'',''مفيش'',''0109 555 0001'',''ش بدون مكان'')','bad_location');
reset role;
select 'stored distance '||distance_km||' lat '||lat from sessions where customer_name='نور';
update settings set restaurant_lat = null;
select set_config('request.jwt.claims', json_build_object('sub','eeeeeeee-0000-4000-8000-000000000011','role','authenticated')::text, false); set role authenticated;
select t_expect_fail('select delivery_quote(31.21, 29.91)','no_restaurant_location');
reset role;
\echo ALL LOCATION FLOWS PASSED

\echo '--- PIN-less staff, rating sheet, live dashboard'
select set_config('request.jwt.claims', json_build_object('sub','eeeeeeee-0000-4000-8000-000000000021','role','authenticated')::text, false); set role authenticated;
select 'pinless login '||(staff_login('10000000-0000-4000-8000-000000000003', null)->>'ok');
select 'pinless listed needs_pin '||needs_pin||' required '||pin_required from staff_public where id='10000000-0000-4000-8000-000000000003';
select t_expect_fail('select set_first_pin(''10000000-0000-4000-8000-000000000003'',''1234'')','no_pin_needed');
select 'pin still checked '||(staff_login('10000000-0000-4000-8000-000000000004', '0000')->>'ok');
reset role;
select set_config('request.jwt.claims', json_build_object('sub',:down,'role','authenticated')::text, false); set role authenticated;
select t_expect_fail('select set_pin_required(''10000000-0000-4000-8000-000000000001'', false)','owner_needs_pin');
select set_pin_required('10000000-0000-4000-8000-000000000004', false);
select 'kpis '||(owner_stats(now() - interval '1 day', now() + interval '1 minute')->'kpis')::text;
reset role;
select g.id as rg, g.user_id as ru from guests g join sessions s on s.id = g.session_id where exists (select 1 from order_items oi where oi.guest_id = g.id and oi.status = 'served') and g.user_id is not null and s.status = 'closed' order by s.opened_at desc limit 1 \gset
select set_config('request.jwt.claims', json_build_object('sub',:'ru','role','authenticated')::text, false); set role authenticated;
select 'sheet items '||jsonb_array_length(rating_sheet(:'rg')->'items')||' served_by '||jsonb_array_length(rating_sheet(:'rg')->'served_by');
reset role;
\echo '--- waiter: guests and split into parts'
reset role;
select id as tfree from dining_tables t where active and not exists (select 1 from sessions s where s.table_id = t.id and s.status = 'open') order by label limit 1 \gset
select id as dish from menu_items where active and available order by price limit 1 \gset
select set_config('request.jwt.claims', json_build_object('sub','eeeeeeee-0000-4000-8000-000000000031','role','authenticated')::text, false); set role authenticated;
select staff_login('10000000-0000-4000-8000-000000000005', null) is not null as waiter_in;
select open_walkin(:tfree) as ws \gset
select staff_add_guest(:'ws', 'منى') as g2 \gset
select staff_add_guest(:'ws', 'زائد') as g3 \gset
select staff_remove_guest(:'g3');
select id as g1 from guests where session_id = :'ws' and id <> :'g2' limit 1 \gset
select waiter_order(:'ws', :'g1', null, jsonb_build_array(jsonb_build_object('item_id', :'dish', 'qty', 2, 'modifier_ids', '[]'::jsonb, 'removed_ids', '[]'::jsonb, 'share_with', jsonb_build_array(:'g2'), 'course', 3)));
select t_expect_fail(format('select staff_remove_guest(%L)', :'g2'), 'guest_has_orders');
select set_split_parts(:'ws', 3);
select collect_part(:'ws', 1) as p1 \gset
select t_expect_fail(format('select collect_part(%L, 1)', :'ws'), 'already_paid');
select collect_part(:'ws', 2) as p2 \gset
select collect_part(:'ws', 3) as p3 \gset
reset role;
select 'parts '||:p1||' + '||:p2||' + '||:p3||' = '||(:p1 + :p2 + :p3)||' total '||(app.bill(:'ws')->>'total')||' paid '||app.fully_paid(:'ws');
select case when abs((:p1 + :p2 + :p3) - (app.bill(:'ws')->>'total')::numeric) < 0.001 then 'parts exact' else 'PARTS MISMATCH' end;
\echo ALL DEMO READY FLOWS PASSED
