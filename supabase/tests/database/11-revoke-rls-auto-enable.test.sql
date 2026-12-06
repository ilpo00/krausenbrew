begin;
select plan(2);

select case
  when to_regprocedure('public.rls_auto_enable()') is null
    then pass('rls_auto_enable() does not exist here, so nothing is executable (vacuous)')
  else is(
    has_function_privilege('anon', 'public.rls_auto_enable()', 'execute'),
    false,
    'anon cannot execute rls_auto_enable()'
  )
end;

select case
  when to_regprocedure('public.rls_auto_enable()') is null
    then pass('rls_auto_enable() does not exist here, so nothing is executable (vacuous)')
  else is(
    has_function_privilege('authenticated', 'public.rls_auto_enable()', 'execute'),
    false,
    'authenticated cannot execute rls_auto_enable()'
  )
end;

select * from finish();
rollback;
