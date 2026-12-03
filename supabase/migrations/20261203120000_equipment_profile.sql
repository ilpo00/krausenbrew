create table public.equipment_profile (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references auth.users on delete cascade,
  version bigint not null default 1,
  schema_version int not null default 1,
  name text not null,
  preset_key text,
  body jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (id, owner_id),
  constraint equipment_profile_name_length check (char_length(name) between 1 and 100),
  constraint equipment_profile_body_object check (jsonb_typeof(body) = 'object'),
  constraint equipment_profile_schema_version_known check (schema_version = 1),
  constraint equipment_profile_batchsizel_range check (
    case when jsonb_typeof(body -> 'batchSizeL') = 'number' then (body ->> 'batchSizeL')::numeric > 0 and (body ->> 'batchSizeL')::numeric <= 1000 else false end
  ),
  constraint equipment_profile_lossesl_range check (
    case when jsonb_typeof(body -> 'lossesL') = 'number' then (body ->> 'lossesL')::numeric >= 0 and (body ->> 'lossesL')::numeric <= 100 else false end
  ),
  constraint equipment_profile_boilofflperhour_range check (
    case when jsonb_typeof(body -> 'boilOffLPerHour') = 'number' then (body ->> 'boilOffLPerHour')::numeric >= 0 and (body ->> 'boilOffLPerHour')::numeric <= 100 else false end
  ),
  constraint equipment_profile_mashratiolperkg_range check (
    case when jsonb_typeof(body -> 'mashRatioLPerKg') = 'number' then (body ->> 'mashRatioLPerKg')::numeric > 0 and (body ->> 'mashRatioLPerKg')::numeric <= 20 else false end
  ),
  constraint equipment_profile_mashdeadspacel_range check (
    case when jsonb_typeof(body -> 'mashDeadSpaceL') = 'number' then (body ->> 'mashDeadSpaceL')::numeric >= 0 and (body ->> 'mashDeadSpaceL')::numeric <= 100 else false end
  ),
  constraint equipment_profile_grainabsorptionlperkg_range check (
    case when jsonb_typeof(body -> 'grainAbsorptionLPerKg') = 'number' then (body ->> 'grainAbsorptionLPerKg')::numeric >= 0 and (body ->> 'grainAbsorptionLPerKg')::numeric <= 5 else false end
  ),
  constraint equipment_profile_efficiency_range check (
    case when jsonb_typeof(body -> 'efficiency') = 'number'
      then (body ->> 'efficiency')::numeric > 0 and (body ->> 'efficiency')::numeric <= 1
      else false end
  )
);

create index equipment_profile_owner_id_idx on public.equipment_profile (owner_id);

alter table public.equipment_profile enable row level security;
revoke all on public.equipment_profile from anon;
grant select, insert, update, delete on public.equipment_profile to authenticated;

create policy owner_select on public.equipment_profile for select to authenticated
  using (owner_id = (select auth.uid()));
create policy owner_insert on public.equipment_profile for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy owner_update on public.equipment_profile for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy owner_delete on public.equipment_profile for delete to authenticated
  using (owner_id = (select auth.uid()));
