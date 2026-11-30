-- =====================================================================
-- SINDIICAT · Strong approval alerts + reminders every 20 minutes
-- · approval and order alerts stay on the phone screen until tapped
-- · every 20 minutes, each partner who has not voted on a pending request
--   gets a reminder on all their phones, until they approve or reject
-- · my_alert_devices(): how many phones have alerts on for me (app shows a warning at 0)
-- =====================================================================

alter table push_outbox add column if not exists strong boolean not null default false;
alter table push_outbox add column if not exists tag text;

create or replace function notif_to_push() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform set_config('zs.internal', 'on', true);
  insert into push_outbox (audience, title, body, url, strong, tag)
  values (new.audience, new.title,
          concat_ws(' · ', case when new.amount is not null then '₹' || trim(to_char(new.amount, 'FM99,99,99,990')) end, new.body),
          'admin/', new.kind in ('approval', 'order', 'payment'), null);
  return null;
end $$;

create or replace function remind_pending_approvals() returns int
language plpgsql security definer set search_path = public as $$
declare
  p record; v_sent int := 0; v_first record; v_n int;
begin
  perform set_config('zs.internal', 'on', true);
  for p in select m.id, m.name from members m where m.role = 'partner' and m.active loop
    select count(*) into v_n
    from requests r
    where r.status = 'pending' and r.required_approvals > 0
      and r.created_at < now() - interval '15 minutes'
      and not exists (select 1 from votes v where v.request_id = r.id and v.member_id = p.id);
    continue when v_n = 0;
    select r.id, r.type, r.amount, r.description, coalesce(rb.name, 'someone') as by_name, r.created_at into v_first
    from requests r left join members rb on rb.id = r.raised_by
    where r.status = 'pending' and r.required_approvals > 0
      and r.created_at < now() - interval '15 minutes'
      and not exists (select 1 from votes v where v.request_id = r.id and v.member_id = p.id)
    order by r.created_at limit 1;
    insert into push_outbox (subscription_id, title, body, url, strong, tag)
    select s.id,
           case when v_n = 1 then 'Waiting for your approval' else v_n || ' approvals waiting for you' end,
           concat_ws(' · ', '#' || v_first.id || ' ' || replace(initcap(v_first.type::text), '_', ' '),
                     case when v_first.amount is not null then '₹' || trim(to_char(v_first.amount, 'FM99,99,99,990')) end,
                     left(v_first.description, 80), 'by ' || v_first.by_name,
                     'waiting ' || (extract(epoch from now() - v_first.created_at) / 60)::int || ' min')
           || case when v_n > 1 then ' (+' || (v_n - 1) || ' more)' else '' end,
           'admin/', true, 'zs-remind'
    from push_subscriptions s where s.member_id = p.id and s.failed_at is null;
    get diagnostics v_n = row_count;
    v_sent := v_sent + v_n;
  end loop;
  return v_sent;
end $$;
revoke execute on function remind_pending_approvals() from public, anon, authenticated;
revoke execute on function notif_to_push() from public, anon, authenticated;

create or replace function my_alert_devices() returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from push_subscriptions where member_id = (current_member()).id and failed_at is null
$$;
revoke execute on function my_alert_devices() from public, anon;
grant execute on function my_alert_devices() to authenticated;

-- every 20 minutes on the real server (pg_cron); the server's update helper also sets this timer
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    begin
      perform cron.schedule('sindiicat-approval-reminders', '*/20 * * * *', 'select public.remind_pending_approvals()');
    exception when others then raise notice 'timer will be set by the update helper';
    end;
  end if;
end $$;
notify pgrst, 'reload schema';
