alter table public.equipment_profile
  add constraint equipment_profile_body_size check (octet_length(body::text) <= 65536);
alter table public.custom_ingredient
  add constraint custom_ingredient_body_size check (octet_length(body::text) <= 65536);
alter table public.style
  add constraint style_body_size check (octet_length(body::text) <= 65536);
alter table public.water_profile
  add constraint water_profile_body_size check (octet_length(body::text) <= 65536);

create function public.enforce_row_cap()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_cap int := tg_argv[0]::int;
  v_count int;
begin
  execute format(
    'select count(*) from (select 1 from %I.%I where owner_id = $1 limit $2) q',
    tg_table_schema, tg_table_name
  ) into v_count using new.owner_id, v_cap;
  if v_count >= v_cap then
    raise exception 'row cap of % reached on %', v_cap, tg_table_name using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

revoke all on function public.enforce_row_cap() from public, anon, authenticated;

create trigger client_event_row_cap before insert on public.client_event
  for each row execute function public.enforce_row_cap(20000);
create trigger document_revision_row_cap before insert on public.document_revision
  for each row execute function public.enforce_row_cap(50000);
create trigger recipe_generation_row_cap before insert on public.recipe_generation
  for each row execute function public.enforce_row_cap(1000);
create trigger recipe_row_cap before insert on public.recipe
  for each row execute function public.enforce_row_cap(5000);
create trigger batch_row_cap before insert on public.batch
  for each row execute function public.enforce_row_cap(1000);
create trigger reading_row_cap before insert on public.reading
  for each row execute function public.enforce_row_cap(50000);
create trigger custom_ingredient_row_cap before insert on public.custom_ingredient
  for each row execute function public.enforce_row_cap(2000);
create trigger style_row_cap before insert on public.style
  for each row execute function public.enforce_row_cap(2000);
create trigger water_profile_row_cap before insert on public.water_profile
  for each row execute function public.enforce_row_cap(500);
