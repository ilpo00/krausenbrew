begin;
select no_plan();

insert into auth.users (id, instance_id, aud, role, email)
values ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a@example.com');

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

select is(
  tests.exec_as('00000000-0000-0000-0000-00000000000a',
    $$insert into public.client_event (id, kind, subject_table, subject_id, payload, occurred_at)
      values (gen_random_uuid(), 'home_continue', 'recipe', gen_random_uuid(), '{"target": "recipe"}', now())$$),
  1::bigint, 'user A inserts a home_continue event with a target payload'
);
select is(
  tests.exec_as('00000000-0000-0000-0000-00000000000a',
    $$insert into public.client_event (id, kind, subject_table, subject_id, payload, occurred_at)
      values (gen_random_uuid(), 'ingredient_started', 'recipe', gen_random_uuid(), '{"kind": "hop", "id": "citra"}', now())$$),
  1::bigint, 'user A inserts an ingredient_started event with a kind and id payload'
);
select is(
  (select array_agg(payload order by kind) from public.client_event
    where kind in ('home_continue', 'ingredient_started') and owner_id = '00000000-0000-0000-0000-00000000000a'),
  array['{"target": "recipe"}'::jsonb, '{"kind": "hop", "id": "citra"}'::jsonb],
  'both events are owned by user A and keep their payloads'
);
select is(
  tests.exec_as('00000000-0000-0000-0000-00000000000a',
    $$insert into public.client_event (id, kind, occurred_at)
      values (gen_random_uuid(), 'starter_copied', now()),
             (gen_random_uuid(), 'entry_session', now()),
             (gen_random_uuid(), 'generation_requested', now()),
             (gen_random_uuid(), 'generation_saved', now()),
             (gen_random_uuid(), 'generation_discarded', now())$$),
  5::bigint, 'starter_copied, entry_session and the three generation kinds still insert'
);
select throws_ok(
  $$select tests.exec_as('00000000-0000-0000-0000-00000000000a',
    $q$insert into public.client_event (id, kind, occurred_at) values (gen_random_uuid(), 'home_made_up', now())$q$)$$,
  '23514', null, 'an unknown event kind is still rejected'
);

select * from finish();
rollback;
