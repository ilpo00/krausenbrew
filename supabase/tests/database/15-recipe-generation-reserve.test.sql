begin;
select no_plan();

insert into auth.users (id, instance_id, aud, role, email)
values
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a@example.com'),
  ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b@example.com');

create function tests.as_user(p_user uuid, p_sql text) returns text language plpgsql as $$
declare v_result text;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin
    execute p_sql into v_result;
  exception when others then
    execute 'reset role';
    raise;
  end;
  execute 'reset role';
  return v_result;
end;
$$;

create function tests.reserve_as(p_user uuid, p_prompt text) returns text language sql as $$
  select tests.as_user(p_user, format('select public.reserve_generation(%L, ''{}''::jsonb)::text', p_prompt));
$$;

create function tests.complete_as(p_user uuid, p_id uuid, p_intent text default '{"style":"stout"}') returns text language sql as $$
  select tests.as_user(p_user, format(
    $f$select public.complete_generation(%L, 'deepseek', 'deepseek', 900, 400, 0.006, %L::jsonb, '[{"findings":[]}]'::jsonb, 0)::text$f$,
    p_id, p_intent));
$$;

create function tests.release_as(p_user uuid, p_id uuid) returns text language sql as $$
  select tests.as_user(p_user, format('select public.release_generation(%L)::text', p_id));
$$;

select is(
  (select count(*) from (
    select tests.reserve_as('00000000-0000-0000-0000-00000000000a', 'Reserved ' || n) as id from generate_series(1, 20) n
  ) q where q.id is not null),
  20::bigint, 'the first 20 reserve_generation calls within 24 hours return ids'
);
select is(
  tests.reserve_as('00000000-0000-0000-0000-00000000000a', 'One too many'),
  null::text, 'the 21st reserve_generation call within 24 hours returns null'
);
select is(
  (select count(*) from public.recipe_generation
    where owner_id = '00000000-0000-0000-0000-00000000000a' and status = 'pending' and prompt like 'Reserved %'),
  20::bigint, 'the 20 reservations are pending rows owned by the caller and the refused one left no row'
);
select isnt(
  tests.reserve_as('00000000-0000-0000-0000-00000000000b', 'B first'),
  null::text, 'another user still reserves when user A is at the limit'
);

select is(
  tests.release_as('00000000-0000-0000-0000-00000000000a',
    (select id from public.recipe_generation where prompt = 'Reserved 1')),
  'true', 'release_generation deletes the caller own pending row'
);
select isnt(
  tests.reserve_as('00000000-0000-0000-0000-00000000000a', 'After release'),
  null::text, 'a reservation succeeds again at the limit after release_generation of a pending row'
);
select is(
  tests.reserve_as('00000000-0000-0000-0000-00000000000a', 'Over again'),
  null::text, 'the limit holds again once the released slot is taken'
);

update public.recipe_generation set created_at = now() - interval '25 hours'
where owner_id = '00000000-0000-0000-0000-00000000000a' and prompt in ('Reserved 2', 'Reserved 3', 'Reserved 4');
update public.recipe_generation set created_at = now() - interval '23 hours 59 minutes'
where owner_id = '00000000-0000-0000-0000-00000000000a' and prompt = 'Reserved 5';
select is(
  (select count(*) from (
    select tests.reserve_as('00000000-0000-0000-0000-00000000000a', 'Fresh ' || n) as id from generate_series(1, 4) n
  ) q where q.id is not null),
  3::bigint, 'rows older than 24 hours do not count toward the limit and a row of 23 hours 59 minutes does'
);

select throws_ok(
  $$select tests.as_user('00000000-0000-0000-0000-00000000000a',
    $q$with i as (insert into public.recipe_generation (prompt, status) values ('Direct pending', 'pending') returning 1) select count(*)::text from i$q$)$$,
  '42501', null, 'a user cannot insert a pending row directly'
);
select throws_ok(
  $$select tests.as_user('00000000-0000-0000-0000-00000000000a',
    $q$with i as (insert into public.recipe_generation (prompt, status) values ('Direct unknown', 'bogus') returning 1) select count(*)::text from i$q$)$$,
  '42501', null, 'a user cannot insert a row with an unknown status directly'
);
select lives_ok(
  $$select tests.as_user('00000000-0000-0000-0000-00000000000b',
    $q$with i as (insert into public.recipe_generation (prompt, status) values ('Direct done', 'done') returning 1) select count(*)::text from i$q$)$$,
  'a user can still insert a done row directly'
);
select throws_ok(
  $$select tests.as_user('00000000-0000-0000-0000-00000000000b',
    $q$with u as (update public.recipe_generation set created_at = now() + interval '1 day' returning 1) select count(*)::text from u$q$)$$,
  '42501', null, 'a user cannot update a generation row, so created_at cannot be rewritten'
);
select throws_ok(
  $$select tests.as_user('00000000-0000-0000-0000-00000000000b', $q$with d as (delete from public.recipe_generation returning 1) select count(*)::text from d$q$)$$,
  '42501', null, 'a user cannot delete a generation row, pending or done'
);
select ok(
  not has_table_privilege('authenticated', 'public.recipe_generation', 'update')
    and not has_table_privilege('authenticated', 'public.recipe_generation', 'delete'),
  'authenticated still has no update or delete table privilege after the reserve migration'
);

insert into public.recipe_generation (id, owner_id, prompt, status)
values
  ('d0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'A done row', 'done'),
  ('d0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a', 'A pending row', 'pending');

select is(
  tests.complete_as('00000000-0000-0000-0000-00000000000b', 'd0000000-0000-0000-0000-000000000002'),
  'false', 'complete_generation does nothing to another user pending row'
);
select is(
  tests.release_as('00000000-0000-0000-0000-00000000000b', 'd0000000-0000-0000-0000-000000000002'),
  'false', 'release_generation does nothing to another user pending row'
);
select is(
  tests.complete_as('00000000-0000-0000-0000-00000000000a', 'd0000000-0000-0000-0000-000000000001'),
  'false', 'complete_generation does nothing to a done row'
);
select is(
  tests.release_as('00000000-0000-0000-0000-00000000000a', 'd0000000-0000-0000-0000-000000000001'),
  'false', 'release_generation does nothing to a done row'
);
select is(
  tests.complete_as('00000000-0000-0000-0000-00000000000a', 'd0000000-0000-0000-0000-0000000000ff'),
  'false', 'complete_generation does nothing to an unknown id'
);
select is(
  tests.release_as('00000000-0000-0000-0000-00000000000a', 'd0000000-0000-0000-0000-0000000000ff'),
  'false', 'release_generation does nothing to an unknown id'
);
select results_eq(
  $$select id::text, status, model, input_tokens, intent::text from public.recipe_generation
    where id in ('d0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000002') order by id$$,
  $$values ('d0000000-0000-0000-0000-000000000001'::text, 'done'::text, null::text, 0, null::text),
           ('d0000000-0000-0000-0000-000000000002'::text, 'pending'::text, null::text, 0, null::text)$$,
  'the refused completions and releases left both rows as they were'
);

create temp table before_complete as
  select owner_id, created_at, prompt, reference_inputs, recipe_id
  from public.recipe_generation where id = 'd0000000-0000-0000-0000-000000000002';
grant select on before_complete to authenticated;

select is(
  tests.complete_as('00000000-0000-0000-0000-00000000000a', 'd0000000-0000-0000-0000-000000000002'),
  'true', 'complete_generation completes the caller own pending row'
);
select results_eq(
  $$select status, model, provider, input_tokens, output_tokens, cost_usd, intent::text, validation::text, retry_count
    from public.recipe_generation where id = 'd0000000-0000-0000-0000-000000000002'$$,
  $$values ('done'::text, 'deepseek'::text, 'deepseek'::text, 900, 400, 0.006::numeric, '{"style": "stout"}'::text, '[{"findings": []}]'::text, 0)$$,
  'complete_generation sets the result fields and the done status'
);
select results_eq(
  $$select r.owner_id, r.created_at, r.prompt, r.reference_inputs, r.recipe_id
    from public.recipe_generation r where r.id = 'd0000000-0000-0000-0000-000000000002'$$,
  $$select owner_id, created_at, prompt, reference_inputs, recipe_id from before_complete$$,
  'complete_generation leaves owner_id, created_at, prompt, reference_inputs and recipe_id unchanged'
);
select is(
  tests.complete_as('00000000-0000-0000-0000-00000000000a', 'd0000000-0000-0000-0000-000000000002'),
  'false', 'complete_generation cannot run twice on the same row'
);
select is(
  tests.release_as('00000000-0000-0000-0000-00000000000a', 'd0000000-0000-0000-0000-000000000002'),
  'false', 'release_generation cannot delete a row once it is done'
);

select isnt(
  tests.reserve_as('00000000-0000-0000-0000-00000000000b', 'B second'),
  null::text, 'a reservation by user B returns an id'
);
select throws_ok(
  format($$select tests.complete_as('00000000-0000-0000-0000-00000000000b', %L, %L)$$,
    (select id from public.recipe_generation where prompt = 'B second'),
    json_build_object('pad', repeat('x', 65536))::text),
  '23514', null, 'complete_generation still enforces the intent size check'
);

select is(
  (select count(*) from pg_proc where pronamespace = 'public'::regnamespace
     and proname in ('reserve_generation', 'complete_generation', 'release_generation') and prosecdef),
  3::bigint, 'reserve_generation, complete_generation and release_generation are security definer'
);
select is(
  (select count(*) from pg_proc where pronamespace = 'public'::regnamespace
     and proname in ('reserve_generation', 'complete_generation', 'release_generation')
     and exists (select 1 from unnest(proconfig) c where c like 'search_path=%')),
  3::bigint, 'reserve_generation, complete_generation and release_generation have a fixed search_path'
);
select is(
  (select count(*) from pg_proc where pronamespace = 'public'::regnamespace
     and proname in ('reserve_generation', 'complete_generation', 'release_generation')
     and has_function_privilege('anon', oid, 'execute')),
  0::bigint, 'anon cannot execute reserve_generation, complete_generation or release_generation'
);
select is(
  (select count(*) from pg_proc where pronamespace = 'public'::regnamespace
     and proname in ('reserve_generation', 'complete_generation', 'release_generation')
     and has_function_privilege('authenticated', oid, 'execute')),
  3::bigint, 'authenticated can execute reserve_generation, complete_generation and release_generation'
);
select is(
  (select count(*) from pg_proc p where pronamespace = 'public'::regnamespace
     and proname in ('reserve_generation', 'complete_generation', 'release_generation')
     and exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where a.grantee = 0)),
  0::bigint, 'public has no execute grant on reserve_generation, complete_generation or release_generation'
);

set local role anon;
select throws_ok(
  $$select public.reserve_generation('Anonymous', '{}'::jsonb)$$,
  '42501', null, 'the anon role is refused reserve_generation with permission denied'
);
reset role;

select set_config('request.jwt.claims', '{}', true);
select is(
  public.reserve_generation('No user', '{}'::jsonb)::text,
  null::text, 'reserve_generation without auth.uid() returns null and inserts no row'
);
select is(
  (select count(*) from public.recipe_generation where prompt = 'No user'),
  0::bigint, 'no row exists for a reservation made without auth.uid()'
);

select * from finish();
rollback;
