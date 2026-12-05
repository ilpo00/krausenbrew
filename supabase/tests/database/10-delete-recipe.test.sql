begin;
select no_plan();

insert into auth.users (id, instance_id, aud, role, email)
values
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a@example.com'),
  ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b@example.com');

create function tests.delete_as(p_user uuid, p_id uuid)
returns jsonb language plpgsql as $$
declare v_result jsonb;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select public.delete_recipe(p_id) into v_result;
  execute 'reset role';
  return v_result;
end;
$$;

create function tests.save_as(p_user uuid, p_table text, p_id uuid, p_expected bigint, p_body jsonb, p_reason text default null)
returns jsonb language plpgsql as $$
declare v_result jsonb;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select public.save_document(p_table, p_id, p_expected, 1, p_body, p_reason) into v_result;
  execute 'reset role';
  return v_result;
end;
$$;

create function tests.batch_body(p_recipe uuid, p_notes text default '')
returns jsonb language sql as $$
  select '{"status":"planned","brewDate":null,"engineVersion":"0.0.0"}'::jsonb
    || jsonb_build_object(
      'recipeId', p_recipe,
      'notes', p_notes,
      'recipe_snapshot', jsonb_build_object('name', 'a'),
      'calc_snapshot', jsonb_build_object('og', 1.05)
    )
$$;

create function tests.state()
returns jsonb language sql as $$
  select jsonb_build_object(
    'recipe', (select jsonb_agg(to_jsonb(r) order by r.id) from public.recipe r),
    'batch', (select jsonb_agg(to_jsonb(b) order by b.id) from public.batch b),
    'reading', (select jsonb_agg(to_jsonb(g) order by g.id) from public.reading g),
    'revision', (select jsonb_agg(to_jsonb(d) order by d.id) from public.document_revision d)
  )
$$;

-- r1: user A, to delete; r2: user A, kept; r3: user B
-- b1, b2: batches of r1; b3: batch of r1 deleted earlier; b4: batch of r2; b5: batch of r3
insert into public.recipe (id, owner_id, version, name, body)
values
  ('d1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 3, 'Doomed', '{"name":"Doomed"}'),
  ('d1000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a', 1, 'Kept', '{"name":"Kept"}'),
  ('d1000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-00000000000b', 1, 'Theirs', '{"name":"Theirs"}');

insert into public.batch (id, owner_id, version, recipe_id, engine_version, body, deleted_at)
values
  ('d2000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 2, 'd1000000-0000-0000-0000-000000000001', '0.0.0', tests.batch_body('d1000000-0000-0000-0000-000000000001', 'one'), null),
  ('d2000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a', 5, 'd1000000-0000-0000-0000-000000000001', '0.0.0', tests.batch_body('d1000000-0000-0000-0000-000000000001', 'two'), null),
  ('d2000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-00000000000a', 7, 'd1000000-0000-0000-0000-000000000001', '0.0.0', tests.batch_body('d1000000-0000-0000-0000-000000000001', 'gone'), '2026-01-01T00:00:00Z'),
  ('d2000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-00000000000a', 1, 'd1000000-0000-0000-0000-000000000002', '0.0.0', tests.batch_body('d1000000-0000-0000-0000-000000000002'), null),
  ('d2000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-00000000000b', 1, 'd1000000-0000-0000-0000-000000000003', '0.0.0', tests.batch_body('d1000000-0000-0000-0000-000000000003'), null);

insert into public.reading (id, owner_id, batch_id, measured_at, gravity_sg, role)
values
  ('d3000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'd2000000-0000-0000-0000-000000000001', now(), 1.050, 'og'),
  ('d3000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a', 'd2000000-0000-0000-0000-000000000002', now(), 1.010, 'fg');

select ok(
  not has_function_privilege('anon', 'public.delete_recipe(uuid)', 'execute'),
  'anon cannot execute delete_recipe'
);
select ok(
  has_function_privilege('authenticated', 'public.delete_recipe(uuid)', 'execute'),
  'authenticated can execute delete_recipe'
);
select is(
  (select prosecdef from pg_proc where oid = 'public.delete_recipe(uuid)'::regprocedure),
  false, 'delete_recipe runs with the caller''s rights'
);
select ok(
  (select proconfig @> array['search_path=public'] from pg_proc where oid = 'public.delete_recipe(uuid)'::regprocedure),
  'delete_recipe pins its search_path'
);
select ok(
  not has_function_privilege('anon', 'public.save_document(text, uuid, bigint, int, jsonb, text)', 'execute')
    and has_function_privilege('authenticated', 'public.save_document(text, uuid, bigint, int, jsonb, text)', 'execute'),
  'save_document keeps its grants'
);

create temporary table before as select tests.state() as state;

set local role anon;
select throws_ok(
  $$select public.delete_recipe('d1000000-0000-0000-0000-000000000001')$$,
  '42501', null, 'an anonymous call is refused'
);
reset role;

select is(
  tests.delete_as('00000000-0000-0000-0000-00000000000b', 'd1000000-0000-0000-0000-000000000001'),
  '{"status":"rejected","reason":"not_found"}'::jsonb,
  'another user cannot delete it'
);
select is(
  tests.delete_as(null, 'd1000000-0000-0000-0000-000000000001'),
  '{"status":"rejected","reason":"not_found"}'::jsonb,
  'a session with no user cannot delete it'
);
select is(
  tests.delete_as('00000000-0000-0000-0000-00000000000a', 'd1000000-0000-0000-0000-00000000ffff'),
  '{"status":"rejected","reason":"not_found"}'::jsonb,
  'an unknown recipe is not found'
);
select is(
  tests.delete_as('00000000-0000-0000-0000-00000000000a', 'd1000000-0000-0000-0000-000000000003'),
  '{"status":"rejected","reason":"not_found"}'::jsonb,
  'the owner of one recipe cannot delete someone else''s'
);
select ok(
  (select deleted_at is null from public.recipe where id = 'd1000000-0000-0000-0000-000000000001')
    and (select count(*) = 2 from public.batch where recipe_id = 'd1000000-0000-0000-0000-000000000001' and deleted_at is null),
  'refused calls leave deleted_at null on the recipe and its batches'
);
select is(tests.state(), (select state from before), 'refused calls change nothing at all');

select is(
  tests.delete_as('00000000-0000-0000-0000-00000000000a', 'd1000000-0000-0000-0000-000000000001'),
  '{"status":"ok","batches":2}'::jsonb,
  'the owner deletes the recipe and its two live batches'
);
select results_eq(
  $$select id, version, deleted_at is not null, updated_at = now() from public.recipe where id = 'd1000000-0000-0000-0000-000000000001'$$,
  $$values ('d1000000-0000-0000-0000-000000000001'::uuid, 4::bigint, true, true)$$,
  'the recipe is soft-deleted and its version bumped'
);
select results_eq(
  $$select version, deleted_at is not null from public.batch
    where recipe_id = 'd1000000-0000-0000-0000-000000000001' order by id$$,
  $$values (3::bigint, true), (6::bigint, true), (7::bigint, true)$$,
  'every live batch is soft-deleted and bumped; the one deleted earlier is not touched'
);
select is(
  (select deleted_at from public.batch where id = 'd2000000-0000-0000-0000-000000000003'),
  '2026-01-01T00:00:00Z'::timestamptz,
  'an earlier deletion keeps its time'
);
select results_eq(
  $$select subject_table, subject_id, version, body, owner_id from public.document_revision
    where reason = 'pre_delete' order by subject_table desc, subject_id$$,
  $$values
    ('recipe'::text, 'd1000000-0000-0000-0000-000000000001'::uuid, 3::bigint, '{"name":"Doomed"}'::jsonb, '00000000-0000-0000-0000-00000000000a'::uuid),
    ('batch', 'd2000000-0000-0000-0000-000000000001', 2, tests.batch_body('d1000000-0000-0000-0000-000000000001', 'one'), '00000000-0000-0000-0000-00000000000a'),
    ('batch', 'd2000000-0000-0000-0000-000000000002', 5, tests.batch_body('d1000000-0000-0000-0000-000000000001', 'two'), '00000000-0000-0000-0000-00000000000a')$$,
  'one pre_delete revision per deleted document, with the body and version before the delete'
);
select is(
  (select jsonb_agg(to_jsonb(g) order by g.id) from public.reading g),
  (select state -> 'reading' from before),
  'readings are kept unchanged'
);
select is(
  (select jsonb_agg(to_jsonb(r) order by r.id) from public.recipe r where r.id <> 'd1000000-0000-0000-0000-000000000001'),
  (select jsonb_agg(e order by e ->> 'id') from before, jsonb_array_elements(state -> 'recipe') e
    where e ->> 'id' <> 'd1000000-0000-0000-0000-000000000001'),
  'other recipes are untouched'
);
select is(
  (select jsonb_agg(to_jsonb(b) order by b.id) from public.batch b where b.recipe_id <> 'd1000000-0000-0000-0000-000000000001'),
  (select jsonb_agg(e order by e ->> 'id') from before, jsonb_array_elements(state -> 'batch') e
    where e ->> 'recipe_id' <> 'd1000000-0000-0000-0000-000000000001'),
  'other recipes'' batches are untouched'
);

create temporary table deleted as select tests.state() as state;

select is(
  tests.delete_as('00000000-0000-0000-0000-00000000000a', 'd1000000-0000-0000-0000-000000000001'),
  '{"status":"ok","batches":0}'::jsonb,
  'a second call succeeds with no batches'
);
select is(tests.state(), (select state from deleted), 'the second call writes nothing');
select is(
  tests.delete_as('00000000-0000-0000-0000-00000000000b', 'd1000000-0000-0000-0000-000000000001'),
  '{"status":"rejected","reason":"not_found"}'::jsonb,
  'another user cannot tell that it was deleted'
);

select is(
  tests.save_as('00000000-0000-0000-0000-00000000000a', 'recipe', 'd1000000-0000-0000-0000-000000000001', 4, '{"name":"Changed"}'),
  '{"status":"rejected","reason":"deleted"}'::jsonb,
  'a changed body is refused for a deleted recipe'
);
select is(
  tests.save_as('00000000-0000-0000-0000-00000000000a', 'recipe', 'd1000000-0000-0000-0000-000000000001', 4, '{"name":"Doomed"}'),
  '{"status":"rejected","reason":"deleted"}'::jsonb,
  'an identical body is refused for a deleted recipe'
);
select is(
  tests.save_as('00000000-0000-0000-0000-00000000000a', 'recipe', 'd1000000-0000-0000-0000-000000000001', 3, '{"name":"Changed"}'),
  '{"status":"rejected","reason":"deleted"}'::jsonb,
  'a stale version gets deleted, not a conflict'
);
select is(
  tests.save_as('00000000-0000-0000-0000-00000000000a', 'recipe', 'd1000000-0000-0000-0000-000000000001', 3, '{"name":"Changed"}', 'conflict'),
  '{"status":"rejected","reason":"deleted"}'::jsonb,
  'a conflict overwrite is refused for a deleted recipe'
);
select is(
  tests.save_as('00000000-0000-0000-0000-00000000000a', 'recipe', 'd1000000-0000-0000-0000-000000000001', 0, '{"name":"Doomed"}'),
  '{"status":"rejected","reason":"deleted"}'::jsonb,
  'a first-save retry cannot bring the recipe back'
);
select is(
  tests.save_as('00000000-0000-0000-0000-00000000000a', 'batch', 'd2000000-0000-0000-0000-000000000001', 3, tests.batch_body('d1000000-0000-0000-0000-000000000001', 'edited')),
  '{"status":"rejected","reason":"deleted"}'::jsonb,
  'a changed body is refused for a deleted batch'
);
select is(
  tests.save_as('00000000-0000-0000-0000-00000000000a', 'batch', 'd2000000-0000-0000-0000-000000000001', 3, tests.batch_body('d1000000-0000-0000-0000-000000000001', 'one')),
  '{"status":"rejected","reason":"deleted"}'::jsonb,
  'an identical body is refused for a deleted batch'
);
select is(
  tests.save_as('00000000-0000-0000-0000-00000000000a', 'batch', 'd2000000-0000-0000-0000-000000000001', 2, tests.batch_body('d1000000-0000-0000-0000-000000000001', 'edited'), 'conflict'),
  '{"status":"rejected","reason":"deleted"}'::jsonb,
  'a conflict overwrite is refused for a deleted batch'
);
select is(
  tests.save_as('00000000-0000-0000-0000-00000000000a', 'batch', 'd2000000-0000-0000-0000-00000000000f', 0, tests.batch_body('d1000000-0000-0000-0000-000000000001')),
  '{"status":"rejected","reason":"deleted"}'::jsonb,
  'a new batch of a deleted recipe is refused'
);
select is(tests.state(), (select state from deleted), 'none of the refused saves wrote anything');

select is(
  tests.save_as('00000000-0000-0000-0000-00000000000b', 'batch', 'd2000000-0000-0000-0000-00000000000f', 0, tests.batch_body('d1000000-0000-0000-0000-000000000001')),
  '{"status":"rejected","reason":"unknown_reference"}'::jsonb,
  'another user naming that recipe still only learns it is not theirs'
);
select is(
  tests.save_as('00000000-0000-0000-0000-00000000000a', 'batch', 'd2000000-0000-0000-0000-00000000000e', 0,
    tests.batch_body('d1000000-0000-0000-0000-000000000002') || '{"recipeId":"nonsense"}'::jsonb),
  '{"status":"rejected","reason":"invalid_body"}'::jsonb,
  'a recipe id that is not a uuid is still an invalid body'
);
select is(
  tests.save_as('00000000-0000-0000-0000-00000000000a', 'batch', 'd2000000-0000-0000-0000-000000000006', 0, tests.batch_body('d1000000-0000-0000-0000-000000000002')),
  '{"status":"ok","version":1}'::jsonb,
  'a new batch of a live recipe still saves'
);
select is(
  tests.save_as('00000000-0000-0000-0000-00000000000a', 'recipe', 'd1000000-0000-0000-0000-000000000002', 1, '{"name":"Kept 2"}'),
  '{"status":"ok","version":2}'::jsonb,
  'a live recipe still saves'
);

select * from finish();
rollback;
