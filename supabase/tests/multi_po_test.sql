-- SINDIICAT · one vendor list, vendors with many works, many items in one garment PO
\set ON_ERROR_STOP on
\set QUIET on
\o /dev/null
\set as_aaryak   'reset role; select set_config(''request.jwt.claim.sub'', (select id::text from auth.users where email=''aaryak@example.com''), false); set role authenticated;'
\set as_mahendra 'reset role; select set_config(''request.jwt.claim.sub'', (select id::text from auth.users where email=''mahendra@example.com''), false); set role authenticated;'

\echo '\n== M1. A shortlisted vendor visit becomes a PO vendor by itself =='
:as_aaryak
select save_vendor_visit(jsonb_build_object('city', 'Tiruppur', 'name', 'Tiruppur Cotton Mills', 'kind', 'Own factory', 'phone', '9443322110',
  'contact_person', 'Mr. Kumar', 'address', 'SIDCO estate', 'ticks', jsonb_build_array('Oversized tee', 'Hoodie', 'DTF'),
  'facts', jsonb_build_object('gstin', '33ABCDE1234F1Z9', 'payment', '30% advance'), 'verdict', 'maybe')) as vv \gset
select t.eq('"Maybe" is not a PO vendor yet', (select vendor_id from vendor_visits where id = :vv) is null, true);
select save_vendor_visit(jsonb_build_object('id', :vv, 'city', 'Tiruppur', 'name', 'Tiruppur Cotton Mills', 'kind', 'Own factory', 'phone', '9443322110',
  'contact_person', 'Mr. Kumar', 'address', 'SIDCO estate', 'ticks', jsonb_build_array('Oversized tee', 'Hoodie', 'DTF'),
  'facts', jsonb_build_object('payment', '30% advance'), 'verdict', 'shortlist')) ;
select vendor_id as vid from vendor_visits where id = :vv \gset
select t.eq('shortlisted: now a PO vendor', (select name from vendors where id = :vid), 'Tiruppur Cotton Mills');
select t.eq('phone and contact copied', (select phone || ' / ' || contact_person from vendors where id = :vid), '9443322110 / Mr. Kumar');
select t.eq('works read from the ticks', (select works::text from vendors where id = :vid), '{dtf,hoodie,oversized}');
select t.eq('garment code', (select code like 'SV-GM-%' from vendors where id = :vid), true);
select t.eq('active', (select active from vendors where id = :vid), true);
-- saving the visit again does not make a second vendor
select save_vendor_visit(jsonb_build_object('id', :vv, 'city', 'Tiruppur', 'name', 'Tiruppur Cotton Mills', 'verdict', 'shortlist', 'email', 'tcm@example.com'));
select t.eq('still one vendor', (select count(*)::int from vendors where name = 'Tiruppur Cotton Mills'), 1);
select t.eq('new details fill the vendor', (select email from vendors where id = :vid), 'tcm@example.com');
-- "Not for us" stops the vendor, shortlisting again brings it back
select save_vendor_visit(jsonb_build_object('id', :vv, 'city', 'Tiruppur', 'name', 'Tiruppur Cotton Mills', 'verdict', 'no'));
select t.eq('"Not for us" stops the vendor', (select active from vendors where id = :vid), false);
select save_vendor_visit(jsonb_build_object('id', :vv, 'city', 'Tiruppur', 'name', 'Tiruppur Cotton Mills', 'verdict', 'shortlist'));
select t.eq('shortlisted again: back on', (select active from vendors where id = :vid), true);
-- a visit to a vendor we already have links to it
select (save_vendor('{"works":["dtf"],"name":"Surat DTF Hub","phone":"9898989898","state_code":"24"}'::jsonb))->>'id' as dv \gset
select save_vendor_visit(jsonb_build_object('city', 'Surat', 'name', 'surat dtf hub', 'kind', 'Printer / embellisher', 'ticks', jsonb_build_array('DTF', 'Embroidery'), 'verdict', 'shortlist')) as vv2 \gset
select t.eq('same name links to the existing vendor', (select vendor_id from vendor_visits where id = :vv2), :dv::bigint);
select t.eq('works grow with the visit', (select works::text from vendors where id = :dv), '{dtf,embroidery}');

\echo '\n== M2. One vendor, many kinds of work =='
select t.expect_error('select save_vendor(''{"works":[],"name":"Nobody","phone":"9876501234","state_code":"24"}'')', 'Tick what this vendor');
select t.expect_error('select save_vendor(''{"works":["shoes"],"name":"Nobody","phone":"9876501234","state_code":"24"}'')', 'Tick what this vendor');
select r->>'id' as av_id, r->>'code' as av_code from save_vendor('{"works":["oversized","regular","hoodie","dtf"],"name":"Ahmedabad Apparel","phone":"9876501234","state_code":"24"}'::jsonb) r \gset
select t.eq('code from the main work', :'av_code' like 'SV-GM-%', true);
select save_vendor(jsonb_build_object('id', :av_id, 'works', jsonb_build_array('oversized', 'embroidery'), 'name', 'Ahmedabad Apparel', 'phone', '9876501234', 'state_code', '24'));
select t.eq('works can change, code stays', (select works::text || ' ' || code from vendors where id = :av_id), '{embroidery,oversized} ' || :'av_code');

\echo '\n== M3. Saved size charts and styles =='
select save_size_chart('{"name":"Oversized 240 v1","product":"oversized","unit":"inch","tol":"0.5","measure":{"M":{"Garment chest (½)":"22","Length (HPS)":"28"},"L":{"Garment chest (½)":"23","Length (HPS)":"29"}}}'::jsonb) as ch \gset
select t.expect_error('select save_size_chart(''{"name":"oversized 240 V1","product":"oversized","measure":{"M":{"x":"1"}}}'')', 'already exists');
select t.expect_error('select save_size_chart(''{"name":"Empty","product":"oversized","measure":{}}'')', 'Fill the measurements');
select (save_garment_style(jsonb_build_object('name', 'Night Oversized', 'product', 'oversized', 'chart_id', :ch, 'rate', 310,
  'spec', jsonb_build_object('product', 'oversized', 'gsm', '240', 'material', '100% Cotton', 'colours', jsonb_build_array(
     jsonb_build_object('colour', 'Black', 'hex', '#0b0b0b', 'sizes', jsonb_build_object('M', 50)), jsonb_build_object('colour', '', 'hex', '#fff')))))) ->> 'id' as st_id \gset
select t.eq('style code by product', (select code from garment_styles where id = :st_id), 'ST-OS-001');
select t.eq('style keeps colours without quantities', (select spec->'colours'->0 ? 'sizes' from garment_styles where id = :st_id), false);
select t.eq('empty colours dropped', (select jsonb_array_length(spec->'colours') from garment_styles where id = :st_id), 1);
select t.expect_error('select save_garment_style(''{"name":"NIGHT OVERSIZED","product":"oversized","spec":{}}'')', 'already exists');
:as_mahendra
select t.eq('Mahendra can see styles to make a PO', (select count(*)::int from garment_styles), 1);
select t.expect_error(format('select save_garment_style(%L)', jsonb_build_object('id', :st_id, 'name', 'Changed', 'spec', '{}'::jsonb)), 'Only partners');

\echo '\n== M4. One garment PO, many items =='
:as_aaryak
select t.expect_error(format('select save_po(%L)', jsonb_build_object('po_type', 'garment', 'vendor_id', :vid, 'terms', '["x"]'::jsonb,
  'tech', jsonb_build_object('items', jsonb_build_array(jsonb_build_object('product', 'oversized'), jsonb_build_object('style', 'no product'))),
  'items', jsonb_build_array(jsonb_build_object('description', 'x', 'qty', 1, 'rate', 1)))), 'Every item needs a product');
select (save_po(jsonb_build_object('po_type', 'garment', 'vendor_id', :vid, 'terms', '["Quote the PO number"]'::jsonb,
  'tech', jsonb_build_object('v', 2, 'common', jsonb_build_object('aql', '2.5'), 'items', jsonb_build_array(
     jsonb_build_object('product', 'oversized', 'style', 'Night Oversized'), jsonb_build_object('product', 'regular', 'style', 'Basic Regular'),
     jsonb_build_object('product', 'hoodie', 'style', 'Winter Hoodie'))),
  'items', jsonb_build_array(
     jsonb_build_object('description', '#1 Night Oversized · Black · M', 'colour', 'Black', 'size', 'M', 'qty', 100, 'rate', 310, 'gst_rate', 5, 'fit', 'oversized', 'specs', jsonb_build_object('item', 0)),
     jsonb_build_object('description', '#1 Night Oversized · Black · L', 'colour', 'Black', 'size', 'L', 'qty', 100, 'rate', 310, 'gst_rate', 5, 'fit', 'oversized', 'specs', jsonb_build_object('item', 0)),
     jsonb_build_object('description', '#2 Basic Regular · White · M', 'colour', 'White', 'size', 'M', 'qty', 150, 'rate', 180, 'gst_rate', 5, 'fit', 'regular', 'specs', jsonb_build_object('item', 1)),
     jsonb_build_object('description', '#3 Winter Hoodie · Grey · XL', 'colour', 'Grey Melange', 'size', 'XL', 'qty', 60, 'rate', 520, 'gst_rate', 5, 'fit', 'hoodie', 'specs', jsonb_build_object('item', 2)))))) ->> 'id' as mp_id \gset
select t.eq('each line keeps its own product', (select string_agg(distinct fit, ',' order by fit) from po_items where po_id = :mp_id), 'hoodie,oversized,regular');
select t.eq('3 items kept in the spec', (select jsonb_array_length(tech->'items') from po_board where id = :mp_id), 3);
select t.eq('410 pieces', (select sum(qty)::int from po_items where po_id = :mp_id), 410);
select submit_po(:mp_id);
select t.eq('approval card names it', (select description from requests where id = (select request_id from purchase_orders where id = :mp_id)) like '%Garments · 3 items · 410 pcs', true);
\o
\echo '\nALL ONE-VENDOR-LIST + MULTI-ITEM PO RULES PASSED ✅'
