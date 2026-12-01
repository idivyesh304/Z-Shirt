-- =====================================================================
-- SINDIICAT · Hoodies: a third product type next to Oversized and Regular Fit
-- · products, plain stock, purchase orders and damage claims accept 'hoodie'
-- · labels say "Hoodie", new hoodie SKUs start SC-HD-
-- · profit-by-type and stock-by-type show a Hoodie line
-- · GST needs nothing new: it already follows the selling price
-- =====================================================================

-- one place that turns any wording into oversized / regular / hoodie
create or replace function norm_fit(p text) returns text language sql immutable as $$
  select case when lower(coalesce(p, '')) like 'regular%' then 'regular'
              when lower(coalesce(p, '')) like 'hood%' then 'hoodie'
              else 'oversized' end
$$;

alter table products drop constraint if exists products_fit_check;
alter table products add constraint products_fit_check check (fit in ('oversized', 'regular', 'hoodie'));
alter table blank_moves drop constraint if exists blank_moves_fit_check;
alter table blank_moves add constraint blank_moves_fit_check check (fit in ('oversized', 'regular', 'hoodie'));
alter table po_items drop constraint if exists po_items_fit_check;
alter table po_items add constraint po_items_fit_check check (fit in ('oversized', 'regular', 'hoodie'));
alter table damage_claims drop constraint if exists damage_claims_fit_check;
alter table damage_claims add constraint damage_claims_fit_check check (fit in ('oversized', 'regular', 'hoodie'));


CREATE OR REPLACE FUNCTION public.fit_label(p_fit text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
AS $function$
  select case p_fit when 'regular' then 'Regular Fit' when 'hoodie' then 'Hoodie' else 'Oversized' end
$function$;

CREATE OR REPLACE FUNCTION public.add_blanks(p_colour text, p_hex text, p_size text, p_qty integer, p_reason text DEFAULT 'purchase'::text, p_cost numeric DEFAULT NULL::numeric, p_note text DEFAULT NULL::text, p_fit text DEFAULT 'oversized'::text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare m members := current_member(); v int; v_fit text := norm_fit(p_fit);
begin
  if m.id is null then raise exception 'Members only.'; end if;
  if coalesce(trim(p_colour), '') = '' or coalesce(trim(p_size), '') = '' then raise exception 'Choose colour and size.'; end if;
  if p_qty is null or p_qty <= 0 then raise exception 'Enter how many pieces.'; end if;
  if p_reason not in ('purchase', 'damaged') then raise exception 'Choose bought or damaged.'; end if;
  perform set_config('zs.internal', 'on', true);
  insert into blank_moves (colour, colour_hex, size, qty, reason, cost, note, by_member, fit)
  values (initcap(trim(p_colour)), p_hex, upper(trim(p_size)), case when p_reason = 'damaged' then -p_qty else p_qty end, p_reason, p_cost, p_note, m.id, v_fit);
  if p_reason = 'damaged' then
    perform _notify('stock', 'Blank tees damaged: ' || p_qty || ' × ' || fit_label(v_fit) || ' ' || initcap(p_colour) || ' ' || upper(p_size), coalesce(p_note, '') || ' · by ' || m.name, null, null, false, 'partners');
  end if;
  select coalesce(sum(qty), 0) into v from blank_moves where lower(colour) = lower(trim(p_colour)) and size = upper(trim(p_size)) and fit = v_fit;
  return v;
end $function$;

CREATE OR REPLACE FUNCTION public.report_damage(p jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  m members := current_member();
  v_item text := p->>'item';
  v_qty int := (p->>'qty')::int;
  v_prod bigint := nullif(p->>'product_id', '')::bigint;
  v_var bigint := nullif(p->>'variant_id', '')::bigint;
  v_colour text := initcap(trim(coalesce(p->>'colour', '')));
  v_size text := upper(trim(coalesce(p->>'size', '')));
  v_hex text;
  v_fit text := norm_fit(p->>'fit');
  v_photos text[];
  v_have int;
  v_cost numeric;
  v_name text;
  v_id bigint;
begin
  if m.id is null then raise exception 'Members only.'; end if;
  if v_item not in ('dtf', 'blank', 'tee') then raise exception 'Choose what is damaged: DTF print, blank tee or printed tee.'; end if;
  if v_qty is null or v_qty <= 0 then raise exception 'Enter how many pieces are damaged.'; end if;
  if coalesce(trim(p->>'vendor'), '') = '' then raise exception 'Write the vendor who supplied it.'; end if;
  if coalesce(p->>'ask', '') not in ('return', 'refund', 'replace') then raise exception 'Choose return, refund or replace.'; end if;
  if coalesce(length(trim(p->>'reason')), 0) < 3 then raise exception 'Write what is wrong with it.'; end if;
  select array_agg(x) into v_photos from jsonb_array_elements_text(coalesce(p->'photos', '[]'::jsonb)) x where trim(x) <> '';
  if coalesce(array_length(v_photos, 1), 0) = 0 then raise exception 'Add at least one photo of the damage.'; end if;

  if v_item = 'dtf' then
    select name, fit into v_name, v_fit from products where id = v_prod;
    if v_name is null then raise exception 'Choose the design.'; end if;
    select coalesce(sum(qty), 0) into v_have from dtf_moves where product_id = v_prod;
    select cost_per_print into v_cost from dtf_stock where product_id = v_prod;
  elsif v_item = 'blank' then
    if v_colour = '' or v_size = '' then raise exception 'Choose colour and size.'; end if;
    select coalesce(sum(qty), 0), max(colour_hex) into v_have, v_hex from blank_moves where lower(colour) = lower(v_colour) and size = v_size and fit = v_fit;
    select round(sum(cost) / nullif(sum(qty), 0), 2) into v_cost from blank_moves
      where lower(colour) = lower(v_colour) and fit = v_fit and reason = 'purchase' and cost is not null;
    v_name := fit_label(v_fit) || ' ' || v_colour || ' ' || v_size || ' blank';
  else
    select pv.product_id, p2.name || ' ' || pv.colour || ' ' || pv.size, p2.cost_price, p2.fit into v_prod, v_name, v_cost, v_fit
      from product_variants pv join products p2 on p2.id = pv.product_id where pv.id = v_var;
    if v_name is null then raise exception 'Choose the tee, colour and size.'; end if;
    v_have := stock_of(v_var);
    v_prod := null;
  end if;
  if v_qty > v_have then raise exception 'Only % in stock. You cannot mark more as damaged.', v_have; end if;

  perform set_config('zs.internal', 'on', true);
  insert into damage_claims (item, product_id, variant_id, colour, colour_hex, size, qty, vendor, ask, reason, photos, unit_cost, value, reported_by, fit)
  values (v_item, v_prod, case when v_item = 'tee' then v_var end, nullif(v_colour, ''), v_hex, nullif(v_size, ''), v_qty,
          trim(p->>'vendor'), p->>'ask', trim(p->>'reason'), v_photos, v_cost, round(v_cost * v_qty, 2), m.id, v_fit)
  returning id into v_id;

  if v_item = 'dtf' then
    insert into dtf_moves (product_id, qty, reason, note, by_member) values (v_prod, -v_qty, 'damaged', 'Damage claim #' || v_id, m.id);
  elsif v_item = 'blank' then
    insert into blank_moves (colour, colour_hex, size, qty, reason, note, by_member, fit) values (v_colour, v_hex, v_size, -v_qty, 'damaged', 'Damage claim #' || v_id, m.id, v_fit);
  else
    insert into stock_moves (variant_id, qty, reason, note, by_member) values (v_var, -v_qty, 'damaged', 'Damage claim #' || v_id, m.id);
  end if;

  perform _notify('stock', 'Damaged: ' || v_qty || ' × ' || v_name,
    'Asking ' || trim(p->>'vendor') || ' to ' || (p->>'ask') || ' · ' || trim(p->>'reason') || ' · by ' || m.name, null, round(v_cost * v_qty, 2), false, 'partners');
  return v_id;
end $function$;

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
begin
  if m.id is null then raise exception 'Members only.'; end if;
  if v_type not in ('plain', 'dtf', 'embroidery', 'patchwork', 'other') then raise exception 'Choose the PO type.'; end if;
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
    if coalesce((it->>'rate')::numeric, -1) < 0 then raise exception 'Line %: enter the rate.', i; end if;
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
            case when po.po_type = 'plain' then norm_fit(coalesce(it->>'fit', it->'specs'->>'fit')) end);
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
    status = 'draft', updated_at = now()
  where id = po.id returning * into po;
  return jsonb_build_object('id', po.id, 'po_no', po.po_no, 'grand_total', po.grand_total, 'tax_mode', po.tax_mode);
end $function$;

CREATE OR REPLACE FUNCTION public.upsert_product(p jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  m members := current_member();
  old products;
  v_id bigint;
  v jsonb;
  v_slug text;
begin
  if m.id is null then raise exception 'Members only.'; end if;
  if coalesce(trim(p->>'name'), '') = '' then raise exception 'Enter the product name.'; end if;
  if (p->>'mrp')::numeric is null or (p->>'price')::numeric is null then raise exception 'Enter MRP and selling price.'; end if;
  if (p->>'price')::numeric > (p->>'mrp')::numeric then raise exception 'Selling price cannot be more than MRP.'; end if;

  perform set_config('zs.internal', 'on', true);

  if p->>'id' is null then
    v_slug := slugify(p->>'name');
    if exists (select 1 from products where slug = v_slug) then
      v_slug := v_slug || '-' || substr(md5(random()::text), 1, 4);
    end if;
    insert into products (name, slug, category_id, type, description, fabric, gsm, mrp, price, gst_rate,
                          images, tags, featured, created_by, published_at)
    values (trim(p->>'name'), v_slug, (p->>'category_id')::bigint, coalesce(nullif(p->>'type', ''), 'Oversized Tee'),
            coalesce(p->>'description', ''), p->>'fabric', (p->>'gsm')::int,
            (p->>'mrp')::numeric, (p->>'price')::numeric, coalesce((p->>'gst_rate')::numeric, 5),
            coalesce(array(select jsonb_array_elements_text(p->'images')), '{}'),
            coalesce(array(select jsonb_array_elements_text(p->'tags')), '{}'),
            coalesce((p->>'featured')::boolean, false), m.id,
            -- partners publish straight away; Mahendra's products wait for a partner
            case when m.role = 'partner' and coalesce((p->>'publish')::boolean, true) then now() end)
    returning id into v_id;
  else
    select * into old from products where id = (p->>'id')::bigint;
    if old.id is null then raise exception 'Product not found.'; end if;
    if old.published_at is not null
       and ((p->>'price')::numeric <> old.price or (p->>'mrp')::numeric <> old.mrp) then
      raise exception 'This product is live. Changing its price needs all partners — use "Request price change".';
    end if;
    update products set
      name = trim(p->>'name'), category_id = (p->>'category_id')::bigint,
      type = coalesce(nullif(p->>'type', ''), type), description = coalesce(p->>'description', ''),
      fabric = p->>'fabric', gsm = (p->>'gsm')::int,
      mrp = (p->>'mrp')::numeric, price = (p->>'price')::numeric,
      gst_rate = coalesce((p->>'gst_rate')::numeric, gst_rate),
      images = coalesce(array(select jsonb_array_elements_text(p->'images')), images),
      tags = coalesce(array(select jsonb_array_elements_text(p->'tags')), tags),
      featured = coalesce((p->>'featured')::boolean, featured),
      active = coalesce((p->>'active')::boolean, active)
    where id = old.id;
    v_id := old.id;
  end if;

  update products set fit = case
      when lower(coalesce(p->>'fit', '')) in ('oversized', 'regular', 'hoodie') then lower(p->>'fit')
      when type ilike '%regular%' then 'regular' when type ilike '%hood%' then 'hoodie' else fit end,
    line = case when lower(coalesce(p->>'line', '')) in ('designed', 'plain') then lower(p->>'line') else line end,
    details = case when jsonb_typeof(p->'details') = 'object' then
                (select coalesce(jsonb_object_agg(k, val), '{}'::jsonb) from jsonb_each(p->'details') e(k, val)
                  where k in ('neck', 'sleeve', 'print_type', 'print_place', 'care', 'model', 'highlights', 'origin', 'fit_note') and val <> '""'::jsonb and val <> 'null'::jsonb)
              else details end
  where id = v_id;
  if jsonb_typeof(p->'labels') = 'array' then perform set_product_labels(v_id, array(select jsonb_array_elements_text(p->'labels')));
  elsif coalesce(p->>'shop_label', '') <> '' then perform set_product_label(v_id, p->>'shop_label'); end if;
  for v in select * from jsonb_array_elements(coalesce(p->'variants', '[]'::jsonb)) loop
    if coalesce(trim(v->>'colour'), '') = '' or coalesce(trim(v->>'size'), '') = '' then continue; end if;
    insert into product_variants (product_id, colour, colour_hex, size, sku)
    values (v_id, trim(v->>'colour'), coalesce(nullif(v->>'colour_hex', ''), '#111111'), upper(trim(v->>'size')),
            'SC-' || (select case fit when 'regular' then 'RF' when 'hoodie' then 'HD' else 'OS' end from products where id = v_id) || '-' || v_id || '-' || upper(left(regexp_replace(v->>'colour', '[^A-Za-z]', '', 'g'), 3)) || '-' || upper(trim(v->>'size')))
    on conflict (product_id, colour, size) do update
      set active = coalesce((v->>'active')::boolean, true), colour_hex = excluded.colour_hex;
  end loop;

  return v_id;
end $function$;

CREATE OR REPLACE FUNCTION public.fit_summary(p_from date DEFAULT NULL::date, p_to date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not is_partner() then raise exception 'Partners only.'; end if;
  return (select jsonb_agg(row_to_json(x) order by x.fit) from (
    select f.fit, fit_label(f.fit) as fit_label,
           coalesce(sum(l.qty), 0)::int as units_sold,
           round(coalesce(sum(l.net), 0), 2) as revenue,
           round(coalesce(sum(l.cost), 0), 2) as cost,
           round(coalesce(sum(l.net - l.cost), 0), 2) as profit,
           case when coalesce(sum(l.net), 0) > 0 then round(100 * sum(l.net - l.cost) / sum(l.net), 1) end as margin_pct,
           (select printed_stock from fit_profit fp where fp.fit = f.fit) as printed_stock,
           (select printed_stock_value from fit_profit fp where fp.fit = f.fit) as printed_stock_value,
           (select blank_stock from fit_profit fp where fp.fit = f.fit) as blank_stock,
           (select blank_stock_value from fit_profit fp where fp.fit = f.fit) as blank_stock_value
    from (values ('oversized'), ('regular'), ('hoodie')) f(fit)
    left join (
      select pr.fit, i.qty,
             i.line_total * case when o.subtotal > 0 then (o.total - o.shipping) / o.subtotal else 1 end as net,
             coalesce(i.unit_cost, 0) * i.qty as cost
      from order_items i join orders o on o.id = i.order_id
           join product_variants pv on pv.id = i.variant_id join products pr on pr.id = pv.product_id
      where o.status not in ('cancelled', 'rto', 'returned') and o.payment_status = 'paid'
        and (p_from is null or (o.created_at at time zone 'Asia/Kolkata')::date >= p_from)
        and (p_to is null or (o.created_at at time zone 'Asia/Kolkata')::date <= p_to)
    ) l on l.fit = f.fit
    group by f.fit) x);
end $function$;

create or replace view fit_profit with (security_invoker = true) as
SELECT f.fit,
    fit_label(f.fit) AS fit_label,
    (COALESCE(sum(pp.units_sold), (0)::numeric))::integer AS units_sold,
    COALESCE(sum(pp.revenue), (0)::numeric) AS revenue,
    COALESCE(sum(pp.cost), (0)::numeric) AS cost,
    COALESCE(sum(pp.profit), (0)::numeric) AS profit,
        CASE
            WHEN (COALESCE(sum(pp.revenue), (0)::numeric) > (0)::numeric) THEN round((((100)::numeric * sum(pp.profit)) / sum(pp.revenue)), 1)
            ELSE NULL::numeric
        END AS margin_pct,
    (( SELECT count(*) AS count
           FROM products p
          WHERE ((p.fit = f.fit) AND (p.deleted_at IS NULL) AND (p.published_at IS NOT NULL))))::integer AS live_designs,
    (( SELECT COALESCE(sum(GREATEST(stock_of(pv.id), 0)), (0)::bigint) AS "coalesce"
           FROM (product_variants pv
             JOIN products p ON ((p.id = pv.product_id)))
          WHERE ((p.fit = f.fit) AND (p.deleted_at IS NULL))))::integer AS printed_stock,
    ( SELECT COALESCE(sum(((GREATEST(stock_of(pv.id), 0))::numeric * p.cost_price)), (0)::numeric) AS "coalesce"
           FROM (product_variants pv
             JOIN products p ON ((p.id = pv.product_id)))
          WHERE ((p.fit = f.fit) AND (p.deleted_at IS NULL))) AS printed_stock_value,
    (( SELECT COALESCE(sum(b.qty), (0)::bigint) AS "coalesce"
           FROM blank_moves b
          WHERE (b.fit = f.fit)))::integer AS blank_stock,
    ( SELECT ((COALESCE(sum(b.qty), (0)::bigint))::numeric * COALESCE(round((sum(b.cost) FILTER (WHERE (b.reason = 'purchase'::text)) / (NULLIF(sum(b.qty) FILTER (WHERE (b.reason = 'purchase'::text)), 0))::numeric), 2), (0)::numeric))
           FROM blank_moves b
          WHERE (b.fit = f.fit)) AS blank_stock_value
   FROM (( VALUES ('oversized'::text), ('regular'::text), ('hoodie'::text)) f(fit)
     LEFT JOIN product_profit pp ON ((pp.fit = f.fit)))
  WHERE is_partner()
  GROUP BY f.fit;
