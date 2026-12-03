begin;
select plan(23);

insert into auth.users (id, instance_id, aud, role, email)
values
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a@example.com'),
  ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b@example.com');

select * from tests.assert_owner_rls(
  'public.equipment_profile',
  '00000000-0000-0000-0000-00000000000a',
  '00000000-0000-0000-0000-00000000000b',
  'id, name, schema_version, body',
  $$gen_random_uuid(), 'Brew Monk 30L', 1, '{"batchSizeL":23,"lossesL":0.2,"boilOffLPerHour":3.6,"mashRatioLPerKg":2.7,"mashDeadSpaceL":7,"grainAbsorptionLPerKg":1.043,"efficiency":0.794}'::jsonb$$
);

create function tests.valid_body() returns jsonb language sql as $$
  select '{"batchSizeL":23,"lossesL":0.2,"boilOffLPerHour":3.6,"mashRatioLPerKg":2.7,"mashDeadSpaceL":7,"grainAbsorptionLPerKg":1.043,"efficiency":0.794}'::jsonb
$$;

select throws_ok(
  $$insert into public.equipment_profile (id, owner_id, name, body)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'x', tests.valid_body() || '{"boilOffLPerHour":-1}')$$,
  '23514', null, 'negative boil-off is rejected'
);
select throws_ok(
  $$insert into public.equipment_profile (id, owner_id, name, body)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'x', tests.valid_body() || '{"efficiency":1.01}')$$,
  '23514', null, 'efficiency above 1 is rejected'
);
select throws_ok(
  $$insert into public.equipment_profile (id, owner_id, name, body)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'x', tests.valid_body() - 'mashDeadSpaceL')$$,
  '23514', null, 'a missing field is rejected'
);
select throws_ok(
  $$insert into public.equipment_profile (id, owner_id, name, body)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'x', '[]'::jsonb)$$,
  '23514', null, 'a non-object body is rejected'
);
select throws_ok(
  $$insert into public.equipment_profile (id, owner_id, name, body)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'x', tests.valid_body() || '{"batchSizeL":"23"}')$$,
  '23514', null, 'a non-numeric field is rejected'
);
select throws_ok(
  $$insert into public.equipment_profile (id, owner_id, name, body)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'x', tests.valid_body() || '{"mashRatioLPerKg":0}')$$,
  '23514', null, 'a zero mash ratio is rejected'
);
select throws_ok(
  $$insert into public.equipment_profile (id, owner_id, name, schema_version, body)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'x', 2, tests.valid_body())$$,
  '23514', null, 'an unknown schema_version is rejected'
);
select throws_ok(
  $$insert into public.equipment_profile (id, owner_id, name, body)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'x', tests.valid_body() || '{"batchSizeL":1e300}')$$,
  '23514', null, 'an absurd batch size is rejected'
);
select throws_ok(
  $$insert into public.equipment_profile (id, owner_id, name, body)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', repeat('x', 101), tests.valid_body())$$,
  '23514', null, 'a name over 100 characters is rejected'
);
select lives_ok(
  $$insert into public.equipment_profile (id, owner_id, name, body)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'second', tests.valid_body())$$,
  'one owner can have several profiles'
);

select ok(
  exists (
    select 1 from pg_constraint
    where conrelid = 'public.equipment_profile'::regclass
      and contype = 'u'
      and conkey = (
        select array_agg(attnum order by array_position(array['id', 'owner_id'], attname::text))
        from pg_attribute
        where attrelid = 'public.equipment_profile'::regclass and attname in ('id', 'owner_id')
      )
  ),
  'unique (id, owner_id) exists'
);

select ok(
  not has_table_privilege('anon', 'public.equipment_profile', 'select'),
  'anon cannot select'
);

select * from finish();
rollback;
