create table public.rapt_link (
  owner_id uuid primary key default auth.uid() references auth.users on delete cascade,
  key_hash text not null unique,
  last_seen_at timestamptz,
  last_result text,
  created_at timestamptz not null default now(),
  constraint rapt_link_key_hash_shape check (key_hash ~ '^[0-9a-f]{64}$'),
  constraint rapt_link_result_known check (last_result in ('saved', 'no_batch', 'no_value', 'too_soon', 'full'))
);

alter table public.rapt_link enable row level security;
revoke all on public.rapt_link from anon;
grant select, insert, update, delete on public.rapt_link to authenticated;

create policy owner_select on public.rapt_link for select to authenticated
  using (owner_id = (select auth.uid()));
create policy owner_insert on public.rapt_link for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy owner_update on public.rapt_link for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy owner_delete on public.rapt_link for delete to authenticated
  using (owner_id = (select auth.uid()));

create function public.ingest_rapt_reading(
  p_key text,
  p_gravity numeric,
  p_temperature numeric,
  p_device text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
  v_batch uuid;
  v_gravity numeric := case when p_gravity between 0.990 and 1.200 then p_gravity end;
  v_temperature numeric := case when p_temperature between -10 and 100 then p_temperature end;
  v_device text := left(nullif(p_device, ''), 100);
  v_result text;
begin
  if p_key is null or char_length(p_key) not between 20 and 200 then
    return 'unknown_key';
  end if;
  select owner_id into v_owner from public.rapt_link
  where key_hash = encode(sha256(convert_to(p_key, 'UTF8')), 'hex')
  for update;
  if v_owner is null then
    return 'unknown_key';
  end if;

  select id into v_batch from public.batch
  where owner_id = v_owner
    and status = 'fermenting'
    and deleted_at is null
    and coalesce(body ->> 'archived', 'false') <> 'true'
  order by brew_date desc nulls last, created_at desc
  limit 1;

  if v_gravity is null and v_temperature is null then
    v_result := 'no_value';
  elsif v_batch is null then
    v_result := 'no_batch';
  elsif exists (
    select 1 from public.reading
    where batch_id = v_batch and owner_id = v_owner and source = 'rapt'
      and source_device_id is not distinct from v_device
      and measured_at > now() - interval '10 minutes'
  ) then
    v_result := 'too_soon';
  else
    begin
      insert into public.reading
        (id, owner_id, batch_id, measured_at, gravity_sg, temperature_c, source, source_device_id)
      values
        (gen_random_uuid(), v_owner, v_batch, now(), v_gravity, v_temperature, 'rapt', v_device);
      v_result := 'saved';
    exception when check_violation then
      v_result := 'full';
    end;
  end if;

  update public.rapt_link set last_seen_at = now(), last_result = v_result where owner_id = v_owner;
  return v_result;
end;
$$;

revoke all on function public.ingest_rapt_reading(text, numeric, numeric, text) from public;
grant execute on function public.ingest_rapt_reading(text, numeric, numeric, text) to anon, authenticated;
