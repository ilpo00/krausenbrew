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

insert into public.recipe (id, owner_id, name, body)
values
  ('f0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'A recipe', '{}'),
  ('f0000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'B recipe', '{}');

select ok((select relrowsecurity from pg_class where oid = 'public.recipe_generation'::regclass), 'recipe_generation has row level security');
select results_eq(
  $$select policyname::text, cmd, roles::text[] from pg_policies
    where schemaname = 'public' and tablename = 'recipe_generation' order by policyname$$,
  $$values ('owner_insert', 'INSERT', array['authenticated']), ('owner_select', 'SELECT', array['authenticated'])$$,
  'recipe_generation has exactly owner_select and owner_insert policies for authenticated'
);
select ok(
  not has_table_privilege('authenticated', 'public.recipe_generation', 'update')
    and not has_table_privilege('authenticated', 'public.recipe_generation', 'delete'),
  'authenticated has no update or delete privilege on recipe_generation'
);

select is(
  tests.exec_as('00000000-0000-0000-0000-00000000000a',
    $$insert into public.recipe_generation (id, prompt) values ('a1000000-0000-0000-0000-000000000001', 'A dry Irish stout')$$),
  1::bigint, 'user A inserts a generation row without giving owner_id'
);
select is(
  tests.count_as('00000000-0000-0000-0000-00000000000a',
    $$select * from public.recipe_generation where id = 'a1000000-0000-0000-0000-000000000001'
      and owner_id = '00000000-0000-0000-0000-00000000000a' and prompt = 'A dry Irish stout'$$),
  1::bigint, 'user A reads their own row back, owned by A'
);
select results_eq(
  $$select reference_inputs, input_tokens, output_tokens, cost_usd, retry_count, model, intent, recipe_id
    from public.recipe_generation where id = 'a1000000-0000-0000-0000-000000000001'$$,
  $$values ('[]'::jsonb, 0, 0, 0::numeric, 0, null::text, null::jsonb, null::uuid)$$,
  'defaults: empty reference_inputs, zero tokens, cost and retries, no model, intent or recipe'
);

select is(tests.count_as('00000000-0000-0000-0000-00000000000b', 'select * from public.recipe_generation'), 0::bigint, 'user B reads none of user A rows');

select throws_ok(
  $$select tests.exec_as('00000000-0000-0000-0000-00000000000b',
    $q$insert into public.recipe_generation (owner_id, prompt) values ('00000000-0000-0000-0000-00000000000a', 'Spoofed')$q$)$$,
  '42501', null, 'user B cannot insert a row with user A owner_id'
);

select throws_ok(
  $$select tests.exec_as('00000000-0000-0000-0000-00000000000a',
    $q$update public.recipe_generation set prompt = 'Changed', cost_usd = 0$q$)$$,
  '42501', null, 'a generation row cannot be updated'
);
select throws_ok(
  $$select tests.exec_as('00000000-0000-0000-0000-00000000000a', $q$delete from public.recipe_generation$q$)$$,
  '42501', null, 'a generation row cannot be deleted'
);
select results_eq(
  $$select prompt from public.recipe_generation where id = 'a1000000-0000-0000-0000-000000000001'$$,
  $$values ('A dry Irish stout'::text)$$,
  'the row is unchanged after the refused update and delete'
);

select ok(not has_table_privilege('anon', 'public.recipe_generation', 'select'), 'anon cannot select recipe_generation');
select ok(not has_table_privilege('anon', 'public.recipe_generation', 'insert'), 'anon cannot insert into recipe_generation');
select ok(not has_table_privilege('anon', 'public.recipe_generation', 'update'), 'anon cannot update recipe_generation');
select ok(not has_table_privilege('anon', 'public.recipe_generation', 'delete'), 'anon cannot delete from recipe_generation');

select is(
  tests.exec_as('00000000-0000-0000-0000-00000000000a',
    $$insert into public.recipe_generation (prompt, recipe_id) values ('Saved', 'f0000000-0000-0000-0000-00000000000a')$$),
  1::bigint, 'a row can link the owner own recipe'
);
select throws_ok(
  $$select tests.exec_as('00000000-0000-0000-0000-00000000000a',
    $q$insert into public.recipe_generation (prompt, recipe_id) values ('Foreign', 'f0000000-0000-0000-0000-00000000000b')$q$)$$,
  '23503', null, 'a row cannot link another owner recipe'
);

select is(
  tests.exec_as('00000000-0000-0000-0000-00000000000a',
    $$insert into public.recipe_generation (prompt) values (repeat('x', 4000))$$),
  1::bigint, 'a prompt of 4,000 characters is accepted'
);
select throws_ok(
  $$select tests.exec_as('00000000-0000-0000-0000-00000000000a', $q$insert into public.recipe_generation (prompt) values ('')$q$)$$,
  '23514', null, 'an empty prompt is rejected'
);
select throws_ok(
  $$select tests.exec_as('00000000-0000-0000-0000-00000000000a',
    $q$insert into public.recipe_generation (prompt) values (repeat('x', 4001))$q$)$$,
  '23514', null, 'a prompt of 4,001 characters is rejected'
);

select is(
  tests.exec_as('00000000-0000-0000-0000-00000000000a',
    $$insert into public.recipe_generation (prompt, reference_inputs)
      values ('Refs', jsonb_build_object('text', repeat('é', 4000), 'recipes', jsonb_build_array(gen_random_uuid())))$$),
  1::bigint, 'reference_inputs with 4,000 two-byte characters of pasted text is accepted'
);
select throws_ok(
  $$select tests.exec_as('00000000-0000-0000-0000-00000000000a',
    $q$insert into public.recipe_generation (prompt, reference_inputs) values ('Refs', '"pasted"')$q$)$$,
  '23514', null, 'reference_inputs that is a JSON string is rejected'
);
select throws_ok(
  $$select tests.exec_as('00000000-0000-0000-0000-00000000000a',
    $q$insert into public.recipe_generation (prompt, reference_inputs) values ('Refs', jsonb_build_array(repeat('x', 16384)))$q$)$$,
  '23514', null, 'reference_inputs over 16,384 bytes is rejected'
);

select is(
  tests.exec_as('00000000-0000-0000-0000-00000000000a',
    $$insert into public.recipe_generation (prompt, retry_count) values ('Retry', 1)$$),
  1::bigint, 'retry_count 1 is accepted'
);
select throws_ok(
  $$select tests.exec_as('00000000-0000-0000-0000-00000000000a',
    $q$insert into public.recipe_generation (prompt, retry_count) values ('Retry', 2)$q$)$$,
  '23514', null, 'retry_count 2 is rejected'
);
select throws_ok(
  $$select tests.exec_as('00000000-0000-0000-0000-00000000000a',
    $q$insert into public.recipe_generation (prompt, retry_count) values ('Retry', -1)$q$)$$,
  '23514', null, 'retry_count -1 is rejected'
);

select throws_ok(
  $$select tests.exec_as('00000000-0000-0000-0000-00000000000a',
    $q$insert into public.recipe_generation (prompt, input_tokens) values ('Tokens', -1)$q$)$$,
  '23514', null, 'negative input_tokens is rejected'
);
select throws_ok(
  $$select tests.exec_as('00000000-0000-0000-0000-00000000000a',
    $q$insert into public.recipe_generation (prompt, output_tokens) values ('Tokens', -1)$q$)$$,
  '23514', null, 'negative output_tokens is rejected'
);
select throws_ok(
  $$select tests.exec_as('00000000-0000-0000-0000-00000000000a',
    $q$insert into public.recipe_generation (prompt, cost_usd) values ('Cost', -0.01)$q$)$$,
  '23514', null, 'negative cost_usd is rejected'
);

select throws_ok(
  $$select tests.exec_as('00000000-0000-0000-0000-00000000000a',
    $q$insert into public.recipe_generation (prompt, intent) values ('Intent', jsonb_build_object('pad', repeat('x', 65536)))$q$)$$,
  '23514', null, 'intent over 65,536 bytes is rejected'
);
select throws_ok(
  $$select tests.exec_as('00000000-0000-0000-0000-00000000000a',
    $q$insert into public.recipe_generation (prompt, validation) values ('Validation', jsonb_build_array(repeat('x', 65536)))$q$)$$,
  '23514', null, 'validation over 65,536 bytes is rejected'
);

select is(
  tests.exec_as('00000000-0000-0000-0000-00000000000a',
    $$insert into public.client_event (id, kind, occurred_at)
      values (gen_random_uuid(), 'generation_requested', now()),
             (gen_random_uuid(), 'generation_saved', now()),
             (gen_random_uuid(), 'generation_discarded', now())$$),
  3::bigint, 'generation_requested, generation_saved and generation_discarded events insert'
);
select is(
  tests.exec_as('00000000-0000-0000-0000-00000000000a',
    $$insert into public.client_event (id, kind, occurred_at) values (gen_random_uuid(), 'entry_session', now())$$),
  1::bigint, 'an entry_session event still inserts'
);
select throws_ok(
  $$select tests.exec_as('00000000-0000-0000-0000-00000000000a',
    $q$insert into public.client_event (id, kind, occurred_at) values (gen_random_uuid(), 'generation_made_up', now())$q$)$$,
  '23514', null, 'an unknown event kind is still rejected'
);

select lives_ok(
  $$select tests.count_as('00000000-0000-0000-0000-00000000000a', 'select * from public.pilot_s3')$$,
  'pilot_s3 still answers a select as user A'
);

select * from finish();
rollback;
