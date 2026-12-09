create table public.recipe_generation_counter (
  month date primary key,
  request_count int not null default 0,
  request_limit int null,
  constraint recipe_generation_counter_month_first check (extract(day from month) = 1),
  constraint recipe_generation_counter_count_not_negative check (request_count >= 0),
  constraint recipe_generation_counter_limit_not_negative check (request_limit is null or request_limit >= 0)
);

alter table public.recipe_generation_counter enable row level security;
revoke all on table public.recipe_generation_counter from anon, authenticated, public;

create or replace function public.reserve_generation(p_prompt text, p_reference_inputs jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid := auth.uid();
  v_month date := date_trunc('month', now() at time zone 'utc')::date;
  v_limit int;
  v_count int;
  v_id uuid;
begin
  if v_owner is null then
    return null;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('recipe_generation:' || v_owner::text, 0));
  insert into public.recipe_generation_counter (month) values (v_month) on conflict (month) do nothing;
  select request_limit, request_count into v_limit, v_count
  from public.recipe_generation_counter where month = v_month for update;
  if v_limit is not null and v_count >= v_limit then
    raise exception 'global_limit';
  end if;
  if (
    select count(*) from public.recipe_generation
    where owner_id = v_owner and created_at > now() - interval '24 hours'
  ) >= 20 then
    return null;
  end if;
  update public.recipe_generation_counter set request_count = request_count + 1 where month = v_month;
  insert into public.recipe_generation (owner_id, prompt, reference_inputs, status)
  values (v_owner, p_prompt, p_reference_inputs, 'pending')
  returning id into v_id;
  return v_id;
end;
$$;
