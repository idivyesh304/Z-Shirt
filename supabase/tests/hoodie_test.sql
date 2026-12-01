-- SINDIICAT · Hoodies as a third product type
\set ON_ERROR_STOP on
\set QUIET on
\o /dev/null
\set as_aaryak   'reset role; select set_config(''request.jwt.claim.sub'', (select id::text from auth.users where email=''aaryak@example.com''), false); set role authenticated;'
\set as_mahendra 'reset role; select set_config(''request.jwt.claim.sub'', (select id::text from auth.users where email=''mahendra@example.com''), false); set role authenticated;'
\set as_guest    'reset role; select set_config(''request.jwt.claim.sub'', '''', false); set role anon;'

\echo '\n== H1. A hoodie product =='
:as_aaryak
select upsert_product(jsonb_build_object('name', 'SC Night Hoodie', 'type', 'Hoodie', 'fit', 'hoodie', 'mrp', 1999, 'price', 1499,
  'fabric', 'Cotton fleece', 'gsm', 320,
  'variants', jsonb_build_array(jsonb_build_object('colour', 'Black', 'colour_hex', '#111111', 'size', 'L'), jsonb_build_object('colour', 'Black', 'colour_hex', '#111111', 'size', '7XL')))) as p_h \gset
select t.eq('saved as a hoodie', (select fit from products where id = :p_h), 'hoodie');
select t.eq('hoodie SKUs start SC-HD', (select bool_and(sku like 'SC-HD-%') from product_variants where product_id = :p_h), true);
select t.eq('sizes up to 7XL', (select count(*) from product_variants where product_id = :p_h and size = '7XL'), 1::bigint);
select t.eq('GST follows the price (5% up to the limit)', (select gst_rate from products where id = :p_h), 5::numeric);
select upsert_product(jsonb_build_object('name', 'SC Zip Hoodie', 'type', 'Hoodie', 'mrp', 3499, 'price', 2999)) as p_h2 \gset
select t.eq('"Hoodie" as the type is enough', (select fit from products where id = :p_h2), 'hoodie');
select t.eq('GST 18% above the limit', (select gst_rate from products where id = :p_h2), 18::numeric);
select t.eq('label reads Hoodie', fit_label('hoodie'), 'Hoodie');
:as_guest
select t.eq('shop sees it as a hoodie', (select fit_label from catalog where id = :p_h), 'Hoodie');

\echo '\n== H2. Plain hoodie stock, damage and purchase orders =='
:as_mahendra
select add_blanks('Black', '#111111', 'L', 12, 'purchase', 3600, 'Fleece Mills', 'Hoodie');
select t.eq('plain hoodies kept as their own line', (select qty from blank_stock where colour = 'Black' and size = 'L' and fit = 'hoodie'), 12);
select report_damage(jsonb_build_object('item', 'blank', 'fit', 'hoodie', 'colour', 'black', 'size', 'l', 'qty', 1, 'vendor', 'Fleece Mills', 'ask', 'replace', 'reason', 'Zip broken', 'photos', '["m/h1.jpg"]'::jsonb)) as c1 \gset
select t.eq('damaged hoodie leaves hoodie stock', (select qty from blank_stock where colour = 'Black' and size = 'L' and fit = 'hoodie'), 11);
select t.eq('claim says Hoodie', (select what from damage_board where id = :c1), 'Hoodie · Black / L');
select (save_vendor('{"category":"plain","name":"Fleece Mills","phone":"9811122300","state_code":"24"}'::jsonb))->>'id' as v1 \gset
select (save_po(jsonb_build_object('po_type', 'plain', 'vendor_id', :v1, 'terms', '["Match the swatch"]'::jsonb,
  'items', jsonb_build_array(jsonb_build_object('description', 'Hoodie · 320 GSM fleece · Black · XL', 'qty', 20, 'rate', 300, 'gst_rate', 5, 'colour', 'black', 'colour_hex', '#111111', 'size', 'xl', 'specs', jsonb_build_object('fit', 'Hoodie')))))) as po \gset
select (:'po'::jsonb)->>'id' as po_id \gset
select t.eq('PO line remembers Hoodie', (select fit from po_items where po_id = :po_id), 'hoodie');

\echo '\n== H3. Accounts by type =='
:as_aaryak
select t.eq('profit report has a Hoodie line', (select count(*) from fit_profit where fit = 'hoodie'), 1::bigint);
select t.eq('plain hoodies counted', (select blank_stock from fit_profit where fit = 'hoodie'), 11);
select t.eq('older tees untouched', (select fit from products where name = 'Z Basic Tee'), 'oversized');
\o
\echo '\nALL HOODIE RULES PASSED ✅'
