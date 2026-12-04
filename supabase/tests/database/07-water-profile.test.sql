begin;
select plan(22);

insert into auth.users (id, instance_id, aud, role, email)
values
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a@example.com'),
  ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b@example.com');

select * from tests.assert_owner_rls(
  'public.water_profile',
  '00000000-0000-0000-0000-00000000000a',
  '00000000-0000-0000-0000-00000000000b',
  'id, name, schema_version, body',
  $$gen_random_uuid(), 'Tap', 1, '{"calciumPpm":50,"magnesiumPpm":10,"sodiumPpm":15,"chloridePpm":30,"sulfatePpm":40,"bicarbonatePpm":120}'::jsonb$$
);

create function tests.valid_body() returns jsonb language sql as $$
  select '{"calciumPpm":50,"magnesiumPpm":10,"sodiumPpm":15,"chloridePpm":30,"sulfatePpm":40,"bicarbonatePpm":120}'::jsonb
$$;

select throws_ok(
  $$insert into public.water_profile (id, owner_id, name, body)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'x', tests.valid_body() || '{"sodiumPpm":-1}')$$,
  '23514', null, 'a negative ion is rejected'
);
select throws_ok(
  $$insert into public.water_profile (id, owner_id, name, body)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'x', tests.valid_body() || '{"calciumPpm":1000.01}')$$,
  '23514', null, 'an ion above range is rejected'
);
select throws_ok(
  $$insert into public.water_profile (id, owner_id, name, body)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'x', tests.valid_body() - 'bicarbonatePpm')$$,
  '23514', null, 'a missing ion is rejected'
);
select throws_ok(
  $$insert into public.water_profile (id, owner_id, name, body)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'x', tests.valid_body() || '{"sulfatePpm":"40"}')$$,
  '23514', null, 'a string ion is rejected'
);
select throws_ok(
  $$insert into public.water_profile (id, owner_id, name, body)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'x', '[]'::jsonb)$$,
  '23514', null, 'a non-object body is rejected'
);
select throws_ok(
  $$insert into public.water_profile (id, owner_id, name, schema_version, body)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'x', 2, tests.valid_body())$$,
  '23514', null, 'an unknown schema_version is rejected'
);
select throws_ok(
  $$insert into public.water_profile (id, owner_id, name, body)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', repeat('x', 101), tests.valid_body())$$,
  '23514', null, 'a name over 100 characters is rejected'
);
select lives_ok(
  $$insert into public.water_profile (id, owner_id, name, body)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'edges', tests.valid_body() || '{"calciumPpm":0,"magnesiumPpm":1000}')$$,
  'the range edges 0 and 1000 are accepted'
);
select lives_ok(
  $$insert into public.water_profile (id, owner_id, name, body)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'second', tests.valid_body())$$,
  'one owner can have several profiles'
);

select ok(
  exists (
    select 1 from pg_constraint
    where conrelid = 'public.water_profile'::regclass
      and contype = 'u'
      and conkey = (
        select array_agg(attnum order by array_position(array['id', 'owner_id'], attname::text))
        from pg_attribute
        where attrelid = 'public.water_profile'::regclass and attname in ('id', 'owner_id')
      )
  ),
  'unique (id, owner_id) exists'
);

select ok(
  not has_table_privilege('anon', 'public.water_profile', 'select'),
  'anon cannot select'
);

select * from finish();
rollback;
