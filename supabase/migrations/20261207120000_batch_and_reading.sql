create table public.batch (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references auth.users on delete cascade,
  version bigint not null default 1,
  schema_version int not null default 1,
  recipe_id uuid,
  status text not null default 'planned',
  brew_date date,
  engine_version text not null,
  body jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (id, owner_id),
  foreign key (recipe_id, owner_id) references public.recipe (id, owner_id) on delete set null (recipe_id),
  constraint batch_status_known check (status in ('planned', 'brewing', 'fermenting', 'done')),
  constraint batch_engine_version_length check (char_length(engine_version) between 1 and 40),
  constraint batch_body_object check (jsonb_typeof(body) = 'object'),
  constraint batch_body_size check (octet_length(body::text) <= 524288),
  constraint batch_schema_version_known check (schema_version = 1),
  constraint batch_recipe_snapshot_object check (coalesce(jsonb_typeof(body -> 'recipe_snapshot') = 'object', false)),
  constraint batch_calc_snapshot_object check (coalesce(jsonb_typeof(body -> 'calc_snapshot') = 'object', false)),
  constraint batch_notes_text check (
    body -> 'notes' is null
    or (jsonb_typeof(body -> 'notes') = 'string' and char_length(body ->> 'notes') <= 10000)
  )
);

create index batch_owner_id_idx on public.batch (owner_id);
create index batch_recipe_idx on public.batch (recipe_id, owner_id);

alter table public.batch enable row level security;
revoke all on public.batch from anon;
grant select, insert, update, delete on public.batch to authenticated;

create policy owner_select on public.batch for select to authenticated
  using (owner_id = (select auth.uid()));
create policy owner_insert on public.batch for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy owner_update on public.batch for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy owner_delete on public.batch for delete to authenticated
  using (owner_id = (select auth.uid()));

create function public.batch_freeze_snapshot()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.body -> 'recipe_snapshot' is distinct from old.body -> 'recipe_snapshot'
    or new.body -> 'calc_snapshot' is distinct from old.body -> 'calc_snapshot'
    or new.engine_version is distinct from old.engine_version
    or (new.recipe_id is distinct from old.recipe_id and new.recipe_id is not null)
  then
    raise exception 'a batch snapshot is frozen' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger batch_freeze_snapshot before update on public.batch
  for each row execute function public.batch_freeze_snapshot();

create table public.reading (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references auth.users on delete cascade,
  batch_id uuid not null,
  measured_at timestamptz not null,
  gravity_sg numeric,
  temperature_c numeric,
  role text,
  source text not null default 'manual',
  source_device_id text,
  external_id text,
  note text,
  created_at timestamptz not null default now(),
  foreign key (batch_id, owner_id) references public.batch (id, owner_id) on delete cascade,
  unique (owner_id, source, external_id),
  constraint reading_role_known check (role in ('og', 'fg')),
  constraint reading_source_known check (source in ('manual', 'rapt')),
  constraint reading_gravity_range check (gravity_sg between 0.990 and 1.200),
  constraint reading_temperature_range check (temperature_c between -10 and 100),
  constraint reading_has_value check (gravity_sg is not null or temperature_c is not null),
  constraint reading_note_length check (char_length(note) <= 500),
  constraint reading_device_length check (char_length(source_device_id) <= 100),
  constraint reading_external_length check (char_length(external_id) <= 200)
);

create index reading_batch_idx on public.reading (batch_id, owner_id, measured_at desc);

alter table public.reading enable row level security;
revoke all on public.reading from anon;
grant select, insert, update, delete on public.reading to authenticated;

create policy owner_select on public.reading for select to authenticated
  using (owner_id = (select auth.uid()));
create policy owner_insert on public.reading for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy owner_update on public.reading for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy owner_delete on public.reading for delete to authenticated
  using (owner_id = (select auth.uid()));
