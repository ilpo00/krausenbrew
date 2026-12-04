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

create function tests.save_as(p_user uuid, p_id uuid, p_expected bigint, p_body jsonb, p_reason text default null)
returns jsonb language plpgsql as $$
declare v_result jsonb;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin
    select public.save_document('recipe', p_id, p_expected, 1, p_body, p_reason) into v_result;
  exception when others then
    execute 'reset role';
    raise;
  end;
  execute 'reset role';
  return v_result;
end;
$$;

insert into public.equipment_profile (id, owner_id, name, body)
values
  ('e0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'A kit', '{"batchSizeL":23,"lossesL":0.2,"boilOffLPerHour":3.6,"mashDeadSpaceL":7,"mashRatioLPerKg":2.7,"grainAbsorptionLPerKg":1.043,"efficiency":0.794}'),
  ('e0000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'B kit', '{"batchSizeL":23,"lossesL":0.2,"boilOffLPerHour":3.6,"mashDeadSpaceL":7,"mashRatioLPerKg":2.7,"grainAbsorptionLPerKg":1.043,"efficiency":0.794}');
insert into public.style (id, owner_id, name, body)
values
  ('50000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'A style', '{"ogMin":1.044,"ogMax":1.056,"fgMin":1.008,"fgMax":1.014,"ibuMin":20,"ibuMax":40,"srmMin":3,"srmMax":7,"abvMin":4.5,"abvMax":5.5}'),
  ('50000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'B style', '{"ogMin":1.044,"ogMax":1.056,"fgMin":1.008,"fgMax":1.014,"ibuMin":20,"ibuMax":40,"srmMin":3,"srmMax":7,"abvMin":4.5,"abvMax":5.5}');

select * from tests.assert_owner_rls(
  'public.recipe',
  '00000000-0000-0000-0000-00000000000a',
  '00000000-0000-0000-0000-00000000000b',
  'id, name, schema_version, body',
  $$gen_random_uuid(), 'Pale ale', 1, '{}'::jsonb$$
);

select throws_ok(
  $$insert into public.recipe (id, owner_id, name, body) values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', repeat('x', 101), '{}')$$,
  '23514', null, 'a recipe name over 100 characters is rejected'
);
select throws_ok(
  $$insert into public.recipe (id, owner_id, name, body) values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', '', '{}')$$,
  '23514', null, 'an empty recipe name is rejected'
);
select throws_ok(
  $$insert into public.recipe (id, owner_id, name, body) values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'x', '[]')$$,
  '23514', null, 'a non-object body is rejected'
);
select throws_ok(
  $$insert into public.recipe (id, owner_id, name, body)
    values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'x', jsonb_build_object('pad', repeat('x', 262144)))$$,
  '23514', null, 'a body over 256 KB is rejected'
);
select throws_ok(
  $$insert into public.recipe (id, owner_id, name, schema_version, body) values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'x', 2, '{}')$$,
  '23514', null, 'an unknown schema_version is rejected'
);
select ok(
  exists (
    select 1 from pg_constraint
    where conrelid = 'public.recipe'::regclass
      and contype = 'u'
      and conkey = (
        select array_agg(attnum order by array_position(array['id', 'owner_id'], attname::text))
        from pg_attribute
        where attrelid = 'public.recipe'::regclass and attname in ('id', 'owner_id')
      )
  ),
  'unique (id, owner_id) exists'
);
select ok(not has_table_privilege('anon', 'public.recipe', 'select'), 'anon cannot select recipe');
select lives_ok(
  $$select tests.exec_as('00000000-0000-0000-0000-00000000000a',
    $q$insert into public.recipe (id, name, equipment_profile_id, style_id, body)
       values (gen_random_uuid(), 'Own refs', 'e0000000-0000-0000-0000-00000000000a', '50000000-0000-0000-0000-00000000000a', '{}')$q$)$$,
  'a recipe can reference its own equipment profile and style'
);
select throws_ok(
  $$select tests.exec_as('00000000-0000-0000-0000-00000000000a',
    $q$insert into public.recipe (id, name, equipment_profile_id, body)
       values (gen_random_uuid(), 'Foreign equipment', 'e0000000-0000-0000-0000-00000000000b', '{}')$q$)$$,
  '23503', null, 'a recipe cannot reference another owner equipment profile'
);
select throws_ok(
  $$select tests.exec_as('00000000-0000-0000-0000-00000000000a',
    $q$insert into public.recipe (id, name, style_id, body)
       values (gen_random_uuid(), 'Foreign style', '50000000-0000-0000-0000-00000000000b', '{}')$q$)$$,
  '23503', null, 'a recipe cannot reference another owner style'
);

select ok((select relrowsecurity from pg_class where oid = 'public.document_revision'::regclass), 'document_revision has row level security');
select is(
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'document_revision'),
  2::bigint, 'document_revision has exactly a select and an insert policy'
);
select ok(
  not has_table_privilege('authenticated', 'public.document_revision', 'update')
    and not has_table_privilege('authenticated', 'public.document_revision', 'delete'),
  'document_revision cannot be updated or deleted by authenticated'
);
select is(
  tests.exec_as('00000000-0000-0000-0000-00000000000a',
    $$insert into public.document_revision (subject_table, subject_id, version, body, reason)
      values ('recipe', gen_random_uuid(), 1, '{}', 'checkpoint')$$),
  1::bigint, 'user A inserts own revision'
);
select is(tests.count_as('00000000-0000-0000-0000-00000000000b', 'select * from public.document_revision'), 0::bigint, 'user B cannot read user A revisions');
select throws_ok(
  $$select tests.exec_as('00000000-0000-0000-0000-00000000000b',
    $q$insert into public.document_revision (owner_id, subject_table, subject_id, version, body, reason)
       values ('00000000-0000-0000-0000-00000000000a', 'recipe', gen_random_uuid(), 1, '{}', 'checkpoint')$q$)$$,
  '42501', null, 'user B cannot insert a revision for user A'
);
select throws_ok(
  $$select tests.exec_as('00000000-0000-0000-0000-00000000000a', $q$update public.document_revision set body = '{"x":1}'$q$)$$,
  '42501', null, 'a revision cannot be updated'
);
select throws_ok(
  $$select tests.exec_as('00000000-0000-0000-0000-00000000000a', $q$delete from public.document_revision$q$)$$,
  '42501', null, 'a revision cannot be deleted'
);
select ok(not has_table_privilege('anon', 'public.document_revision', 'select'), 'anon cannot select document_revision');

select ok((select relrowsecurity from pg_class where oid = 'public.client_event'::regclass), 'client_event has row level security');
select is(
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'client_event'),
  2::bigint, 'client_event has exactly a select and an insert policy'
);
select ok(
  not has_table_privilege('authenticated', 'public.client_event', 'update')
    and not has_table_privilege('authenticated', 'public.client_event', 'delete'),
  'client_event cannot be updated or deleted by authenticated'
);
select is(
  tests.exec_as('00000000-0000-0000-0000-00000000000a',
    $$insert into public.client_event (id, kind, occurred_at) values ('c0000000-0000-0000-0000-000000000001', 'save_conflict', now())$$),
  1::bigint, 'user A inserts own event'
);
select is(
  tests.exec_as('00000000-0000-0000-0000-00000000000a',
    $$insert into public.client_event (id, kind, occurred_at) values ('c0000000-0000-0000-0000-000000000001', 'save_conflict', now()) on conflict (id) do nothing$$),
  0::bigint, 'the same event id is inserted only once'
);
select is(tests.count_as('00000000-0000-0000-0000-00000000000b', 'select * from public.client_event'), 0::bigint, 'user B cannot read user A events');
select throws_ok(
  $$select tests.exec_as('00000000-0000-0000-0000-00000000000b',
    $q$insert into public.client_event (id, owner_id, kind, occurred_at)
       values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'save_failed', now())$q$)$$,
  '42501', null, 'user B cannot insert an event for user A'
);
select throws_ok(
  $$select tests.exec_as('00000000-0000-0000-0000-00000000000a', $q$update public.client_event set kind = 'save_recovered'$q$)$$,
  '42501', null, 'an event cannot be updated'
);
select throws_ok(
  $$select tests.exec_as('00000000-0000-0000-0000-00000000000a', $q$delete from public.client_event$q$)$$,
  '42501', null, 'an event cannot be deleted'
);
select throws_ok(
  $$select tests.exec_as('00000000-0000-0000-0000-00000000000a',
    $q$insert into public.client_event (id, kind, occurred_at) values (gen_random_uuid(), 'made_up', now())$q$)$$,
  '23514', null, 'an unknown event kind is rejected'
);
select ok(not has_table_privilege('anon', 'public.client_event', 'select'), 'anon cannot select client_event');

select ok(
  not has_function_privilege('anon', 'public.save_document(text, uuid, bigint, int, jsonb, text)', 'execute'),
  'anon cannot execute save_document'
);

select is(
  tests.save_as('00000000-0000-0000-0000-00000000000a', 'f0000000-0000-0000-0000-000000000001', 0,
    '{"name":"Pale","styleId":"50000000-0000-0000-0000-00000000000a","equipmentProfileId":"e0000000-0000-0000-0000-00000000000a"}'),
  '{"status":"ok","version":1}'::jsonb,
  'a missing row with expected_version 0 is created as version 1'
);
select ok(
  exists (
    select 1 from public.recipe
    where id = 'f0000000-0000-0000-0000-000000000001' and version = 1 and name = 'Pale'
      and style_id = '50000000-0000-0000-0000-00000000000a' and equipment_profile_id = 'e0000000-0000-0000-0000-00000000000a'
  ),
  'name, style and equipment are denormalised from the body'
);
select is(
  (select count(*) from public.document_revision where subject_id = 'f0000000-0000-0000-0000-000000000001' and reason = 'checkpoint'),
  1::bigint, 'creating writes a checkpoint'
);
select is(
  tests.save_as('00000000-0000-0000-0000-00000000000a', 'f0000000-0000-0000-0000-000000000001', 1, '{"name":"Pale 2"}'),
  '{"status":"ok","version":2}'::jsonb,
  'a matching expected_version updates to version 2'
);
select is(
  (select count(*) from public.document_revision where subject_id = 'f0000000-0000-0000-0000-000000000001' and reason = 'checkpoint'),
  1::bigint, 'no second checkpoint inside 10 minutes'
);
update public.document_revision set created_at = now() - interval '11 minutes' where subject_id = 'f0000000-0000-0000-0000-000000000001';
select is(
  tests.save_as('00000000-0000-0000-0000-00000000000a', 'f0000000-0000-0000-0000-000000000001', 2, '{"name":"Pale 3"}'),
  '{"status":"ok","version":3}'::jsonb,
  'a third save succeeds'
);
select is(
  (select count(*) from public.document_revision where subject_id = 'f0000000-0000-0000-0000-000000000001' and reason = 'checkpoint'),
  2::bigint, 'a checkpoint is written once the newest is older than 10 minutes'
);
select is(
  tests.save_as('00000000-0000-0000-0000-00000000000a', 'f0000000-0000-0000-0000-000000000001', 1, '{"name":"Stale"}'),
  '{"status":"conflict","version":3,"server_body":{"name":"Pale 3"}}'::jsonb,
  'a stale expected_version returns a conflict with the server body'
);
select is(
  (select body from public.recipe where id = 'f0000000-0000-0000-0000-000000000001'),
  '{"name":"Pale 3"}'::jsonb, 'a conflict writes nothing'
);
select is(
  (select count(*) from public.document_revision where subject_id = 'f0000000-0000-0000-0000-000000000001' and reason = 'conflict_overwritten'),
  0::bigint, 'a conflict stores no revision'
);
select is(
  tests.save_as('00000000-0000-0000-0000-00000000000a', 'f0000000-0000-0000-0000-000000000001', 3, '{"name":"Pale 3"}'),
  '{"status":"ok","version":3}'::jsonb,
  'replaying an identical body is a no-op success'
);
select is(
  tests.save_as('00000000-0000-0000-0000-00000000000a', 'f0000000-0000-0000-0000-000000000001', 1, '{"name":"Mine"}', 'conflict'),
  '{"status":"ok","version":4}'::jsonb,
  'overwrite_reason conflict writes at the server version plus one'
);
select is(
  (select body from public.recipe where id = 'f0000000-0000-0000-0000-000000000001'),
  '{"name":"Mine"}'::jsonb, 'the overwriting body is stored'
);
select results_eq(
  $$select version, body from public.document_revision where subject_id = 'f0000000-0000-0000-0000-000000000001' and reason = 'conflict_overwritten'$$,
  $$values (3::bigint, '{"name":"Pale 3"}'::jsonb)$$,
  'the overwritten body is kept as a conflict_overwritten revision'
);

select is(
  tests.save_as('00000000-0000-0000-0000-00000000000a', 'f0000000-0000-0000-0000-000000000001', 4,
    jsonb_build_object('name', 'x', 'pad', repeat('x', 262144))),
  '{"status":"rejected","reason":"invalid_body"}'::jsonb, 'an oversized body is rejected'
);
select is(
  tests.save_as('00000000-0000-0000-0000-00000000000a', 'f0000000-0000-0000-0000-000000000001', 4, '[]'),
  '{"status":"rejected","reason":"invalid_body"}'::jsonb, 'a wrongly typed body is rejected'
);
select is(
  tests.save_as('00000000-0000-0000-0000-00000000000a', 'f0000000-0000-0000-0000-000000000001', 4, jsonb_build_object('name', repeat('x', 101))),
  '{"status":"rejected","reason":"invalid_body"}'::jsonb, 'a name over 100 characters is rejected'
);
select is(
  tests.save_as('00000000-0000-0000-0000-00000000000a', 'f0000000-0000-0000-0000-000000000001', 4, '{"name":"x","styleId":"nope"}'),
  '{"status":"rejected","reason":"invalid_body"}'::jsonb, 'a malformed reference id is rejected'
);
select is(
  tests.save_as('00000000-0000-0000-0000-00000000000a', 'f0000000-0000-0000-0000-000000000001', 4,
    '{"name":"x","styleId":"50000000-0000-0000-0000-00000000000b"}'),
  '{"status":"rejected","reason":"unknown_reference"}'::jsonb, 'another owner style reference is rejected'
);
select is(
  tests.save_as('00000000-0000-0000-0000-00000000000a', 'f0000000-0000-0000-0000-000000000002', 2, '{"name":"x"}'),
  '{"status":"rejected","reason":"not_found"}'::jsonb, 'a missing row with a non-zero expected_version is rejected'
);
select is(
  (select body from public.recipe where id = 'f0000000-0000-0000-0000-000000000001'),
  '{"name":"Mine"}'::jsonb, 'rejected saves write nothing'
);
select is(
  (select public.save_document('batch', 'f0000000-0000-0000-0000-000000000001', 0, 1, '{}')),
  '{"status":"rejected","reason":"unknown_table"}'::jsonb, 'a table outside the allow-list is rejected'
);
select is(
  tests.save_as('00000000-0000-0000-0000-00000000000b', 'f0000000-0000-0000-0000-000000000001', 0, '{"name":"Taken"}'),
  '{"status":"rejected","reason":"id_taken"}'::jsonb, 'another user cannot claim an existing recipe id'
);
select is(
  tests.save_as('00000000-0000-0000-0000-00000000000b', 'f0000000-0000-0000-0000-000000000001', 4, '{"name":"Taken"}'),
  '{"status":"rejected","reason":"not_found"}'::jsonb, 'another user cannot update a recipe they cannot see'
);
select is(
  (select body from public.recipe where id = 'f0000000-0000-0000-0000-000000000001'),
  '{"name":"Mine"}'::jsonb, 'the other user changed nothing'
);

select is(
  tests.save_as('00000000-0000-0000-0000-00000000000a', 'f0000000-0000-0000-0000-000000000001', 4, '{"name":"Mine 2"}', 'conflict'),
  '{"status":"ok","version":5}'::jsonb,
  'overwrite_reason conflict at the current server version still keeps the overwritten body'
);
select is(
  (select count(*) from public.document_revision where subject_id = 'f0000000-0000-0000-0000-000000000001' and reason = 'conflict_overwritten'),
  2::bigint, 'two conflict_overwritten revisions exist'
);

insert into public.client_event (id, owner_id, kind, subject_table, subject_id, payload, occurred_at)
values
  ('c0000000-0000-0000-0000-000000000011', '00000000-0000-0000-0000-00000000000a', 'save_failed', 'recipe', 'f0000000-0000-0000-0000-000000000001', '{"failure_id":"one"}', now()),
  ('c0000000-0000-0000-0000-000000000012', '00000000-0000-0000-0000-00000000000a', 'save_recovered', 'recipe', 'f0000000-0000-0000-0000-000000000001', '{"failure_id":"one"}', now()),
  ('c0000000-0000-0000-0000-000000000013', '00000000-0000-0000-0000-00000000000a', 'save_failed', 'recipe', 'f0000000-0000-0000-0000-000000000001', '{"failure_id":"two"}', now()),
  ('c0000000-0000-0000-0000-000000000014', '00000000-0000-0000-0000-00000000000a', 'save_rejected', 'recipe', 'f0000000-0000-0000-0000-000000000001', '{"failure_id":"three"}', now()),
  ('c0000000-0000-0000-0000-000000000015', '00000000-0000-0000-0000-00000000000a', 'local_store_failed', null, null, '{}', now()),
  ('c0000000-0000-0000-0000-000000000016', '00000000-0000-0000-0000-00000000000a', 'save_conflict', 'recipe', 'f0000000-0000-0000-0000-000000000001', '{}', now());
select is(
  tests.count_as('00000000-0000-0000-0000-00000000000a', 'select * from public.pilot_s3'),
  3::bigint, 'pilot_s3 counts unrecovered failures, rejections and local store failures'
);
select is(
  tests.count_as('00000000-0000-0000-0000-00000000000a', $$select * from public.pilot_s3 where id in ('c0000000-0000-0000-0000-000000000011', 'c0000000-0000-0000-0000-000000000016')$$),
  0::bigint, 'pilot_s3 leaves out recovered failures and conflicts'
);
select is(tests.count_as('00000000-0000-0000-0000-00000000000b', 'select * from public.pilot_s3'), 0::bigint, 'pilot_s3 shows nothing for another user');
select ok(not has_table_privilege('anon', 'public.pilot_s3', 'select'), 'anon cannot select pilot_s3');

select * from finish();
rollback;
