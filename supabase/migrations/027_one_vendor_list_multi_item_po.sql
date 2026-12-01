-- =====================================================================
-- SINDIICAT · 027 · One vendor list + many items in one garment PO
-- A. A vendor visit marked "Shortlist" becomes a PO vendor by itself
--    (same name, phone, address, GSTIN). "Not for us" switches it off.
-- B. A vendor can do many kinds of work (oversized tees, regular tees,
--    hoodies, DTF, embroidery, patchwork, other) instead of just one.
-- C. "Plain T-shirts" and "Garment manufacturing" become one: Garments.
--    Old plain-tee POs stay as they are; their terms move to Garments.
-- D. A garment PO can carry many items (50+), each with its own spec.
--    Saved styles and saved size charts make the next PO quick.
-- =====================================================================

-- ---------------------------------------------------------------- B. what a vendor does
alter table vendors add column if not exists works text[] not null default '{}';

create or replace function vendor_works_ok(w text[]) returns boolean language sql immutable as $$
  select coalesce(array_length(w, 1), 0) > 0
     and w <@ array['oversized', 'regular', 'hoodie', 'dtf', 'embroidery', 'patchwork', 'other']
$$;

-- the main work decides the code prefix and the old category
create or replace function works_category(w text[]) returns text language sql immutable as $$
  select case when w && array['oversized', 'regular', 'hoodie'] then 'garment'
              when 'dtf' = any(w) then 'dtf' when 'embroidery' = any(w) then 'embroidery'
              when 'patchwork' = any(w) then 'patchwork' else 'other' end
$$;

create or replace function category_works(p_cat text) returns text[] language sql immutable as $$
  select case p_cat when 'plain' then array['oversized', 'regular', 'hoodie'] when 'garment' then array['oversized', 'regular', 'hoodie']
                    when 'dtf' then array['dtf'] when 'embroidery' then array['embroidery'] when 'patchwork' then array['patchwork']
                    else array['other'] end
$$;

create or replace function vendor_prefix(p_cat text) returns text language sql immutable as $$
  select case p_cat when 'plain' then 'PT' when 'garment' then 'GM' when 'dtf' then 'DTF' when 'embroidery' then 'EMB' when 'patchwork' then 'PCH' else 'OTH' end
$$;

-- next free code for a category (never clashes, whatever codes exist)
create or replace function next_vendor_code(p_cat text) returns text
language plpgsql security definer set search_path = public as $$
declare pre text := 'SV-' || vendor_prefix(p_cat) || '-'; n int;
begin
  select coalesce(max(nullif(regexp_replace(code, '^.*-', ''), '')::int), 0) + 1 into n
  from vendors where code like pre || '%' and regexp_replace(code, '^.*-', '') ~ '^[0-9]+$';
  return pre || lpad(n::text, 3, '0');
end $$;

select set_config('zs.internal', 'on', false);
update vendors set works = category_works(category) where coalesce(array_length(works, 1), 0) = 0;
select set_config('zs.internal', 'off', false);

-- ---------------------------------------------------------------- C. plain tees + garments = Garments
select set_config('zs.internal', 'on', false);
-- these two are already in the garment terms (term 10)
update po_terms set active = false
 where po_type = 'plain' and body in ('Shade variation within the same lot is not accepted.', 'No vendor labels or branding on the garments.');
update po_terms set po_type = 'garment', sort = 20 + sort where po_type = 'plain' and active;
select set_config('zs.internal', 'off', false);

-- ---------------------------------------------------------------- B. save a vendor with many works
create or replace function save_vendor(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  m members := current_member();
  v vendors;
  v_id bigint := nullif(p->>'id', '')::bigint;
  v_works text[];
  v_cat text;
  v_gst text := upper(regexp_replace(coalesce(p->>'gstin', ''), '\s', '', 'g'));
  v_state text := nullif(trim(coalesce(p->>'state_code', '')), '');
begin
  if m.id is null then raise exception 'Members only.'; end if;
  if jsonb_typeof(p->'works') = 'array' then
    v_works := array(select distinct x from jsonb_array_elements_text(p->'works') x where trim(x) <> '' order by 1);
  elsif coalesce(p->>'category', '') <> '' then
    v_works := category_works(p->>'category');
  end if;
  if not vendor_works_ok(v_works) then raise exception 'Tick what this vendor makes or does for us.'; end if;
  if coalesce(length(trim(p->>'name')), 0) < 2 then raise exception 'Write the vendor''s business name.'; end if;
  if coalesce(trim(p->>'phone'), '') !~ '^[0-9+ -]{10,15}$' then raise exception 'Enter the vendor''s phone number.'; end if;
  if v_gst <> '' then
    if not gstin_ok(v_gst) then raise exception 'This GSTIN is not valid. Check all 15 characters.'; end if;
    v_state := substr(v_gst, 1, 2);
    if exists (select 1 from vendors where gstin = v_gst and id is distinct from v_id) then raise exception 'A vendor with this GSTIN already exists.'; end if;
  end if;
  if v_state is null or not exists (select 1 from gst_states where code = v_state) then raise exception 'Choose the vendor''s state.'; end if;

  perform set_config('zs.internal', 'on', true);
  if v_id is null then
    v_cat := works_category(v_works);
    insert into vendors (code, category, works, name, contact_person, phone, email, gstin, pan, state_code, address, city, pincode,
                         bank_name, bank_account, ifsc, upi, payment_terms, notes, created_by)
    values (next_vendor_code(v_cat), v_cat, v_works, trim(p->>'name'), nullif(trim(p->>'contact_person'), ''), trim(p->>'phone'), nullif(trim(p->>'email'), ''),
            nullif(v_gst, ''), case when v_gst <> '' then substr(v_gst, 3, 10) else nullif(upper(trim(p->>'pan')), '') end, v_state,
            nullif(trim(p->>'address'), ''), nullif(trim(p->>'city'), ''), nullif(trim(p->>'pincode'), ''),
            nullif(trim(p->>'bank_name'), ''), nullif(trim(p->>'bank_account'), ''), nullif(upper(trim(p->>'ifsc')), ''), nullif(trim(p->>'upi'), ''),
            nullif(trim(p->>'payment_terms'), ''), nullif(trim(p->>'notes'), ''), m.id)
    returning * into v;
    perform _notify('stock', 'New vendor ' || v.code || ' · ' || v.name, 'Added by ' || m.name, null, null, false, 'partners');
  else
    select * into v from vendors where id = v_id for update;
    if v.id is null then raise exception 'Vendor not found.'; end if;
    if not is_partner() and v.created_by is distinct from m.id then raise exception 'Only partners can edit this vendor.'; end if;
    update vendors set works = v_works,   -- the code never changes
      name = trim(p->>'name'), contact_person = nullif(trim(p->>'contact_person'), ''), phone = trim(p->>'phone'), email = nullif(trim(p->>'email'), ''),
      gstin = nullif(v_gst, ''), pan = case when v_gst <> '' then substr(v_gst, 3, 10) else nullif(upper(trim(p->>'pan')), '') end, state_code = v_state,
      address = nullif(trim(p->>'address'), ''), city = nullif(trim(p->>'city'), ''), pincode = nullif(trim(p->>'pincode'), ''),
      bank_name = nullif(trim(p->>'bank_name'), ''), bank_account = nullif(trim(p->>'bank_account'), ''), ifsc = nullif(upper(trim(p->>'ifsc')), ''),
      upi = nullif(trim(p->>'upi'), ''), payment_terms = nullif(trim(p->>'payment_terms'), ''), notes = nullif(trim(p->>'notes'), ''),
      active = coalesce((p->>'active')::boolean, active), updated_at = now()
    where id = v_id returning * into v;
  end if;
  return jsonb_build_object('id', v.id, 'code', v.code);
end $$;

-- ---------------------------------------------------------------- A. shortlisted visit = PO vendor
-- what a visited vendor does, from the ticks made at the factory
create or replace function visit_works(p_kind text, p_ticks text[]) returns text[]
language plpgsql immutable as $$
declare w text[] := '{}'; t text[] := coalesce(p_ticks, '{}');
begin
  if t && array['Oversized tee', 'Drop shoulder', 'Acid / washed tees', 'Blank tees (ready stock)'] then w := w || 'oversized'::text; end if;
  if t && array['Regular fit tee', 'Polo', 'Women / crop fit', 'Kids'] then w := w || 'regular'::text; end if;
  if t && array['Hoodie', 'Sweatshirt'] then w := w || 'hoodie'::text; end if;
  if p_kind in ('Own factory', 'Trader / wholesaler', 'Job worker (stitching)') and not (w && array['oversized', 'regular', 'hoodie']) then
    w := w || array['oversized', 'regular', 'hoodie'];
  end if;
  if 'DTF' = any(t) then w := w || 'dtf'::text; end if;
  if 'Embroidery' = any(t) then w := w || 'embroidery'::text; end if;
  if 'Patch / applique' = any(t) then w := w || 'patchwork'::text; end if;
  if coalesce(array_length(w, 1), 0) = 0 then w := array['other']; end if;
  return array(select distinct x from unnest(w) x order by 1);
end $$;

create or replace function visit_to_vendor() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v vendors;
  v_gst text := upper(regexp_replace(coalesce(new.facts->>'gstin', ''), '\s', '', 'g'));
  v_works text[] := visit_works(new.kind, new.ticks);
  v_cat text;
begin
  if not gstin_ok(v_gst) then v_gst := null; end if;
  perform set_config('zs.internal', 'on', true);

  if new.verdict = 'shortlist' then
    if new.vendor_id is null then
      -- already a PO vendor with this GSTIN or this name? link to it
      select * into v from vendors where (v_gst is not null and gstin = v_gst) or lower(trim(name)) = lower(trim(new.name))
       order by (gstin = v_gst) desc nulls last, id limit 1;
      if v.id is null then
        v_cat := works_category(v_works);
        insert into vendors (code, category, works, name, contact_person, phone, email, gstin, pan, state_code, address, city,
                             payment_terms, notes, created_by)
        values (next_vendor_code(v_cat), v_cat, v_works, trim(new.name), new.contact_person, coalesce(new.phone, new.whatsapp), new.email,
                v_gst, substr(v_gst, 3, 10), case when v_gst is not null then substr(v_gst, 1, 2) end, new.address, new.city,
                new.facts->>'payment', 'From vendor visit on ' || to_char(new.visited_on, 'DD Mon YYYY'), coalesce(new.updated_by, new.created_by))
        returning * into v;
        perform _notify('stock', 'New PO vendor ' || v.code || ' · ' || v.name, 'Shortlisted after the vendor visit in ' || new.city, null, null, false, 'partners');
      end if;
      new.vendor_id := v.id;
    end if;
    -- keep the PO vendor up to date with what we learn on later visits (never overwrite what is filled)
    update vendors set active = true,
      works = array(select distinct x from unnest(works || v_works) x where x <> 'other' or not ((works || v_works) && array['oversized', 'regular', 'hoodie', 'dtf', 'embroidery', 'patchwork']) order by 1),
      contact_person = coalesce(contact_person, new.contact_person), phone = coalesce(phone, new.phone, new.whatsapp),
      email = coalesce(email, new.email), address = coalesce(address, new.address), city = coalesce(city, new.city),
      gstin = coalesce(gstin, case when v_gst is not null and not exists (select 1 from vendors x where x.gstin = v_gst) then v_gst end),
      updated_at = now()
    where id = new.vendor_id;
    update vendors set pan = coalesce(pan, substr(gstin, 3, 10)), state_code = coalesce(state_code, substr(gstin, 1, 2))
    where id = new.vendor_id and gstin is not null;
  elsif new.verdict = 'no' and new.vendor_id is not null and tg_op = 'UPDATE' and old.verdict is distinct from 'no' then
    -- "Not for us": stop the vendor; old POs stay as they are
    update vendors set active = false, updated_at = now() where id = new.vendor_id;
  end if;
  return new;
end $$;
drop trigger if exists vendor_visit_to_vendor on vendor_visits;
create trigger vendor_visit_to_vendor before insert or update on vendor_visits for each row execute function visit_to_vendor();

-- every visit already shortlisted becomes a PO vendor now
update vendor_visits set verdict = verdict where verdict = 'shortlist' and vendor_id is null;

-- ---------------------------------------------------------------- D. saved size charts and saved styles
create table if not exists size_charts (
  id         bigint generated always as identity primary key,
  name       text not null check (length(trim(name)) between 2 and 60),
  product    text not null check (product in ('oversized', 'regular', 'hoodie')),
  unit       text not null default 'inch' check (unit in ('inch', 'cm')),
  tol        text,
  measure    jsonb not null default '{}',
  active     boolean not null default true,
  created_by uuid references members(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz
);
create table if not exists garment_styles (
  id         bigint generated always as identity primary key,
  code       text not null unique,
  name       text not null check (length(trim(name)) between 2 and 60),
  product    text not null check (product in ('oversized', 'regular', 'hoodie')),
  spec       jsonb not null default '{}',
  chart_id   bigint references size_charts(id),
  rate       numeric(12, 2),
  active     boolean not null default true,
  created_by uuid references members(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz
);
do $$ declare t text; begin
  foreach t in array array['size_charts', 'garment_styles'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_read', t);
    execute format('create policy %I on %I for select to authenticated using ((current_member()).id is not null)', t || '_read', t);
    execute format('grant select on %I to authenticated', t);
    execute format('drop trigger if exists %I on %I', t || '_internal', t);
    execute format('create trigger %I before insert or update or delete on %I for each row execute function require_internal()', t || '_internal', t);
    execute format('drop trigger if exists %I on %I', 'audit_' || t, t);
    execute format('create trigger %I after insert or update on %I for each row execute function write_audit()', 'audit_' || t, t);
  end loop;
end $$;

create or replace function save_size_chart(p jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare
  m members := current_member();
  c size_charts;
  v_id bigint := nullif(p->>'id', '')::bigint;
  v_name text := nullif(trim(p->>'name'), '');
  v_prod text := norm_fit(p->>'product');
begin
  if m.id is null then raise exception 'Members only.'; end if;
  if v_name is null or length(v_name) < 2 then raise exception 'Give the size chart a name (for example Oversized 240 v1).'; end if;
  if jsonb_typeof(p->'measure') <> 'object' or p->'measure' = '{}'::jsonb then raise exception 'Fill the measurements for at least one size.'; end if;
  if exists (select 1 from size_charts where active and lower(name) = lower(v_name) and id is distinct from v_id) then
    raise exception 'A size chart called % already exists. Pick it, or use another name.', v_name;
  end if;
  perform set_config('zs.internal', 'on', true);
  if v_id is null then
    insert into size_charts (name, product, unit, tol, measure, created_by)
    values (v_name, v_prod, coalesce(nullif(p->>'unit', ''), 'inch'), nullif(trim(p->>'tol'), ''), p->'measure', m.id) returning id into v_id;
  else
    select * into c from size_charts where id = v_id for update;
    if c.id is null then raise exception 'Size chart not found.'; end if;
    if not is_partner() and c.created_by is distinct from m.id then raise exception 'Only partners can change this size chart.'; end if;
    update size_charts set name = v_name, product = v_prod, unit = coalesce(nullif(p->>'unit', ''), unit), tol = nullif(trim(p->>'tol'), ''),
      measure = p->'measure', active = coalesce((p->>'active')::boolean, active), updated_at = now() where id = v_id;
  end if;
  return v_id;
end $$;

create or replace function save_garment_style(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  m members := current_member();
  s garment_styles;
  v_id bigint := nullif(p->>'id', '')::bigint;
  v_name text := nullif(trim(p->>'name'), '');
  v_prod text := norm_fit(coalesce(p->>'product', p->'spec'->>'product'));
  v_pre text; v_n int; v_code text;
begin
  if m.id is null then raise exception 'Members only.'; end if;
  if v_name is null or length(v_name) < 2 then raise exception 'Give the style a name (for example Night Hoodie).'; end if;
  if jsonb_typeof(p->'spec') <> 'object' then raise exception 'Nothing to save in this style.'; end if;
  if exists (select 1 from garment_styles where active and lower(name) = lower(v_name) and id is distinct from v_id) then
    raise exception 'A style called % already exists. Pick it, or use another name.', v_name;
  end if;
  perform set_config('zs.internal', 'on', true);
  if v_id is null then
    v_pre := 'ST-' || case v_prod when 'hoodie' then 'HD' when 'regular' then 'RF' else 'OS' end || '-';
    select coalesce(max(nullif(regexp_replace(code, '^.*-', ''), '')::int), 0) + 1 into v_n from garment_styles where code like v_pre || '%';
    v_code := v_pre || lpad(v_n::text, 3, '0');
    insert into garment_styles (code, name, product, spec, chart_id, rate, created_by)
    values (v_code, v_name, v_prod, (p->'spec') - 'colours', nullif(p->>'chart_id', '')::bigint, nullif(p->>'rate', '')::numeric, m.id) returning * into s;
  else
    select * into s from garment_styles where id = v_id for update;
    if s.id is null then raise exception 'Style not found.'; end if;
    if not is_partner() and s.created_by is distinct from m.id then raise exception 'Only partners can change this style.'; end if;
    update garment_styles set name = v_name, product = v_prod, spec = (p->'spec') - 'colours', chart_id = nullif(p->>'chart_id', '')::bigint,
      rate = nullif(p->>'rate', '')::numeric, active = coalesce((p->>'active')::boolean, active), updated_at = now()
    where id = v_id returning * into s;
  end if;
  -- the colours we usually order travel with the style (names only, no quantities)
  if jsonb_typeof(p->'spec'->'colours') = 'array' then
    update garment_styles set spec = spec || jsonb_build_object('colours',
      (select coalesce(jsonb_agg(jsonb_build_object('colour', c->>'colour', 'hex', c->>'hex', 'pantone', c->>'pantone')), '[]') from jsonb_array_elements(p->'spec'->'colours') c
        where coalesce(trim(c->>'colour'), '') <> ''))
    where id = s.id;
  end if;
  return jsonb_build_object('id', s.id, 'code', s.code);
end $$;
revoke execute on function save_size_chart(jsonb) from public, anon;
revoke execute on function save_garment_style(jsonb) from public, anon;
grant execute on function save_size_chart(jsonb), save_garment_style(jsonb) to authenticated;

-- ---------------------------------------------------------------- D. garment PO with many items
CREATE OR REPLACE FUNCTION public.save_po(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  m members := current_member();
  po purchase_orders;
  v vendors;
  v_id bigint := nullif(p->>'id', '')::bigint;
  v_type text := p->>'po_type';
  v_mode text;
  v_my_state text := coalesce(nullif(trim(setting_text('business_state_code')), ''), '24');
  it jsonb;
  i int := 0;
  v_sub numeric := 0; v_disc numeric := 0; v_tax numeric := 0; v_line_gross numeric; v_line_tax numeric; v_line_taxable numeric;
  v_fr numeric := round(coalesce((p->>'freight')::numeric, 0), 2);
  v_fr_tax numeric := 0; v_frate numeric := coalesce(setting_num('po_freight_gst'), 18);
  v_raw numeric; v_grand numeric; v_terms text[];
  v_rate numeric;
  v_n int;
begin
  if m.id is null then raise exception 'Members only.'; end if;
  if v_type not in ('plain', 'garment', 'dtf', 'embroidery', 'patchwork', 'other') then raise exception 'Choose the PO type.'; end if;
  if v_type = 'garment' then
    if jsonb_typeof(p->'tech'->'items') = 'array' then
      v_n := jsonb_array_length(p->'tech'->'items');
      if v_n = 0 then raise exception 'Add at least one item.'; end if;
      select count(*) into i from jsonb_array_elements(p->'tech'->'items') x where coalesce(x->>'product', '') not in ('hoodie', 'oversized', 'regular');
      if i > 0 then raise exception 'Every item needs a product: Hoodie, Oversized tee or Regular fit tee.'; end if;
      i := 0;
    elsif coalesce(p->'tech'->>'product', '') not in ('hoodie', 'oversized', 'regular') then
      raise exception 'Choose what is being made: Hoodie, Oversized tee or Regular fit tee.';
    end if;
  end if;
  select * into v from vendors where id = (p->>'vendor_id')::bigint;
  if v.id is null or not v.active then raise exception 'Choose an active vendor.'; end if;
  if jsonb_typeof(p->'items') <> 'array' or jsonb_array_length(p->'items') = 0 then raise exception 'Add at least one item.'; end if;
  if v_fr < 0 then raise exception 'Freight cannot be negative.'; end if;
  if (p->>'delivery_date') is not null and (p->>'delivery_date')::date < today_ist() then raise exception 'The delivery date is in the past.'; end if;
  select array_agg(trim(t)) into v_terms from jsonb_array_elements_text(coalesce(p->'terms', '[]'::jsonb)) t where trim(t) <> '';
  if coalesce(array_length(v_terms, 1), 0) = 0 then raise exception 'Tick at least one term and condition.'; end if;

  v_mode := case when v.gstin is null then 'none' when v.state_code = v_my_state then 'cgst_sgst' else 'igst' end;

  if v_id is not null then
    select * into po from purchase_orders where id = v_id for update;
    if po.id is null then raise exception 'PO not found.'; end if;
    if po.status not in ('draft', 'rejected') then raise exception 'Only a draft or a rejected PO can be edited. Make a copy instead.'; end if;
    if not is_partner() and po.created_by <> m.id then raise exception 'Only the person who made it or a partner can edit this PO.'; end if;
  end if;

  perform set_config('zs.internal', 'on', true);
  if v_id is null then
    insert into purchase_orders (po_no, po_type, vendor_id, vendor, tax_mode, created_by, copied_from)
    values (next_po_no(), v_type, v.id, '{}', v_mode, m.id, nullif(p->>'copied_from', '')::bigint) returning * into po;
  else
    delete from po_items where po_id = po.id;
  end if;

  for it in select * from jsonb_array_elements(p->'items') loop
    i := i + 1;
    if coalesce(length(trim(it->>'description')), 0) < 2 then raise exception 'Line %: write what you are ordering.', i; end if;
    if coalesce((it->>'qty')::numeric, 0) <= 0 then raise exception 'Line %: enter the quantity.', i; end if;
    if coalesce((it->>'rate')::numeric, -1) < 0 then raise exception 'Line % (%): enter the rate.', i, it->>'description'; end if;
    v_rate := case when v_mode = 'none' then 0 else coalesce((it->>'gst_rate')::numeric, 5) end;
    if v_rate not in (0, 3, 5, 12, 18, 28, 40) then raise exception 'Line %: GST rate must be 0, 5, 12, 18, 28 or 40%%.', i; end if;
    v_line_gross := round((it->>'qty')::numeric * (it->>'rate')::numeric, 2);
    v_line_taxable := round(v_line_gross * (1 - coalesce((it->>'disc_pct')::numeric, 0) / 100), 2);
    v_line_tax := round(v_line_taxable * v_rate / 100, 2);
    v_sub := v_sub + v_line_gross; v_disc := v_disc + (v_line_gross - v_line_taxable); v_tax := v_tax + v_line_tax;
    insert into po_items (po_id, line_no, description, specs, hsn, unit, qty, rate, disc_pct, gst_rate, taxable, tax, total,
                          product_id, colour, colour_hex, size, fit)
    values (po.id, i, trim(it->>'description'), coalesce(it->'specs', '{}'::jsonb), nullif(trim(it->>'hsn'), ''), coalesce(nullif(trim(it->>'unit'), ''), 'pcs'),
            (it->>'qty')::numeric, (it->>'rate')::numeric, coalesce((it->>'disc_pct')::numeric, 0), v_rate, v_line_taxable, v_line_tax, v_line_taxable + v_line_tax,
            nullif(it->>'product_id', '')::bigint, nullif(initcap(trim(coalesce(it->>'colour', ''))), ''), nullif(it->>'colour_hex', ''), nullif(upper(trim(coalesce(it->>'size', ''))), ''),
            case when po.po_type in ('plain', 'garment') then norm_fit(coalesce(it->>'fit', it->'specs'->>'fit', p->'tech'->>'product')) end);
  end loop;

  if v_mode <> 'none' and v_fr > 0 then v_fr_tax := round(v_fr * v_frate / 100, 2); end if;
  v_raw := (v_sub - v_disc) + v_tax + v_fr + v_fr_tax;
  v_grand := round(v_raw, 0);

  update purchase_orders set
    po_type = v_type, vendor_id = v.id,
    vendor = jsonb_build_object('code', v.code, 'name', v.name, 'contact_person', v.contact_person, 'phone', v.phone, 'email', v.email,
      'gstin', v.gstin, 'pan', v.pan, 'state_code', v.state_code, 'state', (select name from gst_states where code = v.state_code),
      'address', v.address, 'city', v.city, 'pincode', v.pincode, 'bank_name', v.bank_name, 'bank_account', v.bank_account, 'ifsc', v.ifsc, 'upi', v.upi),
    delivery_date = nullif(p->>'delivery_date', '')::date,
    ship_to = coalesce(nullif(trim(p->>'ship_to'), ''), nullif(setting_text('po_ship_to'), ''), setting_text('business_address')),
    quotation_ref = nullif(trim(p->>'quotation_ref'), ''),
    tax_mode = v_mode, subtotal = v_sub, discount = v_disc, taxable = v_sub - v_disc,
    cgst = case when v_mode = 'cgst_sgst' then round((v_tax + v_fr_tax) / 2, 2) else 0 end,
    sgst = case when v_mode = 'cgst_sgst' then (v_tax + v_fr_tax) - round((v_tax + v_fr_tax) / 2, 2) else 0 end,
    igst = case when v_mode = 'igst' then v_tax + v_fr_tax else 0 end,
    freight = v_fr, freight_tax = v_fr_tax, round_off = v_grand - v_raw, grand_total = v_grand,
    terms = v_terms, payment_terms = nullif(trim(p->>'payment_terms'), ''),
    advance_pct = least(greatest(coalesce((p->>'advance_pct')::numeric, 0), 0), 100), notes = nullif(trim(p->>'notes'), ''),
    tech = case when v_type = 'garment' then coalesce(p->'tech', '{}'::jsonb) else '{}'::jsonb end,
    bill_to = nullif(trim(p->>'bill_to'), ''),
    status = 'draft', updated_at = now()
  where id = po.id returning * into po;
  return jsonb_build_object('id', po.id, 'po_no', po.po_no, 'grand_total', po.grand_total, 'tax_mode', po.tax_mode);
end $function$;

-- the approval card names the PO type properly (garments were shown as "Other")
CREATE OR REPLACE FUNCTION public.submit_po(p_id bigint) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
declare m members := current_member(); po purchase_orders; v_req bigint; v_what text;
begin
  select * into po from purchase_orders where id = p_id for update;
  if po.id is null then raise exception 'PO not found.'; end if;
  if po.status not in ('draft', 'rejected') then raise exception 'This PO is already %.', po.status; end if;
  if not is_partner() and po.created_by <> m.id then raise exception 'Only the person who made it or a partner can send it for approval.'; end if;
  if not exists (select 1 from po_items where po_id = po.id) then raise exception 'Add at least one item.'; end if;
  v_what := case po.po_type when 'plain' then 'Plain tees' when 'dtf' then 'DTF prints' when 'embroidery' then 'Embroidery' when 'patchwork' then 'Patchwork' else 'Other' end;
  if po.po_type = 'garment' then
    v_what := 'Garments · ' || coalesce(jsonb_array_length(po.tech->'items'), 1) || ' item' || case when coalesce(jsonb_array_length(po.tech->'items'), 1) = 1 then '' else 's' end
              || ' · ' || (select sum(qty)::int from po_items where po_id = po.id) || ' pcs';
  end if;
  perform set_config('zs.internal', 'on', true);
  insert into requests (type, amount, description, payload, raised_by, required_approvals)
  values ('purchase_order', po.grand_total, 'PO ' || po.po_no || ' · ' || (po.vendor->>'code') || ' ' || (po.vendor->>'name') || ' · ' || v_what,
          jsonb_build_object('po_id', po.id, 'po_no', po.po_no), m.id, partner_count())
  returning id into v_req;
  update purchase_orders set status = 'pending', request_id = v_req, submitted_at = now(), updated_at = now() where id = po.id;
  if m.role = 'partner' then
    insert into votes (request_id, member_id, decision, note) values (v_req, m.id, 'approve', 'Made this purchase order');
  end if;
  perform evaluate_request(v_req);
  return (select status from purchase_orders where id = po.id);
end $function$;

notify pgrst, 'reload schema';
