-- SINDIICAT · Garment manufacturing purchase orders
\set ON_ERROR_STOP on
\set QUIET on
\o /dev/null
\set as_aaryak   'reset role; select set_config(''request.jwt.claim.sub'', (select id::text from auth.users where email=''aaryak@example.com''), false); set role authenticated;'
\set as_ayush    'reset role; select set_config(''request.jwt.claim.sub'', (select id::text from auth.users where email=''ayush@example.com''), false); set role authenticated;'
\set as_jigar    'reset role; select set_config(''request.jwt.claim.sub'', (select id::text from auth.users where email=''jigar@example.com''), false); set role authenticated;'
\set as_devanshi 'reset role; select set_config(''request.jwt.claim.sub'', (select id::text from auth.users where email=''devanshi@example.com''), false); set role authenticated;'
\set as_mahendra 'reset role; select set_config(''request.jwt.claim.sub'', (select id::text from auth.users where email=''mahendra@example.com''), false); set role authenticated;'

\echo '\n== G1. A full garment PO =='
:as_aaryak
select (save_vendor('{"category":"garment","name":"Ludhiana Knit House","phone":"9811122301","state_code":"03"}'::jsonb))->>'id' as gv \gset
select t.expect_error(format('select save_po(%L)', jsonb_build_object('po_type', 'garment', 'vendor_id', :gv, 'terms', '["x"]'::jsonb, 'tech', '{}'::jsonb,
  'items', jsonb_build_array(jsonb_build_object('description', 'Hoodie · Black · L', 'qty', 10, 'rate', 400, 'gst_rate', 5)))), 'Choose what is being made');
select save_po(jsonb_build_object('po_type', 'garment', 'vendor_id', :gv, 'delivery_date', (today_ist() + 30)::text,
  'bill_to', 'SINDIICAT, Ahmedabad', 'ship_to', 'SINDIICAT HQ, Ahmedabad', 'payment_terms', '50% advance, 50% on delivery', 'advance_pct', 50,
  'terms', (select jsonb_agg(body) from po_terms where po_type = 'garment'),
  'tech', jsonb_build_object('product', 'hoodie', 'style', 'Night Hoodie', 'material', '100% Cotton (combed)', 'gsm', 320,
     'stitch', '50-50', 'washes', jsonb_build_array('Bio / enzyme wash', 'Pre-shrunk'),
     'measure', jsonb_build_object('L', jsonb_build_object('Garment chest', 24, 'Length', 28)), 'sample', jsonb_build_object('required', true)),
  'items', jsonb_build_array(
     jsonb_build_object('description', 'Hoodie · Black · L', 'colour', 'Black', 'colour_hex', '#0b0b0b', 'size', 'L', 'qty', 300, 'rate', 420, 'gst_rate', 5, 'hsn', '61102000', 'specs', jsonb_build_object('fit', 'Hoodie')),
     jsonb_build_object('description', 'Hoodie · Black · XL', 'colour', 'Black', 'colour_hex', '#0b0b0b', 'size', 'XL', 'qty', 300, 'rate', 420, 'gst_rate', 5, 'hsn', '61102000', 'specs', jsonb_build_object('fit', 'Hoodie'))))) as po \gset
select (:'po'::jsonb)->>'id' as po_id \gset
select t.eq('saved as a garment PO', (select po_type from purchase_orders where id = :po_id), 'garment');
select t.eq('spec sheet kept', (select tech->>'style' || '/' || (tech->>'gsm') from po_board where id = :po_id), 'Night Hoodie/320');
select t.eq('bill-to kept', (select bill_to from po_board where id = :po_id), 'SINDIICAT, Ahmedabad');
select t.eq('lines are hoodies', (select bool_and(fit = 'hoodie') from po_items where po_id = :po_id), true);
select t.eq('600 pieces', (select sum(qty) from po_items where po_id = :po_id), 600::numeric);
select t.eq('garment terms: 10 standard + 4 from plain tees', (select count(*) from po_terms where po_type = 'garment' and active), 14::bigint);
select t.eq('no GSTIN: no GST on the PO', (select tax_mode from purchase_orders where id = :po_id), 'none');

\echo '\n== G2. Valid only after all 4 partners sign =='
select submit_po(:po_id);
select t.eq('waits for the other partners', (select status from purchase_orders where id = :po_id), 'pending');
:as_ayush
select cast_vote((select request_id from purchase_orders where id = :po_id), 'approve');
:as_jigar
select cast_vote((select request_id from purchase_orders where id = :po_id), 'approve');
select t.eq('still not valid with 3 signatures', (select status from purchase_orders where id = :po_id), 'pending');
:as_devanshi
select cast_vote((select request_id from purchase_orders where id = :po_id), 'approve');
select t.eq('valid once all 4 have signed', (select status from purchase_orders where id = :po_id), 'approved');
select t.eq('4 signatures with time on the PO', (select jsonb_array_length(votes) from po_board where id = :po_id), 4);
select t.expect_error(format('select save_po(%L)', jsonb_build_object('id', :po_id, 'po_type', 'garment', 'vendor_id', :gv, 'terms', '["x"]'::jsonb,
  'tech', '{"product":"hoodie"}'::jsonb, 'items', jsonb_build_array(jsonb_build_object('description', 'Hoodie · Black · L', 'qty', 1, 'rate', 1)))), 'Make a copy');

\echo '\n== G3. Receiving goes into plain hoodie stock =='
select po_action(:po_id, 'sent', null, null);
:as_mahendra
select po_action(:po_id, 'receive', null, (select jsonb_agg(jsonb_build_object('item_id', id, 'qty', 300)) from po_items where po_id = :po_id and size = 'L'));
select t.eq('300 Black L hoodies in plain stock', (select qty from blank_stock where colour = 'Black' and size = 'L' and fit = 'hoodie') >= 300, true);
\o
\echo '\nALL GARMENT PO RULES PASSED ✅'
