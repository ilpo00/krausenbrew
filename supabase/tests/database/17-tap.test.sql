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

insert into public.batch (id, owner_id, engine_version, status, body)
values
  ('ba000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000000a', '0.0.0', 'done', '{"recipe_snapshot":{},"calc_snapshot":{}}'),
  ('ba000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-00000000000a', '0.0.0', 'fermenting', '{"recipe_snapshot":{},"calc_snapshot":{}}'),
  ('ba000000-0000-0000-0000-0000000000a3', '00000000-0000-0000-0000-00000000000a', '0.0.0', 'done', '{"recipe_snapshot":{},"calc_snapshot":{}}'),
  ('ba000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000000b', '0.0.0', 'done', '{"recipe_snapshot":{},"calc_snapshot":{}}');

select is(
  tests.exec_as('00000000-0000-0000-0000-00000000000a',
    $$insert into public.tap (slot, batch_id) values (1, 'ba000000-0000-0000-0000-0000000000a1')$$),
  1::bigint, 'user A puts a finished batch on tap 1'
);
select is(
  (select owner_id from public.tap where slot = 1), '00000000-0000-0000-0000-00000000000a'::uuid,
  'the tap is owned by user A by default'
);
select throws_ok(
  $$select tests.exec_as('00000000-0000-0000-0000-00000000000a',
    $q$insert into public.tap (slot, batch_id) values (2, 'ba000000-0000-0000-0000-0000000000a2')$q$)$$,
  '23514', null, 'tap rejects a batch that is not finished'
);
select throws_ok(
  $$select tests.exec_as('00000000-0000-0000-0000-00000000000a',
    $q$insert into public.tap (slot, batch_id) values (3, 'ba000000-0000-0000-0000-0000000000a3')$q$)$$,
  '23514', null, 'tap rejects a slot of 3'
);
select throws_ok(
  $$select tests.exec_as('00000000-0000-0000-0000-00000000000a',
    $q$insert into public.tap (slot, batch_id) values (2, 'ba000000-0000-0000-0000-0000000000b1')$q$)$$,
  '23514', null, 'tap rejects another user''s batch'
);
select throws_ok(
  $$select tests.exec_as('00000000-0000-0000-0000-00000000000a',
    $q$insert into public.tap (slot, batch_id) values (2, 'ba000000-0000-0000-0000-0000000000a1')$q$)$$,
  '23505', null, 'a batch cannot be on two taps'
);
select throws_ok(
  $$select tests.exec_as('00000000-0000-0000-0000-00000000000a',
    $q$update public.tap set batch_id = 'ba000000-0000-0000-0000-0000000000a2' where slot = 1$q$)$$,
  '23514', null, 'tap rejects moving a tap to a batch that is not finished'
);
select is(
  tests.exec_as('00000000-0000-0000-0000-00000000000a',
    $$insert into public.tap (slot, batch_id) values (1, 'ba000000-0000-0000-0000-0000000000a3')
      on conflict (owner_id, slot) do update set batch_id = excluded.batch_id$$),
  1::bigint, 'putting a finished batch on an occupied tap replaces it'
);
select is(
  (select batch_id from public.tap where slot = 1), 'ba000000-0000-0000-0000-0000000000a3'::uuid,
  'tap 1 now holds the replacing batch'
);

select is(
  tests.count_as('00000000-0000-0000-0000-00000000000b', 'select * from public.tap'),
  0::bigint, 'user B cannot read user A''s taps'
);
select throws_ok(
  $$select tests.exec_as('00000000-0000-0000-0000-00000000000b',
    $q$insert into public.tap (owner_id, slot, batch_id)
       values ('00000000-0000-0000-0000-00000000000a', 2, 'ba000000-0000-0000-0000-0000000000a1')$q$)$$,
  '23514', null, 'user B cannot insert a tap for user A'
);
select is(
  tests.exec_as('00000000-0000-0000-0000-00000000000b', $$update public.tap set batch_id = 'ba000000-0000-0000-0000-0000000000b1'$$)
  + tests.exec_as('00000000-0000-0000-0000-00000000000b', $$delete from public.tap$$),
  0::bigint, 'user B cannot change user A''s taps'
);
select is((select count(*) from public.tap), 1::bigint, 'user A''s tap is still there');

select ok(not has_table_privilege('anon', 'public.tap', 'select'), 'anon cannot read taps');
select is(
  (select array_agg(cmd order by cmd) from pg_policies where schemaname = 'public' and tablename = 'tap' and roles = '{authenticated}'),
  array['DELETE', 'INSERT', 'SELECT', 'UPDATE'], 'tap has owner policies for select, insert, update and delete'
);

select is(
  tests.exec_as('00000000-0000-0000-0000-00000000000a', $$delete from public.batch where id = 'ba000000-0000-0000-0000-0000000000a3'$$),
  1::bigint, 'user A deletes the batch on tap 1'
);
select is((select count(*) from public.tap), 0::bigint, 'deleting a batch empties its tap');

select * from finish();
rollback;
