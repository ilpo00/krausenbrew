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

create function tests.release_as(p_user uuid, p_id uuid) returns text language sql as $$
  select tests.as_user(p_user, format('select public.release_generation(%L)::text', p_id));
$$;

create function tests.month() returns date language sql as $$
  select date_trunc('month', now() at time zone 'utc')::date;
$$;

create function tests.count() returns int language sql as $$
  select request_count from public.recipe_generation_counter where month = tests.month();
$$;

select is((select count(*) from public.recipe_generation_counter), 0::bigint, 'the counter table starts with no rows');

select ok(
  not has_table_privilege('anon', 'public.recipe_generation_counter', 'select')
    and not has_table_privilege('anon', 'public.recipe_generation_counter', 'insert')
    and not has_table_privilege('anon', 'public.recipe_generation_counter', 'update')
    and not has_table_privilege('anon', 'public.recipe_generation_counter', 'delete'),
  'anon holds no select, insert, update or delete privilege on the counter table'
);
select ok(
  not has_table_privilege('authenticated', 'public.recipe_generation_counter', 'select')
    and not has_table_privilege('authenticated', 'public.recipe_generation_counter', 'insert')
    and not has_table_privilege('authenticated', 'public.recipe_generation_counter', 'update')
    and not has_table_privilege('authenticated', 'public.recipe_generation_counter', 'delete'),
  'authenticated holds no select, insert, update or delete privilege on the counter table'
);
select is(
  (select count(*) from pg_class c, aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a
    where c.oid = 'public.recipe_generation_counter'::regclass and a.grantee = 0),
  0::bigint, 'public holds no privilege on the counter table'
);
select ok(
  (select relrowsecurity from pg_class where oid = 'public.recipe_generation_counter'::regclass),
  'row level security is enabled on the counter table'
);
select is(
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'recipe_generation_counter'),
  0::bigint, 'the counter table has no policies'
);

select is(
  tests.count(), null::int, 'no counter row exists for the month before the first reservation'
);
select isnt(
  tests.reserve_as('00000000-0000-0000-0000-00000000000a', 'First'),
  null::text, 'the first reservation of the month returns an id'
);
select is(
  (select count(*) from public.recipe_generation_counter where month = tests.month()),
  1::bigint, 'a successful reservation creates the current UTC month row'
);
select is(tests.count(), 1, 'the first successful reservation sets request_count to 1');
select is(
  (select request_limit from public.recipe_generation_counter where month = tests.month()),
  null::int, 'the created month row has no limit'
);

select is(
  (select count(*) from (
    select tests.reserve_as('00000000-0000-0000-0000-00000000000a', 'Reserved ' || n) as id from generate_series(1, 19) n
  ) q where q.id is not null),
  19::bigint, 'user A reserves up to 20 times in 24 hours'
);
select is(tests.count(), 20, 'request_count rises by one per successful reservation');
select is(
  tests.reserve_as('00000000-0000-0000-0000-00000000000a', 'One too many'),
  null::text, 'the 21st reservation of user A returns null'
);
select is(tests.count(), 20, 'a per-user refusal leaves request_count unchanged');
select is(
  tests.release_as('00000000-0000-0000-0000-00000000000a',
    (select id from public.recipe_generation where prompt = 'Reserved 1')),
  'true', 'release_generation deletes a pending row'
);
select is(tests.count(), 20, 'release_generation leaves request_count unchanged');
select isnt(
  tests.reserve_as('00000000-0000-0000-0000-00000000000b', 'B first'),
  null::text, 'user B reserves while user A is at the daily limit'
);
select is(tests.count(), 21, 'a reservation by another user raises request_count by one');
select is(
  (select count(*) from public.recipe_generation_counter), 1::bigint, 'later reservations reuse the month row'
);

select throws_ok(
  $$select tests.as_user('00000000-0000-0000-0000-00000000000a', 'select count(*)::text from public.recipe_generation_counter')$$,
  '42501', null, 'a signed-in user cannot select from the counter table'
);
select throws_ok(
  $$select tests.as_user('00000000-0000-0000-0000-00000000000a',
    $q$with u as (update public.recipe_generation_counter set request_limit = 1000000 returning 1) select count(*)::text from u$q$)$$,
  '42501', null, 'a signed-in user cannot update request_limit'
);
select throws_ok(
  $$select tests.as_user('00000000-0000-0000-0000-00000000000a',
    $q$with u as (update public.recipe_generation_counter set request_count = 0 returning 1) select count(*)::text from u$q$)$$,
  '42501', null, 'a signed-in user cannot update request_count'
);
select throws_ok(
  $$select tests.as_user('00000000-0000-0000-0000-00000000000a',
    $q$with i as (insert into public.recipe_generation_counter (month) values ('2020-01-01') returning 1) select count(*)::text from i$q$)$$,
  '42501', null, 'a signed-in user cannot insert a counter row'
);
select throws_ok(
  $$select tests.as_user('00000000-0000-0000-0000-00000000000a',
    $q$with d as (delete from public.recipe_generation_counter returning 1) select count(*)::text from d$q$)$$,
  '42501', null, 'a signed-in user cannot delete a counter row'
);
select is(tests.count(), 21, 'the refused writes left request_count unchanged');

select throws_ok(
  $$update public.recipe_generation_counter set request_limit = -1$$,
  '23514', null, 'a negative request_limit is rejected'
);
select lives_ok(
  $$update public.recipe_generation_counter set request_limit = 0 where false$$,
  'a zero limit passes the check constraint'
);

update public.recipe_generation_counter set request_count = 1000000 where month = tests.month();
select isnt(
  tests.reserve_as('00000000-0000-0000-0000-00000000000b', 'High count, no limit'),
  null::text, 'with request_limit NULL and a high request_count, reserve_generation still returns an id'
);
select is(tests.count(), 1000001, 'the reservation with no limit raised request_count');

update public.recipe_generation_counter set request_count = 5, request_limit = 5 where month = tests.month();
select throws_ok(
  $$select tests.reserve_as('00000000-0000-0000-0000-00000000000b', 'At the limit')$$,
  'P0001', 'global_limit', 'reserve_generation signals global_limit when request_count is at request_limit'
);
select is(
  (select count(*) from public.recipe_generation where prompt = 'At the limit'), 0::bigint,
  'a global-limit refusal writes no recipe_generation row'
);
select is(tests.count(), 5, 'a global-limit refusal leaves request_count unchanged');
update public.recipe_generation_counter set request_count = 7 where month = tests.month();
select throws_ok(
  $$select tests.reserve_as('00000000-0000-0000-0000-00000000000b', 'Over the limit')$$,
  'P0001', 'global_limit', 'reserve_generation signals global_limit when request_count is above request_limit'
);

update public.recipe_generation_counter set request_count = 5, request_limit = 6 where month = tests.month();
select isnt(
  tests.reserve_as('00000000-0000-0000-0000-00000000000b', 'Below the limit'),
  null::text, 'with the limit above request_count, reserve_generation returns an id'
);
select is(tests.count(), 6, 'the reservation below the limit raised request_count');
select throws_ok(
  $$select tests.reserve_as('00000000-0000-0000-0000-00000000000b', 'Now at the limit')$$,
  'P0001', 'global_limit', 'the reservation that reaches the limit closes the month'
);

select is(
  (select count(*) from public.recipe_generation
    where owner_id = '00000000-0000-0000-0000-00000000000a' and created_at > now() - interval '24 hours'),
  19::bigint, 'user A is one reservation below the daily limit before the order check'
);
update public.recipe_generation_counter set request_limit = request_count + 5 where month = tests.month();
select isnt(
  tests.reserve_as('00000000-0000-0000-0000-00000000000a', 'A twentieth'),
  null::text, 'user A can still reserve up to the daily limit while the global limit is below'
);
update public.recipe_generation_counter set request_count = request_limit where month = tests.month();
select is(
  (select count(*) from public.recipe_generation
    where owner_id = '00000000-0000-0000-0000-00000000000a' and created_at > now() - interval '24 hours'),
  20::bigint, 'user A is now at the daily limit'
);
select throws_ok(
  $$select tests.reserve_as('00000000-0000-0000-0000-00000000000a', 'Both limits')$$,
  'P0001', 'global_limit', 'a user at the daily limit gets global_limit, not null, when the global limit is reached'
);
update public.recipe_generation_counter set request_limit = request_count + 10 where month = tests.month();
select is(
  tests.reserve_as('00000000-0000-0000-0000-00000000000a', 'Daily only'),
  null::text, 'once the global limit has room, user A gets the daily null again'
);
select is(
  tests.count(), (select request_limit - 10 from public.recipe_generation_counter where month = tests.month()),
  'the daily refusal did not increment request_count'
);

update public.recipe_generation_counter set request_limit = null where month = tests.month();
select is(
  (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = 'reserve_generation'
     and prosecdef and exists (select 1 from unnest(proconfig) c where c like 'search_path=%')
     and has_function_privilege('authenticated', oid, 'execute') and not has_function_privilege('anon', oid, 'execute')),
  1::bigint, 'reserve_generation is still security definer with a fixed search_path, executable by authenticated and not anon'
);

select * from finish();
rollback;
