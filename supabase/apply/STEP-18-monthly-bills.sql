-- =====================================================================
-- SINDIICAT · 025 · Monthly bills (fixed costs paid every month)
-- HQ rent, Mahendra's salary, light bill, internet… Partners keep the list.
-- Each month every bill shows: upcoming / due soon / overdue / waiting for
-- approval / paid. "Pay" records a normal expense (bill photo + the usual
-- approval rules), so the books, P&L and reports stay exactly as before.
-- Partners get a reminder on the due day and every morning while overdue.
-- =====================================================================

create table if not exists monthly_bills (
  id          bigint generated always as identity primary key,
  name        text not null check (length(trim(name)) between 2 and 60),
  category    text not null default 'rent',
  amount      numeric(12, 2) not null check (amount >= 0),
  due_day     int not null check (due_day between 1 and 28),
  note        text,
  active      boolean not null default true,
  created_by  uuid references members(id),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz
);
alter table monthly_bills enable row level security;
drop policy if exists monthly_bills_read on monthly_bills;
create policy monthly_bills_read on monthly_bills for select to authenticated using (is_partner());
grant select on monthly_bills to authenticated;
drop trigger if exists audit_monthly_bills on monthly_bills;
create trigger audit_monthly_bills after insert or update or delete on monthly_bills for each row execute function write_audit();

-- add / change / stop a bill (partners only)
create or replace function save_monthly_bill(p jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare
  m members := current_member();
  v_id bigint := nullif(p->>'id', '')::bigint;
  v_name text := nullif(trim(p->>'name'), '');
  v_amount numeric := nullif(p->>'amount', '')::numeric;
  v_day int := nullif(p->>'due_day', '')::int;
  v_cat text := coalesce(nullif(trim(p->>'category'), ''), 'rent');
begin
  if m.id is null or m.role <> 'partner' then raise exception 'Only partners can change monthly bills.'; end if;
  if v_name is null then raise exception 'Write what the bill is for (for example HQ rent).'; end if;
  if v_amount is null or v_amount < 0 then raise exception 'Enter the monthly amount.'; end if;
  if v_day is null or v_day not between 1 and 28 then raise exception 'Pick the due date: a day from 1 to 28.'; end if;
  if exists (select 1 from monthly_bills where active and lower(name) = lower(v_name) and id is distinct from v_id) then
    raise exception '% is already in the list. Edit that one instead.', v_name;
  end if;
  if v_id is null then
    insert into monthly_bills (name, category, amount, due_day, note, created_by)
    values (v_name, v_cat, v_amount, v_day, nullif(trim(p->>'note'), ''), m.id) returning id into v_id;
  else
    update monthly_bills set name = v_name, category = v_cat, amount = v_amount, due_day = v_day, note = nullif(trim(p->>'note'), ''),
      active = coalesce((p->>'active')::boolean, active), updated_at = now()
    where id = v_id;
    if not found then raise exception 'Bill not found.'; end if;
  end if;
  return v_id;
end $$;
revoke execute on function save_monthly_bill(jsonb) from public, anon;
grant execute on function save_monthly_bill(jsonb) to authenticated;

-- this month's list with the state of every bill (partners only)
create or replace function monthly_bill_board(p_month date default null)
returns table (id bigint, name text, category text, amount numeric, due_day int, note text, active boolean,
               due_date date, status text, request_id bigint, paid_amount numeric, paid_on date)
language plpgsql stable security definer set search_path = public as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_month date := date_trunc('month', coalesce(p_month, v_today))::date;
begin
  if not is_partner() then raise exception 'Partners only.'; end if;
  return query
  with pay as (
    select distinct on ((r.payload->>'monthly_bill_id')::bigint)
      (r.payload->>'monthly_bill_id')::bigint as bill_id, r.id as rid, r.status::text as st, r.amount as amt,
      (coalesce(r.decided_at, r.created_at) at time zone 'Asia/Kolkata')::date as on_day
    from requests r
    where r.type = 'expense' and r.status in ('pending', 'approved')
      and r.payload ? 'monthly_bill_id' and (r.payload->>'bill_month')::date = v_month
    order by (r.payload->>'monthly_bill_id')::bigint, (r.status = 'approved') desc, r.id desc
  )
  select b.id, b.name, b.category, b.amount, b.due_day, b.note, b.active,
         (v_month + (b.due_day - 1))::date,
         case when pay.st = 'approved' then 'paid'
              when pay.st = 'pending' then 'waiting'
              when (v_month + (b.due_day - 1)) < v_today then 'overdue'
              when (v_month + (b.due_day - 1)) <= v_today + 3 then 'due_soon'
              else 'upcoming' end,
         pay.rid, pay.amt, case when pay.st = 'approved' then pay.on_day end
  from monthly_bills b left join pay on pay.bill_id = b.id
  where b.active or pay.rid is not null
  order by b.active desc, b.due_day, b.name;
end $$;
revoke execute on function monthly_bill_board(date) from public, anon;
grant execute on function monthly_bill_board(date) to authenticated;

-- morning reminder to partners: bills due today and bills overdue (runs daily on the server)
create or replace function remind_monthly_bills() returns int
language plpgsql security definer set search_path = public as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_month date := date_trunc('month', v_today)::date;
  v_due text; v_over text; v_n int := 0; v_amt numeric;
begin
  perform set_config('zs.internal', 'on', true);
  with st as (
    select b.name, b.amount, (v_month + (b.due_day - 1))::date as due
    from monthly_bills b
    where b.active and not exists (
      select 1 from requests r where r.type = 'expense' and r.status in ('pending', 'approved')
        and (r.payload->>'monthly_bill_id')::bigint = b.id and (r.payload->>'bill_month')::date = v_month)
  )
  select string_agg(name, ', ' order by name) filter (where due = v_today),
         string_agg(name, ', ' order by due) filter (where due < v_today),
         count(*) filter (where due <= v_today), sum(amount) filter (where due <= v_today)
  into v_due, v_over, v_n, v_amt from st;
  if coalesce(v_n, 0) = 0 then return 0; end if;
  insert into notifications (kind, title, body, amount, audience)
  values ('payment', case when v_n = 1 then 'Monthly bill to pay' else v_n || ' monthly bills to pay' end,
          concat_ws(' · ', case when v_due is not null then 'Due today: ' || v_due end, case when v_over is not null then 'Overdue: ' || v_over end),
          v_amt, 'partners');
  return v_n;
end $$;
revoke execute on function remind_monthly_bills() from public, anon, authenticated;

-- every morning 9:30 IST (04:00 UTC) on the real server; the update helper also sets this timer
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    begin
      perform cron.schedule('sindiicat-monthly-bills', '0 4 * * *', 'select public.remind_monthly_bills()');
    exception when others then raise notice 'timer will be set by the update helper';
    end;
  end if;
end $$;
notify pgrst, 'reload schema';
