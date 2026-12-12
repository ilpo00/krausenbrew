begin;
select no_plan();

insert into auth.users (id, instance_id, aud, role, email)
values
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a@example.com'),
  ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b@example.com');

create function tests.delete_account_as(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  perform public.delete_account();
  execute 'reset role';
end;
$$;

insert into public.equipment_profile (id, owner_id, name, body)
values
  ('e1000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'Kit', '{"batchSizeL":23,"lossesL":0.2,"boilOffLPerHour":3.6,"mashDeadSpaceL":7,"mashRatioLPerKg":2.7,"grainAbsorptionLPerKg":1.043,"efficiency":0.794}'),
  ('e1000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'Kit', '{"batchSizeL":23,"lossesL":0.2,"boilOffLPerHour":3.6,"mashDeadSpaceL":7,"mashRatioLPerKg":2.7,"grainAbsorptionLPerKg":1.043,"efficiency":0.794}');

insert into public.style (id, owner_id, name, body)
values
  ('e2000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'Style', '{"ogMin":1.03,"ogMax":1.1,"fgMin":1.005,"fgMax":1.025,"ibuMin":0,"ibuMax":150,"srmMin":0,"srmMax":100,"abvMin":0,"abvMax":20}'),
  ('e2000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'Style', '{"ogMin":1.03,"ogMax":1.1,"fgMin":1.005,"fgMax":1.025,"ibuMin":0,"ibuMax":150,"srmMin":0,"srmMax":100,"abvMin":0,"abvMax":20}');

insert into public.custom_ingredient (id, owner_id, name, kind, body)
values
  ('e3000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'Hop', 'hop', '{"alphaAcidPercent":5}'),
  ('e3000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'Hop', 'hop', '{"alphaAcidPercent":5}');

insert into public.water_profile (id, owner_id, name, body)
values
  ('e4000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'Water', '{"calciumPpm":50,"magnesiumPpm":10,"sodiumPpm":15,"chloridePpm":30,"sulfatePpm":40,"bicarbonatePpm":122}'),
  ('e4000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'Water', '{"calciumPpm":50,"magnesiumPpm":10,"sodiumPpm":15,"chloridePpm":30,"sulfatePpm":40,"bicarbonatePpm":122}');

insert into public.recipe (id, owner_id, name, equipment_profile_id, style_id, body)
values
  ('e5000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'Recipe', 'e1000000-0000-0000-0000-00000000000a', 'e2000000-0000-0000-0000-00000000000a', '{}'),
  ('e5000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'Recipe', 'e1000000-0000-0000-0000-00000000000b', 'e2000000-0000-0000-0000-00000000000b', '{}');

insert into public.batch (id, owner_id, recipe_id, status, engine_version, body)
values
  ('e6000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'e5000000-0000-0000-0000-00000000000a', 'done', '0.0.0', '{"recipe_snapshot":{},"calc_snapshot":{}}'),
  ('e6000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'e5000000-0000-0000-0000-00000000000b', 'done', '0.0.0', '{"recipe_snapshot":{},"calc_snapshot":{}}');

insert into public.reading (id, owner_id, batch_id, measured_at, gravity_sg)
values
  ('e7000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'e6000000-0000-0000-0000-00000000000a', now(), 1.050),
  ('e7000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'e6000000-0000-0000-0000-00000000000b', now(), 1.050);

insert into public.tap (owner_id, slot, batch_id)
values
  ('00000000-0000-0000-0000-00000000000a', 1, 'e6000000-0000-0000-0000-00000000000a'),
  ('00000000-0000-0000-0000-00000000000b', 1, 'e6000000-0000-0000-0000-00000000000b');

insert into public.document_revision (id, owner_id, subject_table, subject_id, version, body, reason)
values
  ('e8000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'recipe', 'e5000000-0000-0000-0000-00000000000a', 1, '{}', 'checkpoint'),
  ('e8000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'recipe', 'e5000000-0000-0000-0000-00000000000b', 1, '{}', 'checkpoint');

insert into public.client_event (id, owner_id, kind, occurred_at)
values
  ('e9000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'save_failed', now()),
  ('e9000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'save_failed', now());

insert into public.recipe_generation (id, owner_id, prompt, recipe_id)
values
  ('ea000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'A pale ale', 'e5000000-0000-0000-0000-00000000000a'),
  ('ea000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'A pale ale', 'e5000000-0000-0000-0000-00000000000b');

create function tests.account(p_user uuid) returns table (source text, data jsonb) language sql as $$
    select 'users', to_jsonb(u) from auth.users u where id = p_user union all
    select 'equipment_profile', to_jsonb(t) from public.equipment_profile t where owner_id = p_user union all
    select 'style', to_jsonb(t) from public.style t where owner_id = p_user union all
    select 'custom_ingredient', to_jsonb(t) from public.custom_ingredient t where owner_id = p_user union all
    select 'water_profile', to_jsonb(t) from public.water_profile t where owner_id = p_user union all
    select 'recipe', to_jsonb(t) from public.recipe t where owner_id = p_user union all
    select 'batch', to_jsonb(t) from public.batch t where owner_id = p_user union all
    select 'reading', to_jsonb(t) from public.reading t where owner_id = p_user union all
    select 'tap', to_jsonb(t) from public.tap t where owner_id = p_user union all
    select 'document_revision', to_jsonb(t) from public.document_revision t where owner_id = p_user union all
    select 'client_event', to_jsonb(t) from public.client_event t where owner_id = p_user union all
    select 'recipe_generation', to_jsonb(t) from public.recipe_generation t where owner_id = p_user
$$;

create temporary table b_before as select * from tests.account('00000000-0000-0000-0000-00000000000b');

select is(
  (select count(distinct source) from tests.account('00000000-0000-0000-0000-00000000000a')), 12::bigint,
  'user A starts with a row in auth.users and in every user-owned table'
);
select is(
  (select count(distinct source) from b_before), 12::bigint,
  'user B starts with a row in auth.users and in every user-owned table'
);

select ok(
  not has_function_privilege('anon', 'public.delete_account()', 'execute'),
  'anon cannot execute delete_account'
);
select ok(
  has_function_privilege('authenticated', 'public.delete_account()', 'execute'),
  'authenticated can execute delete_account'
);

select set_config('request.jwt.claims', '', true);
select throws_ok(
  'select public.delete_account()', '28000', 'not signed in',
  'delete_account raises without a signed-in user'
);
select is(
  (select count(*) from auth.users where id in ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b')), 2::bigint,
  'a call without a signed-in user deletes nobody'
);

select lives_ok(
  $$select tests.delete_account_as('00000000-0000-0000-0000-00000000000a')$$,
  'user A deletes their own account'
);
select is(
  (select count(*) from tests.account('00000000-0000-0000-0000-00000000000a')), 0::bigint,
  'user A and all of their rows are gone'
);
select is(
  (
    select count(*) from (
      (select * from b_before except select * from tests.account('00000000-0000-0000-0000-00000000000b'))
      union all
      (select * from tests.account('00000000-0000-0000-0000-00000000000b') except select * from b_before)
    ) changed
  ), 0::bigint,
  'user B and their rows are unchanged'
);

select * from finish();
rollback;
