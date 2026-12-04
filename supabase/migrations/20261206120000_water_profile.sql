create table public.water_profile (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references auth.users on delete cascade,
  version bigint not null default 1,
  schema_version int not null default 1,
  name text not null,
  body jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (id, owner_id),
  constraint water_profile_name_length check (char_length(name) between 1 and 100),
  constraint water_profile_body_object check (jsonb_typeof(body) = 'object'),
  constraint water_profile_schema_version_known check (schema_version = 1),
  constraint water_profile_calciumppm_range check (
    case when jsonb_typeof(body -> 'calciumPpm') = 'number' then (body ->> 'calciumPpm')::numeric >= 0 and (body ->> 'calciumPpm')::numeric <= 1000 else false end
  ),
  constraint water_profile_magnesiumppm_range check (
    case when jsonb_typeof(body -> 'magnesiumPpm') = 'number' then (body ->> 'magnesiumPpm')::numeric >= 0 and (body ->> 'magnesiumPpm')::numeric <= 1000 else false end
  ),
  constraint water_profile_sodiumppm_range check (
    case when jsonb_typeof(body -> 'sodiumPpm') = 'number' then (body ->> 'sodiumPpm')::numeric >= 0 and (body ->> 'sodiumPpm')::numeric <= 1000 else false end
  ),
  constraint water_profile_chlorideppm_range check (
    case when jsonb_typeof(body -> 'chloridePpm') = 'number' then (body ->> 'chloridePpm')::numeric >= 0 and (body ->> 'chloridePpm')::numeric <= 1000 else false end
  ),
  constraint water_profile_sulfateppm_range check (
    case when jsonb_typeof(body -> 'sulfatePpm') = 'number' then (body ->> 'sulfatePpm')::numeric >= 0 and (body ->> 'sulfatePpm')::numeric <= 1000 else false end
  ),
  constraint water_profile_bicarbonateppm_range check (
    case when jsonb_typeof(body -> 'bicarbonatePpm') = 'number' then (body ->> 'bicarbonatePpm')::numeric >= 0 and (body ->> 'bicarbonatePpm')::numeric <= 1000 else false end
  )
);

create index water_profile_owner_id_idx on public.water_profile (owner_id);

alter table public.water_profile enable row level security;
revoke all on public.water_profile from anon;
grant select, insert, update, delete on public.water_profile to authenticated;

create policy owner_select on public.water_profile for select to authenticated
  using (owner_id = (select auth.uid()));
create policy owner_insert on public.water_profile for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy owner_update on public.water_profile for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy owner_delete on public.water_profile for delete to authenticated
  using (owner_id = (select auth.uid()));
