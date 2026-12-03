create schema if not exists tests;

create or replace function tests.public_tables_without_rls()
returns setof name
language sql
as $$
  select c.relname
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relkind in ('r', 'p')
    and not c.relrowsecurity
  order by c.relname
$$;

create or replace function tests.assert_owner_rls(
  p_table regclass,
  p_user_a uuid,
  p_user_b uuid,
  p_columns text,
  p_values text
)
returns setof text
language plpgsql
as $$
declare
  v_denied boolean;
  v_count bigint;
  v_cmd text;
  v_claims text;
begin
  return next ok(
    (select relrowsecurity from pg_class where oid = p_table),
    format('%s has row level security enabled', p_table)
  );

  foreach v_cmd in array array['SELECT', 'INSERT', 'UPDATE', 'DELETE'] loop
    return next ok(
      exists (
        select 1 from pg_policies
        where schemaname = (select nspname from pg_namespace where oid = (select relnamespace from pg_class where oid = p_table))
          and tablename = (select relname from pg_class where oid = p_table)
          and cmd = v_cmd
          and roles = '{authenticated}'
          and coalesce(qual, with_check) ~* '\(\s*select\s+auth\.uid\(\)'
          and coalesce(qual, with_check) ~ 'owner_id'
      ),
      format('%s has an owner-scoped %s policy for authenticated', p_table, v_cmd)
    );
  end loop;

  v_claims := json_build_object('sub', p_user_a, 'role', 'authenticated')::text;
  perform set_config('request.jwt.claims', v_claims, true);
  execute 'set local role authenticated';
  execute format('insert into %s (%s, owner_id) values (%s, %L)', p_table, p_columns, p_values, p_user_a);
  execute format('select count(*) from %s', p_table) into v_count;
  execute 'reset role';
  return next is(v_count, 1::bigint, 'user A sees and can insert own row');

  v_claims := json_build_object('sub', p_user_b, 'role', 'authenticated')::text;
  perform set_config('request.jwt.claims', v_claims, true);
  execute 'set local role authenticated';
  execute format('select count(*) from %s', p_table) into v_count;
  execute 'reset role';
  return next is(v_count, 0::bigint, 'user B cannot select user A rows');

  execute 'set local role authenticated';
  v_denied := false;
  begin
    execute format('insert into %s (%s, owner_id) values (%s, %L)', p_table, p_columns, p_values, p_user_a);
  exception when insufficient_privilege then
    v_denied := true;
  end;
  execute 'reset role';
  return next ok(v_denied, 'user B cannot insert a row for user A');

  execute 'set local role authenticated';
  execute format('update %s set owner_id = owner_id', p_table);
  get diagnostics v_count = row_count;
  execute 'reset role';
  return next is(v_count, 0::bigint, 'user B cannot update user A rows');

  execute 'set local role authenticated';
  execute format('delete from %s where owner_id = %L', p_table, p_user_a);
  get diagnostics v_count = row_count;
  execute 'reset role';
  return next is(v_count, 0::bigint, 'user B cannot delete user A rows');

  execute format('select count(*) from %s where owner_id = %L', p_table, p_user_a) into v_count;
  return next is(v_count, 1::bigint, 'user A row is untouched');
end;
$$;

select plan(2);
select has_function('tests', 'public_tables_without_rls', 'RLS guard query exists');
select has_function('tests', 'assert_owner_rls', 'owner RLS convention helper exists');
select * from finish();
