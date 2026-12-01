-- =====================================================================
-- SINDIICAT · 026 · Garment manufacturing purchase orders
-- A full written PO for making hoodies / oversized tees / regular fit tees
-- (600–1,000 pieces): spec sheet (fabric, GSM, colours with Pantone, washes,
-- stitching, construction, size-wise measurements, printing, labels,
-- packaging, samples, quality), bill-to / deliver-to, transport, dispatch,
-- documents. Valid only after all 4 partners have signed (approved).
-- Received pieces go into plain stock of that type, like plain tee POs.
-- =====================================================================

alter table purchase_orders add column if not exists tech jsonb not null default '{}';
alter table purchase_orders add column if not exists bill_to text;

alter table purchase_orders drop constraint if exists purchase_orders_po_type_check;
alter table purchase_orders add constraint purchase_orders_po_type_check check (po_type in ('plain', 'garment', 'dtf', 'embroidery', 'patchwork', 'other'));
alter table vendors drop constraint if exists vendors_category_check;
alter table vendors add constraint vendors_category_check check (category in ('plain', 'garment', 'dtf', 'embroidery', 'patchwork', 'other'));
alter table po_terms drop constraint if exists po_terms_po_type_check;
alter table po_terms add constraint po_terms_po_type_check check (po_type in ('all', 'plain', 'garment', 'dtf', 'embroidery', 'patchwork', 'other'));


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
  if v_type not in ('plain', 'garment', 'dtf', 'embroidery', 'patchwork', 'other') then raise exception 'Choose the PO type.'; end if;
  if v_type = 'garment' and coalesce(p->'tech'->>'product', '') not in ('hoodie', 'oversized', 'regular') then
    raise exception 'Choose what is being made: Hoodie, Oversized tee or Regular fit tee.';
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

CREATE OR REPLACE FUNCTION public.po_action(p_id bigint, p_action text, p_note text DEFAULT NULL::text, p_items jsonb DEFAULT '[]'::jsonb)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  m members := current_member();
  po purchase_orders;
  it po_items;
  x jsonb;
  q numeric;
  v_left numeric;
begin
  if m.id is null then raise exception 'Members only.'; end if;
  select * into po from purchase_orders where id = p_id for update;
  if po.id is null then raise exception 'PO not found.'; end if;
  perform set_config('zs.internal', 'on', true);

  if p_action = 'sent' then
    if po.status <> 'approved' then raise exception 'Only an approved PO can be sent to the vendor.'; end if;
    update purchase_orders set status = 'sent', sent_at = now(), updated_at = now() where id = po.id;
    return 'sent';

  elsif p_action = 'receive' then
    if po.status not in ('approved', 'sent', 'partly_received') then raise exception 'Only an approved PO can be received.'; end if;
    for x in select * from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
      q := coalesce((x->>'qty')::numeric, 0);
      continue when q = 0;
      select * into it from po_items where id = (x->>'item_id')::bigint and po_id = po.id for update;
      if it.id is null then raise exception 'Item not in this PO.'; end if;
      if q < 0 or it.received_qty + q > it.qty then raise exception '% : only % left to receive.', it.description, it.qty - it.received_qty; end if;
      update po_items set received_qty = received_qty + q where id = it.id;
      -- plain tees go into blank stock, DTF prints into DTF stock
      if po.po_type in ('plain', 'garment') and it.colour is not null and it.size is not null then
        insert into blank_moves (colour, colour_hex, size, qty, reason, cost, note, by_member, fit)
        values (it.colour, it.colour_hex, it.size, q::int, 'purchase', round(it.total / it.qty * q, 2), 'PO ' || po.po_no || ' · ' || (po.vendor->>'name'), m.id, coalesce(it.fit, 'oversized'));
      elsif po.po_type = 'dtf' and it.product_id is not null then
        insert into dtf_moves (product_id, qty, reason, cost, note, by_member)
        values (it.product_id, q::int, 'purchase', round(it.total / it.qty * q, 2), 'PO ' || po.po_no || ' · ' || (po.vendor->>'name'), m.id);
      end if;
    end loop;
    select coalesce(sum(qty - received_qty), 0) into v_left from po_items where po_id = po.id;
    update purchase_orders set status = case when v_left = 0 then 'received' else 'partly_received' end,
           received_at = case when v_left = 0 then now() else received_at end, updated_at = now() where id = po.id;
    perform _notify('stock', case when v_left = 0 then 'PO received in full · ' else 'PO partly received · ' end || po.po_no,
      (po.vendor->>'name') || ' · checked in by ' || m.name, null, null, false, 'partners');
    return case when v_left = 0 then 'received' else 'partly_received' end;

  elsif p_action = 'cancel' then
    if po.status in ('received', 'partly_received', 'cancelled') then raise exception 'This PO cannot be cancelled now.'; end if;
    if coalesce(length(trim(p_note)), 0) < 3 then raise exception 'Write why it is cancelled.'; end if;
    if po.status in ('approved', 'sent') and not is_partner() then raise exception 'Only partners can cancel an approved PO.'; end if;
    if po.status in ('draft', 'pending', 'rejected') and not is_partner() and po.created_by <> m.id then raise exception 'Only the person who made it or a partner can cancel.'; end if;
    if po.status = 'pending' then
      update requests set status = 'cancelled', decided_at = now() where id = po.request_id and status = 'pending';
    end if;
    update purchase_orders set status = 'cancelled', cancelled_note = trim(p_note), updated_at = now() where id = po.id;
    if po.status in ('approved', 'sent') then
      perform _notify('approval', 'PO cancelled · ' || po.po_no, trim(p_note) || ' · by ' || m.name, null, po.grand_total, false, 'partners');
    end if;
    return 'cancelled';
  end if;
  raise exception 'Unknown step.';
end $function$;

CREATE OR REPLACE FUNCTION public.save_po_term(p_id bigint, p_type text, p_body text, p_default boolean DEFAULT true, p_active boolean DEFAULT true)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare m members := current_member(); v_id bigint;
begin
  if not is_partner() then raise exception 'Only partners can change PO terms.'; end if;
  if p_type not in ('all', 'plain', 'garment', 'dtf', 'embroidery', 'patchwork', 'other') then raise exception 'Choose which PO type this term is for.'; end if;
  if coalesce(length(trim(p_body)), 0) < 5 then raise exception 'Write the term.'; end if;
  perform set_config('zs.internal', 'on', true);
  if p_id is null then
    insert into po_terms (po_type, body, default_on, sort, created_by)
    values (p_type, trim(p_body), coalesce(p_default, true), (select coalesce(max(sort), 0) + 1 from po_terms where po_type = p_type), m.id)
    returning id into v_id;
  else
    update po_terms set po_type = p_type, body = trim(p_body), default_on = coalesce(p_default, default_on), active = coalesce(p_active, active)
    where id = p_id returning id into v_id;
    if v_id is null then raise exception 'Term not found.'; end if;
  end if;
  return v_id;
end $function$;

create or replace view po_board with (security_invoker = true) as
SELECT po.id,
    po.po_no,
    po.po_type,
    po.vendor_id,
    po.vendor,
    po.po_date,
    po.delivery_date,
    po.ship_to,
    po.quotation_ref,
    po.tax_mode,
    po.subtotal,
    po.discount,
    po.taxable,
    po.cgst,
    po.sgst,
    po.igst,
    po.freight,
    po.freight_tax,
    po.round_off,
    po.grand_total,
    po.terms,
    po.payment_terms,
    po.advance_pct,
    po.notes,
    po.status,
    po.request_id,
    po.created_by,
    po.created_at,
    po.updated_at,
    po.submitted_at,
    po.approved_at,
    po.sent_at,
    po.received_at,
    po.cancelled_note,
    po.copied_from,
    mk.name AS created_by_name,
    mk.role AS created_by_role,
    ( SELECT jsonb_agg(to_jsonb(i.*) ORDER BY i.line_no) AS jsonb_agg
           FROM po_items i
          WHERE (i.po_id = po.id)) AS items,
    ( SELECT COALESCE(jsonb_agg(jsonb_build_object('name', vm.name, 'decision', vt.decision, 'note', vt.note, 'at', vt.created_at) ORDER BY vt.created_at), '[]'::jsonb) AS "coalesce"
           FROM (votes vt
             JOIN members vm ON ((vm.id = vt.member_id)))
          WHERE (vt.request_id = po.request_id)) AS votes,
    r.required_approvals,
    po.tech,
    po.bill_to
   FROM ((purchase_orders po
     JOIN members mk ON ((mk.id = po.created_by)))
     LEFT JOIN requests r ON ((r.id = po.request_id)));
grant select on po_board to authenticated;

-- standard terms for garment manufacturing (ticked by default; partners can edit them in Settings)
select set_config('zs.internal', 'on', false);
insert into po_terms (po_type, body, default_on, sort)
select 'garment', t.body, true, t.n from (values
  (1, 'Bulk production starts only after we approve the sample in writing. No cutting before approval.'),
  (2, 'Colours must match the approved swatch / Pantone code. Fabric is pre-shrunk; shrinkage after wash must not exceed the limit written in this PO.'),
  (3, 'Measurements must be within the tolerance written in this PO for every size. Pieces outside tolerance are rejected.'),
  (4, 'We inspect before dispatch (AQL level written in this PO). Rejected pieces are replaced free of cost or deducted from the bill.'),
  (5, 'Delivery by the date in this PO. A penalty as written in this PO applies for every week of delay, unless we agreed the delay in writing.'),
  (6, 'All designs, artwork, labels and the SINDIICAT brand belong to us. Extra, rejected or sample pieces with our design or labels must not be sold or given to anyone; return them to us.'),
  (7, 'Send the GST tax invoice, e-way bill (where needed), packing list and transport receipt with the goods. Quote this PO number on every document.'),
  (8, 'Pack exactly as written in this PO: folding, polybag, pieces per carton and carton marking.'),
  (9, 'Any change after this PO is approved needs a revised PO signed by all four partners.'),
  (10, 'No vendor labels or branding on the garments. Shade variation within the same lot is not accepted.')
) as t(n, body)
where not exists (select 1 from po_terms x where x.po_type = 'garment' and x.body = t.body);
select set_config('zs.internal', 'off', false);

CREATE OR REPLACE FUNCTION public.save_vendor(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  m members := current_member();
  v vendors;
  v_id bigint := nullif(p->>'id', '')::bigint;
  v_cat text := coalesce(p->>'category', '');
  v_gst text := upper(regexp_replace(coalesce(p->>'gstin', ''), '\s', '', 'g'));
  v_state text := nullif(trim(coalesce(p->>'state_code', '')), '');
  v_code text;
  v_n int;
begin
  if m.id is null then raise exception 'Members only.'; end if;
  if v_cat not in ('plain', 'garment', 'dtf', 'embroidery', 'patchwork', 'other') then raise exception 'Choose what this vendor supplies.'; end if;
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
    select coalesce(max(nullif(regexp_replace(code, '^.*-', ''), '')::int), 0) + 1 into v_n from vendors where category = v_cat;
    v_code := 'SV-' || vendor_prefix(v_cat) || '-' || lpad(v_n::text, 3, '0');
    insert into vendors (code, category, name, contact_person, phone, email, gstin, pan, state_code, address, city, pincode,
                         bank_name, bank_account, ifsc, upi, payment_terms, notes, created_by)
    values (v_code, v_cat, trim(p->>'name'), nullif(trim(p->>'contact_person'), ''), trim(p->>'phone'), nullif(trim(p->>'email'), ''),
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
    update vendors set category = category,   -- the code never changes
      name = trim(p->>'name'), contact_person = nullif(trim(p->>'contact_person'), ''), phone = trim(p->>'phone'), email = nullif(trim(p->>'email'), ''),
      gstin = nullif(v_gst, ''), pan = case when v_gst <> '' then substr(v_gst, 3, 10) else nullif(upper(trim(p->>'pan')), '') end, state_code = v_state,
      address = nullif(trim(p->>'address'), ''), city = nullif(trim(p->>'city'), ''), pincode = nullif(trim(p->>'pincode'), ''),
      bank_name = nullif(trim(p->>'bank_name'), ''), bank_account = nullif(trim(p->>'bank_account'), ''), ifsc = nullif(upper(trim(p->>'ifsc')), ''),
      upi = nullif(trim(p->>'upi'), ''), payment_terms = nullif(trim(p->>'payment_terms'), ''), notes = nullif(trim(p->>'notes'), ''),
      active = coalesce((p->>'active')::boolean, active), updated_at = now()
    where id = v_id returning * into v;
  end if;
  return jsonb_build_object('id', v.id, 'code', v.code);
end $function$;

notify pgrst, 'reload schema';
