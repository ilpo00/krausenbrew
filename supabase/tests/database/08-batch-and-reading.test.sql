begin;
select no_plan();

insert into auth.users (id, instance_id, aud, role, email)
values
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a@example.com'),
  ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b@example.com');

create function tests.count_as(p_user uuid, p_sql text) returns bigint language plpgsql as $$
declare v_count bigint;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin
    execute 'select count(*) from (' || p_sql || ') q' into v_count;
  exception when others then
    execute 'reset role';
    raise;
  end;
  execute 'reset role';
  return v_count;
end;
$$;

create function tests.exec_as(p_user uuid, p_sql text) returns bigint language plpgsql as $$
declare v_count bigint;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin
    execute p_sql;
    get diagnostics v_count = row_count;
  exception when others then
    execute 'reset role';
    raise;
  end;
  execute 'reset role';
  return v_count;
end;
$$;

create function tests.save_batch_as(p_user uuid, p_id uuid, p_expected bigint, p_body jsonb, p_reason text default null)
returns jsonb language plpgsql as $$
declare v_result jsonb;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin
    select public.save_document('batch', p_id, p_expected, 1, p_body, p_reason) into v_result;
  exception when others then
    execute 'reset role';
    raise;
  end;
  execute 'reset role';
  return v_result;
end;
$$;

create function tests.batch_body(p_recipe uuid, p_notes text default '', p_snapshot text default 'a')
returns jsonb language sql as $$
  select '{"status":"planned","brewDate":null,"engineVersion":"0.0.0"}'::jsonb
    || jsonb_build_object(
      'recipeId', p_recipe,
      'notes', p_notes,
      'recipe_snapshot', jsonb_build_object('name', p_snapshot),
      'calc_snapshot', jsonb_build_object('og', 1.05)
    )
$$;

insert into public.recipe (id, owner_id, name, body)
values
  ('c1000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'A recipe', '{}'),
  ('c1000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'B recipe', '{}'),
  ('c1000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-00000000000a', 'A second recipe', '{}');

select * from tests.assert_owner_rls(
  'public.batch',
  '00000000-0000-0000-0000-00000000000a',
  '00000000-0000-0000-0000-00000000000b',
  'id, schema_version, engine_version, body',
  $$gen_random_uuid(), 1, '0.0.0', '{"recipe_snapshot":{},"calc_snapshot":{}}'::jsonb$$
);

insert into public.batch (id, owner_id, recipe_id, engine_version, body)
values
  ('ba000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'c1000000-0000-0000-0000-00000000000a', '0.0.0',
    '{"recipe_snapshot":{"name":"A"},"calc_snapshot":{"og":1.05},"notes":"first"}'),
  ('ba000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'c1000000-0000-0000-0000-00000000000b', '0.0.0',
    '{"recipe_snapshot":{"name":"B"},"calc_snapshot":{"og":1.05}}');

select * from tests.assert_owner_rls(
  'public.reading',
  '00000000-0000-0000-0000-00000000000a',
  '00000000-0000-0000-0000-00000000000b',
  'id, batch_id, measured_at, gravity_sg',
  $$gen_random_uuid(), 'ba000000-0000-0000-0000-00000000000a', now(), 1.05$$
);

select ok(
  not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'batch' and column_name ~* '(^|_)(og|fg)(_|$)|gravity'
  ),
  'batch has no OG or FG column'
);
select columns_are(
  'public', 'reading',
  array['id', 'owner_id', 'batch_id', 'measured_at', 'gravity_sg', 'temperature_c', 'role', 'source', 'source_device_id', 'external_id', 'note', 'created_at'],
  'reading has the ADR 0002 columns'
);
select ok(not has_table_privilege('anon', 'public.batch', 'select'), 'anon cannot select batch');
select ok(not has_table_privilege('anon', 'public.reading', 'select'), 'anon cannot select reading');
select ok(
  exists (
    select 1 from pg_constraint
    where conrelid = 'public.batch'::regclass and contype = 'u'
      and conkey = (
        select array_agg(attnum order by array_position(array['id', 'owner_id'], attname::text))
        from pg_attribute
        where attrelid = 'public.batch'::regclass and attname in ('id', 'owner_id')
      )
  ),
  'unique (id, owner_id) exists on batch'
);

select throws_ok(
  $$select tests.exec_as('00000000-0000-0000-0000-00000000000a',
    $q$insert into public.batch (id, recipe_id, engine_version, body)
       values (gen_random_uuid(), 'c1000000-0000-0000-0000-00000000000b', '0.0.0', '{"recipe_snapshot":{},"calc_snapshot":{}}')$q$)$$,
  '23503', null, 'a batch cannot reference another owner recipe'
);
select throws_ok(
  $$select tests.exec_as('00000000-0000-0000-0000-00000000000a',
    $q$insert into public.reading (id, batch_id, measured_at, gravity_sg)
       values (gen_random_uuid(), 'ba000000-0000-0000-0000-00000000000b', now(), 1.05)$q$)$$,
  '23503', null, 'a reading cannot reference another owner batch'
);
select throws_ok(
  $$select tests.exec_as('00000000-0000-0000-0000-00000000000a',
    $q$insert into public.reading (id, owner_id, batch_id, measured_at, gravity_sg)
       values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000b', 'ba000000-0000-0000-0000-00000000000b', now(), 1.05)$q$)$$,
  '42501', null, 'user A cannot insert a reading owned by user B'
);
select throws_ok(
  $$select tests.exec_as('00000000-0000-0000-0000-00000000000b',
    $q$insert into public.reading (id, batch_id, measured_at, gravity_sg)
       values (gen_random_uuid(), 'ba000000-0000-0000-0000-00000000000a', now(), 1.05)$q$)$$,
  '23503', null, 'user B cannot attach a reading to user A batch'
);

select is(
  tests.exec_as('00000000-0000-0000-0000-00000000000a',
    $$insert into public.reading (id, batch_id, measured_at, gravity_sg, role, source, external_id)
      values ('ea000000-0000-0000-0000-000000000001', 'ba000000-0000-0000-0000-00000000000a', now(), 1.05, 'og', 'rapt', 'pill-1')$$),
  1::bigint, 'user A inserts a reading with an external id'
);
select throws_ok(
  $$select tests.exec_as('00000000-0000-0000-0000-00000000000a',
    $q$insert into public.reading (id, batch_id, measured_at, gravity_sg, source, external_id)
       values (gen_random_uuid(), 'ba000000-0000-0000-0000-00000000000a', now(), 1.04, 'rapt', 'pill-1')$q$)$$,
  '23505', null, 'the same (owner, source, external_id) cannot be inserted twice'
);
select is(
  tests.exec_as('00000000-0000-0000-0000-00000000000a',
    $$insert into public.reading (id, batch_id, measured_at, gravity_sg)
      values ('ea000000-0000-0000-0000-000000000002', 'ba000000-0000-0000-0000-00000000000a', now(), 1.01)
      on conflict (id) do nothing$$),
  1::bigint, 'a new reading id is inserted'
);
select is(
  tests.exec_as('00000000-0000-0000-0000-00000000000a',
    $$insert into public.reading (id, batch_id, measured_at, gravity_sg)
      values ('ea000000-0000-0000-0000-000000000002', 'ba000000-0000-0000-0000-00000000000a', now(), 1.01)
      on conflict (id) do nothing$$),
  0::bigint, 'the same reading id sent again inserts nothing'
);
select is(
  (select count(*) from public.reading where id = 'ea000000-0000-0000-0000-000000000002'),
  1::bigint, 'exactly one reading row exists for the repeated id'
);
select results_eq(
  $$select source, role from public.reading where id = 'ea000000-0000-0000-0000-000000000002'$$,
  $$values ('manual'::text, null::text)$$,
  'a reading defaults to the manual source and no role'
);

select throws_ok(
  $$insert into public.reading (id, owner_id, batch_id, measured_at, gravity_sg)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'ba000000-0000-0000-0000-00000000000a', now(), 0.989)$$,
  '23514', null, 'a gravity below 0.990 is rejected'
);
select throws_ok(
  $$insert into public.reading (id, owner_id, batch_id, measured_at, gravity_sg)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'ba000000-0000-0000-0000-00000000000a', now(), 1.201)$$,
  '23514', null, 'a gravity above 1.200 is rejected'
);
select throws_ok(
  $$insert into public.reading (id, owner_id, batch_id, measured_at, temperature_c)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'ba000000-0000-0000-0000-00000000000a', now(), 100.5)$$,
  '23514', null, 'a temperature above 100 is rejected'
);
select throws_ok(
  $$insert into public.reading (id, owner_id, batch_id, measured_at)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'ba000000-0000-0000-0000-00000000000a', now())$$,
  '23514', null, 'a reading needs a gravity or a temperature'
);
select lives_ok(
  $$insert into public.reading (id, owner_id, batch_id, measured_at, temperature_c)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'ba000000-0000-0000-0000-00000000000a', now(), 19.5)$$,
  'a temperature-only reading is accepted'
);
select throws_ok(
  $$insert into public.reading (id, owner_id, batch_id, measured_at, gravity_sg, role)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'ba000000-0000-0000-0000-00000000000a', now(), 1.05, 'pg')$$,
  '23514', null, 'an unknown role is rejected'
);
select throws_ok(
  $$insert into public.reading (id, owner_id, batch_id, measured_at, gravity_sg, source)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'ba000000-0000-0000-0000-00000000000a', now(), 1.05, 'guess')$$,
  '23514', null, 'an unknown source is rejected'
);
select throws_ok(
  $$insert into public.reading (id, owner_id, batch_id, measured_at, gravity_sg, note)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'ba000000-0000-0000-0000-00000000000a', now(), 1.05, repeat('x', 501))$$,
  '23514', null, 'a note over 500 characters is rejected'
);

select throws_ok(
  $$insert into public.batch (id, owner_id, engine_version, status, body)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', '0.0.0', 'boiling', '{"recipe_snapshot":{},"calc_snapshot":{}}')$$,
  '23514', null, 'an unknown batch status is rejected'
);
select throws_ok(
  $$insert into public.batch (id, owner_id, engine_version, body)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', '0.0.0', '{"calc_snapshot":{}}')$$,
  '23514', null, 'a batch without a recipe snapshot is rejected'
);
select throws_ok(
  $$insert into public.batch (id, owner_id, engine_version, body)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', '0.0.0', '{"recipe_snapshot":{}}')$$,
  '23514', null, 'a batch without a calc snapshot is rejected'
);
select throws_ok(
  $$insert into public.batch (id, owner_id, engine_version, body)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', '0.0.0', '{"recipe_snapshot":[],"calc_snapshot":{}}')$$,
  '23514', null, 'a snapshot that is not an object is rejected'
);
select throws_ok(
  $$insert into public.batch (id, owner_id, engine_version, body)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', '0.0.0', '{"recipe_snapshot":{},"calc_snapshot":{},"notes":5}')$$,
  '23514', null, 'notes that are not text are rejected'
);
select throws_ok(
  $$insert into public.batch (id, owner_id, engine_version, body)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', '0.0.0',
      jsonb_build_object('recipe_snapshot', '{}'::jsonb, 'calc_snapshot', '{}'::jsonb, 'notes', repeat('x', 10001)))$$,
  '23514', null, 'notes over 10000 characters are rejected'
);
select throws_ok(
  $$insert into public.batch (id, owner_id, engine_version, body)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', '0.0.0',
      jsonb_build_object('recipe_snapshot', '{}'::jsonb, 'calc_snapshot', '{}'::jsonb, 'pad', repeat('x', 524288)))$$,
  '23514', null, 'a body over 512 KB is rejected'
);
select throws_ok(
  $$insert into public.batch (id, owner_id, schema_version, engine_version, body)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 2, '0.0.0', '{"recipe_snapshot":{},"calc_snapshot":{}}')$$,
  '23514', null, 'an unknown schema_version is rejected'
);

select throws_ok(
  $$update public.batch set body = jsonb_set(body, '{recipe_snapshot}', '{"name":"changed"}') where id = 'ba000000-0000-0000-0000-00000000000a'$$,
  '23514', null, 'a direct update cannot change recipe_snapshot'
);
select throws_ok(
  $$update public.batch set body = jsonb_set(body, '{calc_snapshot}', '{"og":1.06}') where id = 'ba000000-0000-0000-0000-00000000000a'$$,
  '23514', null, 'a direct update cannot change calc_snapshot'
);
select throws_ok(
  $$update public.batch set engine_version = '9.9.9' where id = 'ba000000-0000-0000-0000-00000000000a'$$,
  '23514', null, 'a direct update cannot change engine_version'
);
select throws_ok(
  $$update public.batch set recipe_id = 'c1000000-0000-0000-0000-0000000000a2' where id = 'ba000000-0000-0000-0000-00000000000a'$$,
  '23514', null, 'a direct update cannot point the batch at another recipe'
);
select lives_ok(
  $$update public.batch
    set body = jsonb_set(body, '{notes}', '"second"'), brew_date = '2026-12-04', status = 'brewing'
    where id = 'ba000000-0000-0000-0000-00000000000a'$$,
  'notes, brew_date and status stay editable'
);
select results_eq(
  $$select body ->> 'notes', brew_date::text, status from public.batch where id = 'ba000000-0000-0000-0000-00000000000a'$$,
  $$values ('second'::text, '2026-12-04'::text, 'brewing'::text)$$,
  'the editable fields were updated'
);
select is(
  (select body -> 'recipe_snapshot' from public.batch where id = 'ba000000-0000-0000-0000-00000000000a'),
  '{"name":"A"}'::jsonb, 'the snapshot is unchanged'
);

select is(
  tests.save_batch_as('00000000-0000-0000-0000-00000000000a', 'ba000000-0000-0000-0000-0000000000c1', 0,
    tests.batch_body('c1000000-0000-0000-0000-00000000000a', 'hello')),
  '{"status":"ok","version":1}'::jsonb, 'save_document creates a batch as version 1'
);
select ok(
  exists (
    select 1 from public.batch
    where id = 'ba000000-0000-0000-0000-0000000000c1' and version = 1 and status = 'planned' and brew_date is null
      and engine_version = '0.0.0' and recipe_id = 'c1000000-0000-0000-0000-00000000000a'
  ),
  'recipe_id, status, brew_date and engine_version are taken from the body'
);
select is(
  (select count(*) from public.document_revision where subject_table = 'batch' and subject_id = 'ba000000-0000-0000-0000-0000000000c1' and reason = 'checkpoint'),
  1::bigint, 'creating a batch writes a checkpoint'
);
select is(
  tests.save_batch_as('00000000-0000-0000-0000-00000000000a', 'ba000000-0000-0000-0000-0000000000c1', 1,
    tests.batch_body('c1000000-0000-0000-0000-00000000000a', 'hello again') || '{"brewDate":"2026-12-05"}'),
  '{"status":"ok","version":2}'::jsonb, 'notes and brew date update to version 2'
);
select results_eq(
  $$select brew_date::text, body ->> 'notes' from public.batch where id = 'ba000000-0000-0000-0000-0000000000c1'$$,
  $$values ('2026-12-05'::text, 'hello again'::text)$$,
  'the denormalised brew_date follows the body'
);
select is(
  tests.save_batch_as('00000000-0000-0000-0000-00000000000a', 'ba000000-0000-0000-0000-0000000000c1', 2,
    tests.batch_body('c1000000-0000-0000-0000-00000000000a', 'hello again') || '{"brewDate":"2026-12-05"}'),
  '{"status":"ok","version":2}'::jsonb, 'replaying an identical body is a no-op success'
);
select is(
  tests.save_batch_as('00000000-0000-0000-0000-00000000000a', 'ba000000-0000-0000-0000-0000000000c1', 1,
    tests.batch_body('c1000000-0000-0000-0000-00000000000a', 'stale')) ->> 'status',
  'conflict', 'a stale expected_version returns a conflict'
);
select is(
  (select body ->> 'notes' from public.batch where id = 'ba000000-0000-0000-0000-0000000000c1'),
  'hello again', 'a conflict writes nothing'
);
select is(
  tests.save_batch_as('00000000-0000-0000-0000-00000000000a', 'ba000000-0000-0000-0000-0000000000c1', 1,
    tests.batch_body('c1000000-0000-0000-0000-00000000000a', 'mine'), 'conflict'),
  '{"status":"ok","version":3}'::jsonb, 'overwrite_reason conflict writes at the server version plus one'
);
select results_eq(
  $$select version, body ->> 'notes' from public.document_revision
    where subject_table = 'batch' and subject_id = 'ba000000-0000-0000-0000-0000000000c1' and reason = 'conflict_overwritten'$$,
  $$values (2::bigint, 'hello again'::text)$$,
  'the overwritten body is kept as a conflict_overwritten revision'
);
select is(
  tests.save_batch_as('00000000-0000-0000-0000-00000000000a', 'ba000000-0000-0000-0000-0000000000c1', 3,
    tests.batch_body('c1000000-0000-0000-0000-00000000000a', 'mine', 'changed')),
  '{"status":"rejected","reason":"invalid_body"}'::jsonb, 'save_document rejects a changed recipe_snapshot'
);
select is(
  tests.save_batch_as('00000000-0000-0000-0000-00000000000a', 'ba000000-0000-0000-0000-0000000000c1', 3,
    tests.batch_body('c1000000-0000-0000-0000-00000000000a', 'mine') || '{"engineVersion":"9.9.9"}'),
  '{"status":"rejected","reason":"invalid_body"}'::jsonb, 'save_document rejects a changed engine version'
);
select is(
  tests.save_batch_as('00000000-0000-0000-0000-00000000000a', 'ba000000-0000-0000-0000-0000000000c1', 3,
    tests.batch_body('c1000000-0000-0000-0000-00000000000a', 'mine') || jsonb_build_object('calc_snapshot', '{"og":1.07}'::jsonb)),
  '{"status":"rejected","reason":"invalid_body"}'::jsonb, 'save_document rejects a changed calc_snapshot'
);
select is(
  (select body ->> 'notes' from public.batch where id = 'ba000000-0000-0000-0000-0000000000c1'),
  'mine', 'rejected saves write nothing'
);
select is(
  tests.save_batch_as('00000000-0000-0000-0000-00000000000a', 'ba000000-0000-0000-0000-0000000000c2', 0,
    tests.batch_body('c1000000-0000-0000-0000-00000000000a') - 'engineVersion'),
  '{"status":"rejected","reason":"invalid_body"}'::jsonb, 'a batch without an engine version is rejected'
);
select is(
  tests.save_batch_as('00000000-0000-0000-0000-00000000000a', 'ba000000-0000-0000-0000-0000000000c2', 0,
    tests.batch_body('c1000000-0000-0000-0000-00000000000a') || '{"brewDate":"2026-13-45"}'),
  '{"status":"rejected","reason":"invalid_body"}'::jsonb, 'an impossible brew date is rejected'
);
select is(
  tests.save_batch_as('00000000-0000-0000-0000-00000000000a', 'ba000000-0000-0000-0000-0000000000c2', 0,
    tests.batch_body('c1000000-0000-0000-0000-00000000000a') - 'recipe_snapshot'),
  '{"status":"rejected","reason":"invalid_body"}'::jsonb, 'a batch without a recipe snapshot is rejected'
);
select is(
  tests.save_batch_as('00000000-0000-0000-0000-00000000000a', 'ba000000-0000-0000-0000-0000000000c2', 0,
    tests.batch_body('c1000000-0000-0000-0000-00000000000b')),
  '{"status":"rejected","reason":"unknown_reference"}'::jsonb, 'a batch cannot be saved against another owner recipe'
);
select is(
  tests.save_batch_as('00000000-0000-0000-0000-00000000000a', 'ba000000-0000-0000-0000-0000000000c2', 2,
    tests.batch_body('c1000000-0000-0000-0000-00000000000a')),
  '{"status":"rejected","reason":"not_found"}'::jsonb, 'a missing batch with a non-zero expected_version is rejected'
);
select is(
  tests.save_batch_as('00000000-0000-0000-0000-00000000000b', 'ba000000-0000-0000-0000-0000000000c1', 0,
    tests.batch_body('c1000000-0000-0000-0000-00000000000b', 'taken')),
  '{"status":"rejected","reason":"id_taken"}'::jsonb, 'another user cannot claim an existing batch id'
);
select is(
  tests.save_batch_as('00000000-0000-0000-0000-00000000000b', 'ba000000-0000-0000-0000-0000000000c1', 3,
    tests.batch_body('c1000000-0000-0000-0000-00000000000b', 'taken')),
  '{"status":"rejected","reason":"not_found"}'::jsonb, 'another user cannot update a batch they cannot see'
);
select is(
  (select body ->> 'notes' from public.batch where id = 'ba000000-0000-0000-0000-0000000000c1'),
  'mine', 'the owner batch is unchanged by another user'
);

delete from public.recipe where id = 'c1000000-0000-0000-0000-00000000000a';
select results_eq(
  $$select recipe_id::text, owner_id::text, body ->> 'notes' from public.batch where id = 'ba000000-0000-0000-0000-00000000000a'$$,
  $$values (null::text, '00000000-0000-0000-0000-00000000000a'::text, 'second'::text)$$,
  'deleting a recipe keeps its batch and sets recipe_id to null'
);
select is(
  tests.save_batch_as('00000000-0000-0000-0000-00000000000a', 'ba000000-0000-0000-0000-0000000000c1', 3,
    tests.batch_body('c1000000-0000-0000-0000-00000000000a', 'after delete')),
  '{"status":"ok","version":4}'::jsonb, 'a batch whose recipe was deleted can still be edited'
);
select is(
  (select recipe_id::text from public.batch where id = 'ba000000-0000-0000-0000-0000000000c1'),
  null::text, 'editing does not bring the deleted recipe back'
);
select is(
  (select count(*) from public.reading where batch_id = 'ba000000-0000-0000-0000-00000000000a'),
  4::bigint, 'readings stay when the recipe is deleted'
);
delete from public.batch where id = 'ba000000-0000-0000-0000-00000000000a';
select is(
  (select count(*) from public.reading where batch_id = 'ba000000-0000-0000-0000-00000000000a'),
  0::bigint, 'deleting a batch deletes its readings'
);

select * from finish();
rollback;
