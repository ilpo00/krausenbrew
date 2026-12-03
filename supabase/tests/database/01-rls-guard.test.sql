begin;
select plan(2);

select is_empty(
  'select * from tests.public_tables_without_rls()',
  'every table in schema public has row level security enabled'
);

create table public.rls_guard_probe (id int primary key);

select results_eq(
  'select * from tests.public_tables_without_rls()',
  $$ values ('rls_guard_probe'::name) $$,
  'the guard reports a public table that has RLS off'
);

select * from finish();
rollback;
