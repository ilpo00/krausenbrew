begin;
select no_plan();

insert into auth.users (id, instance_id, aud, role, email)
values
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a@example.com'),
  ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b@example.com');

create function tests.sqlstate_as(p_user uuid, p_sql text) returns text language plpgsql as $$
declare v_state text := 'ok';
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin
    execute p_sql;
  exception when others then
    v_state := sqlstate;
  end;
  execute 'reset role';
  return v_state;
end;
$$;

create function tests.padded(p_body jsonb, p_size int) returns jsonb language sql as $$
  select p_body || jsonb_build_object('pad', repeat('x', p_size - octet_length((p_body || '{"pad":""}'::jsonb)::text)));
$$;

create function tests.insert_body(p_table text, p_extra_cols text, p_extra_vals text, p_body jsonb) returns text language sql as $$
  select format('insert into public.%I (id, name, %s body) values (gen_random_uuid(), ''n'', %s %L)',
    p_table, p_extra_cols, p_extra_vals, p_body);
$$;

create function tests.fill(p_table text, p_cols text, p_select text, p_n int) returns void language plpgsql as $$
begin
  set local session_replication_role = replica;
  execute format('insert into public.%I (owner_id, %s) select ''00000000-0000-0000-0000-00000000000a'', %s from generate_series(1, %s) n',
    p_table, p_cols, p_select, p_n);
  set local session_replication_role = origin;
end;
$$;

create function tests.at_cap(p_table text, p_cols text, p_select text, p_cap int, p_insert text) returns text[] language plpgsql as $$
declare
  v_a constant uuid := '00000000-0000-0000-0000-00000000000a';
  v_below text;
  v_at text;
begin
  perform tests.fill(p_table, p_cols, p_select, p_cap - 1);
  v_below := tests.sqlstate_as(v_a, p_insert);
  v_at := tests.sqlstate_as(v_a, p_insert);
  return array[v_below, v_at];
end;
$$;

select is(
  tests.sqlstate_as('00000000-0000-0000-0000-00000000000a', tests.insert_body('equipment_profile', '', '',
    tests.padded('{"batchSizeL":23,"lossesL":0.2,"boilOffLPerHour":3.6,"mashDeadSpaceL":7,"mashRatioLPerKg":2.7,"grainAbsorptionLPerKg":1.043,"efficiency":0.794}', 65536))),
  'ok', 'AC1: equipment_profile accepts a body of exactly 65536 bytes'
);
select is(
  tests.sqlstate_as('00000000-0000-0000-0000-00000000000a', tests.insert_body('equipment_profile', '', '',
    tests.padded('{"batchSizeL":23,"lossesL":0.2,"boilOffLPerHour":3.6,"mashDeadSpaceL":7,"mashRatioLPerKg":2.7,"grainAbsorptionLPerKg":1.043,"efficiency":0.794}', 65537))),
  '23514', 'AC1: equipment_profile rejects a body of 65537 bytes with 23514'
);

select is(
  tests.sqlstate_as('00000000-0000-0000-0000-00000000000a', tests.insert_body('custom_ingredient', 'kind,', '''hop'',',
    tests.padded('{"alphaAcidPercent":10}', 65536))),
  'ok', 'AC2: custom_ingredient accepts a body of exactly 65536 bytes'
);
select is(
  tests.sqlstate_as('00000000-0000-0000-0000-00000000000a', tests.insert_body('custom_ingredient', 'kind,', '''hop'',',
    tests.padded('{"alphaAcidPercent":10}', 65537))),
  '23514', 'AC2: custom_ingredient rejects a body of 65537 bytes with 23514'
);

select is(
  tests.sqlstate_as('00000000-0000-0000-0000-00000000000a', tests.insert_body('style', '', '',
    tests.padded('{"ogMin":1.044,"ogMax":1.056,"fgMin":1.008,"fgMax":1.014,"ibuMin":20,"ibuMax":40,"srmMin":3,"srmMax":7,"abvMin":4.5,"abvMax":5.5}', 65536))),
  'ok', 'AC3: style accepts a body of exactly 65536 bytes'
);
select is(
  tests.sqlstate_as('00000000-0000-0000-0000-00000000000a', tests.insert_body('style', '', '',
    tests.padded('{"ogMin":1.044,"ogMax":1.056,"fgMin":1.008,"fgMax":1.014,"ibuMin":20,"ibuMax":40,"srmMin":3,"srmMax":7,"abvMin":4.5,"abvMax":5.5}', 65537))),
  '23514', 'AC3: style rejects a body of 65537 bytes with 23514'
);

select is(
  tests.sqlstate_as('00000000-0000-0000-0000-00000000000a', tests.insert_body('water_profile', '', '',
    tests.padded('{"calciumPpm":50,"magnesiumPpm":10,"sodiumPpm":10,"chloridePpm":50,"sulfatePpm":50,"bicarbonatePpm":100}', 65536))),
  'ok', 'AC4: water_profile accepts a body of exactly 65536 bytes'
);
select is(
  tests.sqlstate_as('00000000-0000-0000-0000-00000000000a', tests.insert_body('water_profile', '', '',
    tests.padded('{"calciumPpm":50,"magnesiumPpm":10,"sodiumPpm":10,"chloridePpm":50,"sulfatePpm":50,"bicarbonatePpm":100}', 65537))),
  '23514', 'AC4: water_profile rejects a body of 65537 bytes with 23514'
);

create temp table cap_result on commit drop as
select 'client_event' as t, tests.at_cap('client_event', 'id, kind, occurred_at',
  'gen_random_uuid(), ''save_failed'', now()', 20000,
  'insert into public.client_event (id, kind, occurred_at) values (gen_random_uuid(), ''save_failed'', now())') as r;
select is((select r[1] from cap_result where t = 'client_event'), 'ok',
  'AC5: client_event insert succeeds for an owner with 19999 existing events');
select is((select r[2] from cap_result where t = 'client_event'), '23514',
  'AC5: client_event insert raises 23514 for an owner with 20000 existing events');
select is(
  tests.sqlstate_as('00000000-0000-0000-0000-00000000000b',
    'insert into public.client_event (id, kind, occurred_at) values (gen_random_uuid(), ''save_failed'', now())'),
  'ok', 'AC13: user B still inserts a client_event when user A is at the cap'
);

insert into cap_result
select 'document_revision', tests.at_cap('document_revision', 'subject_table, subject_id, version, body, reason',
  '''recipe'', gen_random_uuid(), n, ''{}''::jsonb, ''checkpoint''', 50000,
  'insert into public.document_revision (subject_table, subject_id, version, body, reason) values (''recipe'', gen_random_uuid(), 1, ''{}'', ''checkpoint'')');
select is((select r[1] from cap_result where t = 'document_revision'), 'ok',
  'AC6: document_revision insert succeeds for an owner with 49999 revisions');
select is((select r[2] from cap_result where t = 'document_revision'), '23514',
  'AC6: document_revision insert raises 23514 for an owner with 50000 revisions');

insert into cap_result
select 'recipe_generation', tests.at_cap('recipe_generation', 'prompt', '''p'' || n', 1000,
  'insert into public.recipe_generation (prompt) values (''p'')');
select is((select r[1] from cap_result where t = 'recipe_generation'), 'ok',
  'AC7: recipe_generation insert succeeds for an owner with 999 rows');
select is((select r[2] from cap_result where t = 'recipe_generation'), '23514',
  'AC7: recipe_generation insert raises 23514 for an owner with 1000 rows');

insert into cap_result
select 'recipe', tests.at_cap('recipe', 'id, name, body', 'gen_random_uuid(), ''r'', ''{"name":"r"}''::jsonb', 5000,
  'insert into public.recipe (id, name, body) values (gen_random_uuid(), ''r'', ''{"name":"r"}'')');
select is((select r[1] from cap_result where t = 'recipe'), 'ok',
  'AC8: recipe insert succeeds for an owner with 4999 recipes');
select is((select r[2] from cap_result where t = 'recipe'), '23514',
  'AC8: recipe insert raises 23514 for an owner with 5000 recipes');
select is(
  tests.sqlstate_as('00000000-0000-0000-0000-00000000000b',
    'insert into public.recipe (id, name, body) values (gen_random_uuid(), ''r'', ''{"name":"r"}'')'),
  'ok', 'AC13: user B still inserts a recipe when user A is at the cap'
);
create function tests.save_as(p_user uuid, p_id uuid, p_body jsonb) returns jsonb language plpgsql as $$
declare v_result jsonb;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin
    select public.save_document('recipe', p_id, 0, 1, p_body) into v_result;
  exception when others then
    execute 'reset role';
    raise;
  end;
  execute 'reset role';
  return v_result;
end;
$$;

select is(
  tests.save_as('00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000c', '{"name":"over"}')::text,
  '{"reason": "invalid_body", "status": "rejected"}',
  'AC15: save_document at the recipe cap returns the check_violation rejection');
select is(
  (select count(*) from public.recipe where id = 'c0000000-0000-0000-0000-00000000000c'),
  0::bigint, 'AC15: save_document at the recipe cap inserts no recipe');

insert into cap_result
select 'batch', tests.at_cap('batch', 'id, engine_version, body',
  'gen_random_uuid(), ''1'', ''{"recipe_snapshot":{},"calc_snapshot":{}}''::jsonb', 1000,
  'insert into public.batch (id, engine_version, body) values (gen_random_uuid(), ''1'', ''{"recipe_snapshot":{},"calc_snapshot":{}}'')');
select is((select r[1] from cap_result where t = 'batch'), 'ok',
  'AC9: batch insert succeeds for an owner with 999 batches');
select is((select r[2] from cap_result where t = 'batch'), '23514',
  'AC9: batch insert raises 23514 for an owner with 1000 batches');

create function tests.a_batch() returns uuid language sql stable as $$
  select id from public.batch where owner_id = '00000000-0000-0000-0000-00000000000a' limit 1
$$;

insert into cap_result
select 'reading', tests.at_cap('reading', 'id, batch_id, measured_at, gravity_sg',
  'gen_random_uuid(), (select tests.a_batch()), now(), 1.05', 50000,
  format('insert into public.reading (id, batch_id, measured_at, gravity_sg) values (gen_random_uuid(), %L, now(), 1.05)', tests.a_batch()));
select is((select r[1] from cap_result where t = 'reading'), 'ok',
  'AC10: reading insert succeeds for an owner with 49999 readings');
select is((select r[2] from cap_result where t = 'reading'), '23514',
  'AC10: reading insert raises 23514 for an owner with 50000 readings');

delete from public.custom_ingredient where owner_id = '00000000-0000-0000-0000-00000000000a';
delete from public.style where owner_id = '00000000-0000-0000-0000-00000000000a';
delete from public.water_profile where owner_id = '00000000-0000-0000-0000-00000000000a';

insert into cap_result
select 'custom_ingredient', tests.at_cap('custom_ingredient', 'id, name, kind, body',
  'gen_random_uuid(), ''n'', ''hop'', ''{"alphaAcidPercent":10}''::jsonb', 2000,
  'insert into public.custom_ingredient (id, name, kind, body) values (gen_random_uuid(), ''n'', ''hop'', ''{"alphaAcidPercent":10}'')');
select is((select r[1] from cap_result where t = 'custom_ingredient'), 'ok',
  'AC11: custom_ingredient insert succeeds for an owner with 1999 ingredients');
select is((select r[2] from cap_result where t = 'custom_ingredient'), '23514',
  'AC11: custom_ingredient insert raises 23514 for an owner with 2000 ingredients');

insert into cap_result
select 'style', tests.at_cap('style', 'id, name, body',
  'gen_random_uuid(), ''n'', ''{"ogMin":1.044,"ogMax":1.056,"fgMin":1.008,"fgMax":1.014,"ibuMin":20,"ibuMax":40,"srmMin":3,"srmMax":7,"abvMin":4.5,"abvMax":5.5}''::jsonb', 2000,
  'insert into public.style (id, name, body) values (gen_random_uuid(), ''n'', ''{"ogMin":1.044,"ogMax":1.056,"fgMin":1.008,"fgMax":1.014,"ibuMin":20,"ibuMax":40,"srmMin":3,"srmMax":7,"abvMin":4.5,"abvMax":5.5}'')');
select is((select r[1] from cap_result where t = 'style'), 'ok',
  'AC11: style insert succeeds for an owner with 1999 styles');
select is((select r[2] from cap_result where t = 'style'), '23514',
  'AC11: style insert raises 23514 for an owner with 2000 styles');

insert into cap_result
select 'water_profile', tests.at_cap('water_profile', 'id, name, body',
  'gen_random_uuid(), ''n'', ''{"calciumPpm":50,"magnesiumPpm":10,"sodiumPpm":10,"chloridePpm":50,"sulfatePpm":50,"bicarbonatePpm":100}''::jsonb', 500,
  'insert into public.water_profile (id, name, body) values (gen_random_uuid(), ''n'', ''{"calciumPpm":50,"magnesiumPpm":10,"sodiumPpm":10,"chloridePpm":50,"sulfatePpm":50,"bicarbonatePpm":100}'')');
select is((select r[1] from cap_result where t = 'water_profile'), 'ok',
  'AC12: water_profile insert succeeds for an owner with 499 profiles');
select is((select r[2] from cap_result where t = 'water_profile'), '23514',
  'AC12: water_profile insert raises 23514 for an owner with 500 profiles');
select is(
  tests.sqlstate_as('00000000-0000-0000-0000-00000000000b',
    'insert into public.water_profile (id, name, body) values (gen_random_uuid(), ''n'', ''{"calciumPpm":50,"magnesiumPpm":10,"sodiumPpm":10,"chloridePpm":50,"sulfatePpm":50,"bicarbonatePpm":100}'')'),
  'ok', 'AC13: user B still inserts a water_profile when user A is at the cap');

select * from finish();
rollback;
