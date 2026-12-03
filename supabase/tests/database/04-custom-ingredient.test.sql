begin;
select plan(31);

insert into auth.users (id, instance_id, aud, role, email)
values
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a@example.com'),
  ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b@example.com');

select * from tests.assert_owner_rls(
  'public.custom_ingredient',
  '00000000-0000-0000-0000-00000000000a',
  '00000000-0000-0000-0000-00000000000b',
  'id, name, kind, schema_version, body',
  $$gen_random_uuid(), 'Pilsner malt', 'fermentable', 1, '{"potentialPpg":37,"colourLovibond":1.5,"fermentable":true}'::jsonb$$
);

create function tests.malt() returns jsonb language sql as $$
  select '{"potentialPpg":37,"colourLovibond":1.5,"fermentable":true}'::jsonb
$$;

select throws_ok(
  $$insert into public.custom_ingredient (id, owner_id, name, kind, body)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'x', 'grain', tests.malt())$$,
  '23514', null, 'an unknown kind is rejected'
);
select throws_ok(
  $$insert into public.custom_ingredient (id, owner_id, name, kind, body)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'x', 'misc', tests.malt())$$,
  '23514', null, 'misc is not a kind yet'
);
select throws_ok(
  $$insert into public.custom_ingredient (id, owner_id, name, kind, body)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'x', 'fermentable', tests.malt() || '{"potentialPpg":"37"}')$$,
  '23514', null, 'a wrong-typed fermentable field is rejected'
);
select throws_ok(
  $$insert into public.custom_ingredient (id, owner_id, name, kind, body)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'x', 'fermentable', tests.malt() || '{"potentialPpg":"abc"}')$$,
  '23514', null, 'a non-numeric string is rejected with a check violation'
);
select throws_ok(
  $$insert into public.custom_ingredient (id, owner_id, name, kind, body)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'x', 'fermentable', tests.malt() - 'colourLovibond')$$,
  '23514', null, 'a missing fermentable field is rejected'
);
select throws_ok(
  $$insert into public.custom_ingredient (id, owner_id, name, kind, body)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'x', 'fermentable', tests.malt() || '{"potentialPpg":51}')$$,
  '23514', null, 'potentialPpg above 50 is rejected'
);
select throws_ok(
  $$insert into public.custom_ingredient (id, owner_id, name, kind, body)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'x', 'fermentable', tests.malt() || '{"colourLovibond":-1}')$$,
  '23514', null, 'negative colour is rejected'
);
select throws_ok(
  $$insert into public.custom_ingredient (id, owner_id, name, kind, body)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'x', 'fermentable', tests.malt() || '{"fermentable":"yes"}')$$,
  '23514', null, 'a non-boolean fermentable flag is rejected'
);
select throws_ok(
  $$insert into public.custom_ingredient (id, owner_id, name, kind, body)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'x', 'hop', '{"alphaAcidPercent":0}'::jsonb)$$,
  '23514', null, 'zero alpha acid is rejected'
);
select throws_ok(
  $$insert into public.custom_ingredient (id, owner_id, name, kind, body)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'x', 'hop', '{"alphaAcidPercent":31}'::jsonb)$$,
  '23514', null, 'alpha acid above 30 is rejected'
);
select throws_ok(
  $$insert into public.custom_ingredient (id, owner_id, name, kind, body)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'x', 'hop', '{}'::jsonb)$$,
  '23514', null, 'a hop without alpha acid is rejected'
);
select throws_ok(
  $$insert into public.custom_ingredient (id, owner_id, name, kind, body)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'x', 'yeast', '{"attenuation":75}'::jsonb)$$,
  '23514', null, 'attenuation above 1 is rejected'
);
select throws_ok(
  $$insert into public.custom_ingredient (id, owner_id, name, kind, body)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'x', 'yeast', '{"attenuation":0}'::jsonb)$$,
  '23514', null, 'zero attenuation is rejected'
);
select throws_ok(
  $$insert into public.custom_ingredient (id, owner_id, name, kind, body)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'x', 'yeast', '{"attenuation":"0.75"}'::jsonb)$$,
  '23514', null, 'a string attenuation is rejected'
);
select throws_ok(
  $$insert into public.custom_ingredient (id, owner_id, name, kind, body)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'x', 'fermentable', '[]'::jsonb)$$,
  '23514', null, 'a non-object body is rejected'
);
select throws_ok(
  $$insert into public.custom_ingredient (id, owner_id, name, kind, body)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', repeat('x', 101), 'hop', '{"alphaAcidPercent":5}'::jsonb)$$,
  '23514', null, 'a name over 100 characters is rejected'
);
select throws_ok(
  $$insert into public.custom_ingredient (id, owner_id, name, kind, schema_version, body)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'x', 'hop', 2, '{"alphaAcidPercent":5}'::jsonb)$$,
  '23514', null, 'an unknown schema_version is rejected'
);
select lives_ok(
  $$insert into public.custom_ingredient (id, owner_id, name, kind, body)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'Pilsner', 'fermentable', tests.malt()),
           (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'Hop', 'hop', '{"alphaAcidPercent":12,"extra":true}'),
           (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'Yeast', 'yeast', '{"attenuation":0.75}')$$,
  'valid rows of every kind are accepted, extra fields allowed'
);
select ok(
  exists (
    select 1 from pg_constraint
    where conrelid = 'public.custom_ingredient'::regclass
      and contype = 'u'
      and conkey = (
        select array_agg(attnum order by array_position(array['id', 'owner_id'], attname::text))
        from pg_attribute
        where attrelid = 'public.custom_ingredient'::regclass and attname in ('id', 'owner_id')
      )
  ),
  'unique (id, owner_id) exists'
);
select ok(
  not has_table_privilege('anon', 'public.custom_ingredient', 'select'),
  'anon cannot select'
);

select * from finish();
rollback;
