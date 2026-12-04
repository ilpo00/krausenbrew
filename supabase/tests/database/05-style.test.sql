begin;
select plan(28);

insert into auth.users (id, instance_id, aud, role, email)
values
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a@example.com'),
  ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b@example.com');

select * from tests.assert_owner_rls(
  'public.style',
  '00000000-0000-0000-0000-00000000000a',
  '00000000-0000-0000-0000-00000000000b',
  'id, name, schema_version, body',
  $$gen_random_uuid(), 'House pale ale', 1, '{"ogMin":1.044,"ogMax":1.056,"fgMin":1.008,"fgMax":1.014,"ibuMin":20,"ibuMax":40,"srmMin":3,"srmMax":7,"abvMin":4.5,"abvMax":5.5}'::jsonb$$
);

create function tests.pale() returns jsonb language sql as $$
  select '{"ogMin":1.044,"ogMax":1.056,"fgMin":1.008,"fgMax":1.014,"ibuMin":20,"ibuMax":40,"srmMin":3,"srmMax":7,"abvMin":4.5,"abvMax":5.5}'::jsonb
$$;

select throws_ok(
  $$insert into public.style (id, owner_id, name, body)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'x', tests.pale() || '{"ogMin":"1.040"}')$$,
  '23514', null, 'a wrong-typed field is rejected'
);
select throws_ok(
  $$insert into public.style (id, owner_id, name, body)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'x', tests.pale() || '{"ogMin":"abc"}')$$,
  '23514', null, 'a non-numeric string is rejected with a check violation'
);
select throws_ok(
  $$insert into public.style (id, owner_id, name, body)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'x', tests.pale() - 'ibuMax')$$,
  '23514', null, 'a missing field is rejected'
);
select throws_ok(
  $$insert into public.style (id, owner_id, name, body)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'x', tests.pale() || '{"ogMax":1.3}')$$,
  '23514', null, 'OG above 1.200 is rejected'
);
select throws_ok(
  $$insert into public.style (id, owner_id, name, body)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'x', tests.pale() || '{"fgMin":0.99}')$$,
  '23514', null, 'FG below 1.000 is rejected'
);
select throws_ok(
  $$insert into public.style (id, owner_id, name, body)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'x', tests.pale() || '{"ibuMax":151}')$$,
  '23514', null, 'IBU above 150 is rejected'
);
select throws_ok(
  $$insert into public.style (id, owner_id, name, body)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'x', tests.pale() || '{"srmMax":101}')$$,
  '23514', null, 'SRM above 100 is rejected'
);
select throws_ok(
  $$insert into public.style (id, owner_id, name, body)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'x', tests.pale() || '{"abvMax":21}')$$,
  '23514', null, 'ABV above 20 is rejected'
);
select throws_ok(
  $$insert into public.style (id, owner_id, name, body)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'x', tests.pale() || '{"ogMin":1.060,"ogMax":1.050}')$$,
  '23514', null, 'OG min above max is rejected'
);
select throws_ok(
  $$insert into public.style (id, owner_id, name, body)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'x', tests.pale() || '{"ibuMin":40,"ibuMax":20}')$$,
  '23514', null, 'IBU min above max is rejected'
);
select throws_ok(
  $$insert into public.style (id, owner_id, name, body)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'x', tests.pale() || '{"srmMin":9,"srmMax":4}')$$,
  '23514', null, 'SRM min above max is rejected'
);
select throws_ok(
  $$insert into public.style (id, owner_id, name, body)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'x', '[]'::jsonb)$$,
  '23514', null, 'a non-object body is rejected'
);
select throws_ok(
  $$insert into public.style (id, owner_id, name, body)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', repeat('x', 101), tests.pale())$$,
  '23514', null, 'a name over 100 characters is rejected'
);
select throws_ok(
  $$insert into public.style (id, owner_id, name, schema_version, body)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'x', 2, tests.pale())$$,
  '23514', null, 'an unknown schema_version is rejected'
);
select lives_ok(
  $$insert into public.style (id, owner_id, name, body)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'Equal bounds', tests.pale() || '{"abvMin":5,"abvMax":5}')$$,
  'a range whose min equals its max is accepted'
);
select ok(
  exists (
    select 1 from pg_constraint
    where conrelid = 'public.style'::regclass
      and contype = 'u'
      and conkey = (
        select array_agg(attnum order by array_position(array['id', 'owner_id'], attname::text))
        from pg_attribute
        where attrelid = 'public.style'::regclass and attname in ('id', 'owner_id')
      )
  ),
  'unique (id, owner_id) exists'
);
select ok(
  not has_table_privilege('anon', 'public.style', 'select'),
  'anon cannot select'
);

select * from finish();
rollback;
