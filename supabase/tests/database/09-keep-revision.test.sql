begin;
select no_plan();

insert into auth.users (id, instance_id, aud, role, email)
values
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a@example.com'),
  ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b@example.com');

create function tests.save_as(p_user uuid, p_id uuid, p_expected bigint, p_body jsonb)
returns jsonb language plpgsql as $$
declare v_result jsonb;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select public.save_document('recipe', p_id, p_expected, 1, p_body, null) into v_result;
  execute 'reset role';
  return v_result;
end;
$$;

create function tests.keep_as(p_user uuid, p_id uuid, p_version bigint, p_table text default 'recipe')
returns jsonb language plpgsql as $$
declare v_result jsonb;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select public.keep_revision(p_table, p_id, p_version) into v_result;
  execute 'reset role';
  return v_result;
end;
$$;

select ok(
  not has_function_privilege('anon', 'public.keep_revision(text, uuid, bigint)', 'execute'),
  'anon cannot execute keep_revision'
);
select ok(
  has_function_privilege('authenticated', 'public.keep_revision(text, uuid, bigint)', 'execute'),
  'authenticated can execute keep_revision'
);

select tests.save_as('00000000-0000-0000-0000-00000000000a', 'f0000000-0000-0000-0000-000000000009', 0, '{"name":"Pale"}');
select tests.save_as('00000000-0000-0000-0000-00000000000a', 'f0000000-0000-0000-0000-000000000009', 1, '{"name":"Pale 2"}');
select is(
  (select count(*) from public.document_revision where subject_id = 'f0000000-0000-0000-0000-000000000009' and reason = 'checkpoint'),
  1::bigint, 'the second save is inside the checkpoint window and wrote no checkpoint'
);

select is(
  tests.keep_as('00000000-0000-0000-0000-00000000000a', 'f0000000-0000-0000-0000-000000000009', 2),
  '{"status":"ok","version":2}'::jsonb,
  'keep_revision accepts the current version'
);
select results_eq(
  $$select version, body, reason from public.document_revision where subject_id = 'f0000000-0000-0000-0000-000000000009' and reason = 'restore_replaced'$$,
  $$values (2::bigint, '{"name":"Pale 2"}'::jsonb, 'restore_replaced'::text)$$,
  'the current body is kept as one restore_replaced revision even inside the checkpoint window'
);
select is(
  tests.keep_as('00000000-0000-0000-0000-00000000000a', 'f0000000-0000-0000-0000-000000000009', 2),
  '{"status":"ok","version":2}'::jsonb,
  'keep_revision is idempotent'
);
select is(
  (select count(*) from public.document_revision where subject_id = 'f0000000-0000-0000-0000-000000000009' and reason = 'restore_replaced'),
  1::bigint, 'calling it twice still leaves one revision'
);

select tests.save_as('00000000-0000-0000-0000-00000000000a', 'f0000000-0000-0000-0000-000000000009', 2, '{"name":"Pale 3"}');
select is(
  tests.keep_as('00000000-0000-0000-0000-00000000000a', 'f0000000-0000-0000-0000-000000000009', 2),
  '{"status":"rejected","reason":"stale"}'::jsonb,
  'a version that has moved on is rejected'
);
select is(
  (select count(*) from public.document_revision where subject_id = 'f0000000-0000-0000-0000-000000000009' and reason = 'restore_replaced'),
  1::bigint, 'a stale keep writes nothing'
);

select is(
  tests.keep_as('00000000-0000-0000-0000-00000000000b', 'f0000000-0000-0000-0000-000000000009', 3),
  '{"status":"rejected","reason":"not_found"}'::jsonb,
  'another owner cannot keep it (row level security hides the recipe)'
);
select is(
  tests.keep_as('00000000-0000-0000-0000-00000000000a', 'f0000000-0000-0000-0000-00000000ffff', 1),
  '{"status":"rejected","reason":"not_found"}'::jsonb,
  'an unknown recipe is not found'
);
select is(
  tests.keep_as('00000000-0000-0000-0000-00000000000a', 'f0000000-0000-0000-0000-000000000009', 3, 'batch'),
  '{"status":"rejected","reason":"unknown_table"}'::jsonb,
  'only recipes can be kept'
);

select throws_ok(
  $$insert into public.document_revision (owner_id, subject_table, subject_id, version, body, reason)
    values ('00000000-0000-0000-0000-00000000000a', 'recipe', gen_random_uuid(), 1, '{}', 'made_up')$$,
  '23514', null, 'an unknown revision reason is still rejected'
);

select * from finish();
rollback;
