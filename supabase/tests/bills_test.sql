-- SINDIICAT · Monthly bills (fixed costs)
\set ON_ERROR_STOP on
\set QUIET on
\o /dev/null
\set as_aaryak   'reset role; select set_config(''request.jwt.claim.sub'', (select id::text from auth.users where email=''aaryak@example.com''), false); set role authenticated;'
\set as_ayush    'reset role; select set_config(''request.jwt.claim.sub'', (select id::text from auth.users where email=''ayush@example.com''), false); set role authenticated;'
\set as_mahendra 'reset role; select set_config(''request.jwt.claim.sub'', (select id::text from auth.users where email=''mahendra@example.com''), false); set role authenticated;'

\echo '\n== B1. Partners keep the list =='
:as_aaryak
select save_monthly_bill('{"name":"HQ rent","category":"rent","amount":18000,"due_day":5}'::jsonb) as b_rent \gset
select save_monthly_bill('{"name":"Internet","category":"rent","amount":999,"due_day":28}'::jsonb) as b_net \gset
select save_monthly_bill('{"name":"Mahendra salary","category":"salary","amount":15000,"due_day":1}'::jsonb) as b_sal \gset
select t.expect_error('select save_monthly_bill(''{"name":"Light bill","amount":2500,"due_day":31}''::jsonb)', 'day from 1 to 28');
select t.expect_error('select save_monthly_bill(''{"name":"Light bill","due_day":10}''::jsonb)', 'monthly amount');
select t.expect_error('select save_monthly_bill(''{"name":"hq rent","amount":1,"due_day":3}''::jsonb)', 'already in the list');
select t.eq('three bills on the board', (select count(*) from monthly_bill_board()), 3::bigint);
select t.eq('due date is in this month', (select due_date from monthly_bill_board() where id = :b_rent), (date_trunc('month', today_ist())::date + 4));
:as_mahendra
select t.eq('Mahendra cannot see the bills (salary is in it)', (select count(*) from monthly_bills), 0::bigint);
select t.expect_error('select * from monthly_bill_board()', 'Partners only');
select t.expect_error('select save_monthly_bill(''{"name":"Tea","amount":500,"due_day":3}''::jsonb)', 'Only partners');

\echo '\n== B2. Paying a bill is a normal expense =='
:as_aaryak
select raise_request('expense', 999, 'Internet · this month', 'x/net.jpg',
  jsonb_build_object('category', 'rent', 'monthly_bill_id', :b_net, 'bill_month', date_trunc('month', today_ist())::date)) as r_net \gset
select t.eq('small bill: recorded straight away and marked paid', (select status from monthly_bill_board() where id = :b_net), 'paid');
select t.eq('it is in the books', (select count(*) from ledger where request_id = :r_net), 1::bigint);
select raise_request('expense', 18000, 'HQ rent · this month', 'x/rent.jpg',
  jsonb_build_object('category', 'rent', 'monthly_bill_id', :b_rent, 'bill_month', date_trunc('month', today_ist())::date)) as r_rent \gset
select t.eq('bigger bill waits for approval', (select status from monthly_bill_board() where id = :b_rent), 'waiting');
select t.eq('next month starts unpaid again', (select status from monthly_bill_board((date_trunc('month', today_ist()) + interval '1 month')::date) where id = :b_rent), 'upcoming');

\echo '\n== B3. Reminders and stopping a bill =='
reset role;
select set_config('zs.internal', 'on', false);
delete from notifications where title like '%monthly bill%';
select set_config('zs.internal', 'off', false);
select remind_monthly_bills() as n_due \gset
select t.eq('reminder only for unpaid bills that are due (salary, due on the 1st)', :n_due, 1);
select t.eq('partners get it as a strong alert', (select kind || '/' || audience from notifications order by id desc limit 1), 'payment/partners');
:as_aaryak
select save_monthly_bill(jsonb_build_object('id', :b_sal, 'name', 'Mahendra salary', 'category', 'salary', 'amount', 15000, 'due_day', 1, 'active', false));
select t.eq('stopped bill leaves the board', (select count(*) from monthly_bill_board() where id = :b_sal), 0::bigint);
\o
\echo '\nALL MONTHLY BILL RULES PASSED ✅'
