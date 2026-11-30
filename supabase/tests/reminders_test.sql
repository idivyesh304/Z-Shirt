-- Approval reminders: only partners who have not voted, only on pending requests, every phone they own.
\set ON_ERROR_STOP 1
\set as_aaryak 'reset role; select set_config(''request.jwt.claim.sub'', (select id::text from auth.users where email=''aaryak@example.com''), false); set role authenticated;'
reset role;
select set_config('zs.internal', 'on', false);
delete from push_outbox;
insert into push_subscriptions (endpoint, p256dh, auth_key, member_id)
select 'https://push.example/' || m.name || '/' || g, 'k', 'a', m.id from members m, generate_series(1, 2) g where m.active
on conflict do nothing;
select set_config('zs.internal', 'off', false);
:as_aaryak
select raise_request('capital_in', 50000, 'Aaryak adds money', 'x/proof.png', jsonb_build_object('partner_id', (current_member()).id)) as rid \gset
reset role;
select set_config('zs.internal', 'on', false);
update requests set created_at = now() - interval '25 minutes' where id = :rid;
select set_config('zs.internal', 'off', false);
do $$
declare v_sent int; v_bad int; v_strong int;
begin
  delete from push_outbox where true;
  v_sent := remind_pending_approvals();
  -- Aaryak raised it (his yes counted); Ayush, Devanshi, Jigar have 2 phones each = 6; Mahendra never
  select count(*) into v_bad from push_outbox o join push_subscriptions s on s.id = o.subscription_id join members m on m.id = s.member_id
    where m.role <> 'partner' or m.email = 'aaryak@example.com';
  if v_bad > 0 then raise exception 'reminder went to the raiser or the employee'; end if;
  if (select count(distinct s.member_id) from push_outbox o join push_subscriptions s on s.id = o.subscription_id) <> 3 then raise exception 'expected 3 partners reminded, got %', (select count(distinct s.member_id) from push_outbox o join push_subscriptions s on s.id = o.subscription_id); end if;
  if v_sent <> 6 then raise exception 'expected 6 phones, got %', v_sent; end if;
  select count(*) into v_strong from push_outbox where strong and tag = 'zs-remind';
  if v_strong <> 6 then raise exception 'reminders must be strong'; end if;
  raise notice '  ✓ the 3 partners who have not voted get a strong reminder on every phone; raiser and employee do not';
end $$;
:as_aaryak
reset role;
select set_config('request.jwt.claim.sub', (select id::text from auth.users where email='ayush@example.com'), false); set role authenticated;
select cast_vote(:rid, 'approve', 'ok');
reset role;
do $$
begin
  delete from push_outbox where true;
  perform remind_pending_approvals();
  if exists (select 1 from push_outbox o join push_subscriptions s on s.id = o.subscription_id join members m on m.id = s.member_id where m.email = 'ayush@example.com')
    then raise exception 'Ayush voted but still reminded'; end if;
  if (select count(distinct s.member_id) from push_outbox o join push_subscriptions s on s.id = o.subscription_id) <> 2 then raise exception 'expected 2 still reminded'; end if;
  raise notice '  ✓ after voting, that partner stops getting reminders';
end $$;
select set_config('request.jwt.claim.sub', (select id::text from auth.users where email='devanshi@example.com'), false); set role authenticated;
select cast_vote(:rid, 'reject', 'not now');
reset role;
do $$
begin
  delete from push_outbox where true;
  perform remind_pending_approvals();
  if exists (select 1 from push_outbox where tag = 'zs-remind') then raise exception 'rejected request still reminding'; end if;
  raise notice '  ✓ once rejected (or approved), reminders stop for everyone';
end $$;
do $$
begin
  perform set_config('zs.internal', 'on', true);
  delete from push_outbox where true;
  insert into notifications (kind, title, body, audience) values ('approval', 'Approval needed: test', 'x', 'partners');
  if not (select strong from push_outbox order by id desc limit 1) then raise exception 'approval alert not strong'; end if;
  raise notice '  ✓ approval alerts are strong (stay on screen until tapped)';
end $$;
select set_config('request.jwt.claim.sub', (select id::text from auth.users where email='jigar@example.com'), false); set role authenticated;
do $$ begin if my_alert_devices() <> 2 then raise exception 'device count wrong'; end if; raise notice '  ✓ app can tell a partner whether alerts are on'; end $$;
reset role;
do $$ begin raise notice 'ALL REMINDER RULES PASSED'; end $$;
