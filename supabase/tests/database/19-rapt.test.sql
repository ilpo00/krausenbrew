begin;
select plan(9);

insert into auth.users (id, instance_id, aud, role, email)
values ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a@example.com');

insert into public.rapt_link (owner_id, key_hash)
values ('00000000-0000-0000-0000-00000000000a', encode(sha256(convert_to('test-key-0123456789abcdef', 'UTF8')), 'hex'));

set local role anon;
select is(public.ingest_rapt_reading('wrong-key-0123456789abcdef', 1.040, 19, 'pill'), 'unknown_key', 'a wrong key stores nothing');
select is(public.ingest_rapt_reading('short', 1.040, 19, 'pill'), 'unknown_key', 'a short key is refused');
select is(public.ingest_rapt_reading('test-key-0123456789abcdef', 1.040, 19, 'pill'), 'no_batch', 'no fermenting batch');
select throws_ok('select * from public.rapt_link', '42501', null, 'anon cannot read the keys');
reset role;

insert into public.batch (id, owner_id, body, status, engine_version)
values ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000000a',
  '{"name":"Test","status":"fermenting","recipe_snapshot":{},"calc_snapshot":{}}', 'fermenting', '1.0.0');

set local role anon;
select is(public.ingest_rapt_reading('test-key-0123456789abcdef', 5, 500, 'pill'), 'no_value', 'values out of range are dropped');
select is(public.ingest_rapt_reading('test-key-0123456789abcdef', 1.040, 19, 'pill'), 'saved', 'a reading is saved');
select is(public.ingest_rapt_reading('test-key-0123456789abcdef', 1.039, 19, 'pill'), 'too_soon', 'a second reading within ten minutes is skipped');
reset role;

select results_eq(
  $$ select gravity_sg, temperature_c, source, source_device_id from public.reading where batch_id = '00000000-0000-0000-0000-0000000000b1' $$,
  $$ values (1.040::numeric, 19::numeric, 'rapt'::text, 'pill'::text) $$,
  'the row holds what was sent'
);
select is((select last_result from public.rapt_link where owner_id = '00000000-0000-0000-0000-00000000000a'), 'too_soon', 'the link records the last result');

select * from finish();
rollback;
