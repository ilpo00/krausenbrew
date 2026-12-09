alter table public.recipe_generation
  add column status text not null default 'done',
  add constraint recipe_generation_status_known check (status in ('pending', 'done'));

drop policy owner_insert on public.recipe_generation;
create policy owner_insert on public.recipe_generation for insert to authenticated
  with check (owner_id = (select auth.uid()) and status = 'done');

create function public.reserve_generation(p_prompt text, p_reference_inputs jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid := auth.uid();
  v_id uuid;
begin
  if v_owner is null then
    return null;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('recipe_generation:' || v_owner::text, 0));
  if (
    select count(*) from public.recipe_generation
    where owner_id = v_owner and created_at > now() - interval '24 hours'
  ) >= 20 then
    return null;
  end if;
  insert into public.recipe_generation (owner_id, prompt, reference_inputs, status)
  values (v_owner, p_prompt, p_reference_inputs, 'pending')
  returning id into v_id;
  return v_id;
end;
$$;

create function public.complete_generation(
  p_id uuid,
  p_model text,
  p_provider text,
  p_input_tokens int,
  p_output_tokens int,
  p_cost_usd numeric,
  p_intent jsonb,
  p_validation jsonb,
  p_retry_count int
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_done int;
begin
  update public.recipe_generation
  set model = p_model,
      provider = p_provider,
      input_tokens = p_input_tokens,
      output_tokens = p_output_tokens,
      cost_usd = p_cost_usd,
      intent = p_intent,
      validation = p_validation,
      retry_count = p_retry_count,
      status = 'done'
  where id = p_id and owner_id = auth.uid() and status = 'pending';
  get diagnostics v_done = row_count;
  return v_done = 1;
end;
$$;

create function public.release_generation(p_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deleted int;
begin
  delete from public.recipe_generation
  where id = p_id and owner_id = auth.uid() and status = 'pending';
  get diagnostics v_deleted = row_count;
  return v_deleted = 1;
end;
$$;

revoke execute on function public.reserve_generation(text, jsonb) from public, anon;
revoke execute on function public.complete_generation(uuid, text, text, int, int, numeric, jsonb, jsonb, int) from public, anon;
revoke execute on function public.release_generation(uuid) from public, anon;
grant execute on function public.reserve_generation(text, jsonb) to authenticated;
grant execute on function public.complete_generation(uuid, text, text, int, int, numeric, jsonb, jsonb, int) to authenticated;
grant execute on function public.release_generation(uuid) to authenticated;
