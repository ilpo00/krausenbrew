create table public.custom_ingredient (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references auth.users on delete cascade,
  version bigint not null default 1,
  schema_version int not null default 1,
  name text not null,
  kind text not null,
  body jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (id, owner_id),
  constraint custom_ingredient_name_length check (char_length(name) between 1 and 100),
  constraint custom_ingredient_body_object check (jsonb_typeof(body) = 'object'),
  constraint custom_ingredient_schema_version_known check (schema_version = 1),
  constraint custom_ingredient_kind_known check (kind in ('fermentable', 'hop', 'yeast')),
  constraint custom_ingredient_fermentable_potentialppg_range check (
    kind <> 'fermentable' or case when jsonb_typeof(body -> 'potentialPpg') = 'number' then (body ->> 'potentialPpg')::numeric >= 0 and (body ->> 'potentialPpg')::numeric <= 50 else false end
  ),
  constraint custom_ingredient_fermentable_colourlovibond_range check (
    kind <> 'fermentable' or case when jsonb_typeof(body -> 'colourLovibond') = 'number' then (body ->> 'colourLovibond')::numeric >= 0 and (body ->> 'colourLovibond')::numeric <= 600 else false end
  ),
  constraint custom_ingredient_fermentable_flag check (
    kind <> 'fermentable' or jsonb_typeof(body -> 'fermentable') = 'boolean'
  ),
  constraint custom_ingredient_hop_alphaacidpercent_range check (
    kind <> 'hop' or case when jsonb_typeof(body -> 'alphaAcidPercent') = 'number' then (body ->> 'alphaAcidPercent')::numeric > 0 and (body ->> 'alphaAcidPercent')::numeric <= 30 else false end
  ),
  constraint custom_ingredient_yeast_attenuation_range check (
    kind <> 'yeast' or case when jsonb_typeof(body -> 'attenuation') = 'number' then (body ->> 'attenuation')::numeric > 0 and (body ->> 'attenuation')::numeric <= 1 else false end
  )
);

create index custom_ingredient_owner_id_idx on public.custom_ingredient (owner_id);

alter table public.custom_ingredient enable row level security;
revoke all on public.custom_ingredient from anon;
grant select, insert, update, delete on public.custom_ingredient to authenticated;

create policy owner_select on public.custom_ingredient for select to authenticated
  using (owner_id = (select auth.uid()));
create policy owner_insert on public.custom_ingredient for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy owner_update on public.custom_ingredient for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy owner_delete on public.custom_ingredient for delete to authenticated
  using (owner_id = (select auth.uid()));

create table public.style (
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
  constraint style_name_length check (char_length(name) between 1 and 100),
  constraint style_body_object check (jsonb_typeof(body) = 'object'),
  constraint style_schema_version_known check (schema_version = 1),
  constraint style_ogmin_range check (
    case when jsonb_typeof(body -> 'ogMin') = 'number' then (body ->> 'ogMin')::numeric >= 1 and (body ->> 'ogMin')::numeric <= 1.2 else false end
  ),
  constraint style_ogmax_range check (
    case when jsonb_typeof(body -> 'ogMax') = 'number' then (body ->> 'ogMax')::numeric >= 1 and (body ->> 'ogMax')::numeric <= 1.2 else false end
  ),
  constraint style_fgmin_range check (
    case when jsonb_typeof(body -> 'fgMin') = 'number' then (body ->> 'fgMin')::numeric >= 1 and (body ->> 'fgMin')::numeric <= 1.2 else false end
  ),
  constraint style_fgmax_range check (
    case when jsonb_typeof(body -> 'fgMax') = 'number' then (body ->> 'fgMax')::numeric >= 1 and (body ->> 'fgMax')::numeric <= 1.2 else false end
  ),
  constraint style_ibumin_range check (
    case when jsonb_typeof(body -> 'ibuMin') = 'number' then (body ->> 'ibuMin')::numeric >= 0 and (body ->> 'ibuMin')::numeric <= 150 else false end
  ),
  constraint style_ibumax_range check (
    case when jsonb_typeof(body -> 'ibuMax') = 'number' then (body ->> 'ibuMax')::numeric >= 0 and (body ->> 'ibuMax')::numeric <= 150 else false end
  ),
  constraint style_srmmin_range check (
    case when jsonb_typeof(body -> 'srmMin') = 'number' then (body ->> 'srmMin')::numeric >= 0 and (body ->> 'srmMin')::numeric <= 100 else false end
  ),
  constraint style_srmmax_range check (
    case when jsonb_typeof(body -> 'srmMax') = 'number' then (body ->> 'srmMax')::numeric >= 0 and (body ->> 'srmMax')::numeric <= 100 else false end
  ),
  constraint style_abvmin_range check (
    case when jsonb_typeof(body -> 'abvMin') = 'number' then (body ->> 'abvMin')::numeric >= 0 and (body ->> 'abvMin')::numeric <= 20 else false end
  ),
  constraint style_abvmax_range check (
    case when jsonb_typeof(body -> 'abvMax') = 'number' then (body ->> 'abvMax')::numeric >= 0 and (body ->> 'abvMax')::numeric <= 20 else false end
  ),
  constraint style_og_order check (
    case when jsonb_typeof(body -> 'ogMin') = 'number' and jsonb_typeof(body -> 'ogMax') = 'number'
      then (body ->> 'ogMax')::numeric >= (body ->> 'ogMin')::numeric
      else false end
  ),
  constraint style_fg_order check (
    case when jsonb_typeof(body -> 'fgMin') = 'number' and jsonb_typeof(body -> 'fgMax') = 'number'
      then (body ->> 'fgMax')::numeric >= (body ->> 'fgMin')::numeric
      else false end
  ),
  constraint style_ibu_order check (
    case when jsonb_typeof(body -> 'ibuMin') = 'number' and jsonb_typeof(body -> 'ibuMax') = 'number'
      then (body ->> 'ibuMax')::numeric >= (body ->> 'ibuMin')::numeric
      else false end
  ),
  constraint style_srm_order check (
    case when jsonb_typeof(body -> 'srmMin') = 'number' and jsonb_typeof(body -> 'srmMax') = 'number'
      then (body ->> 'srmMax')::numeric >= (body ->> 'srmMin')::numeric
      else false end
  ),
  constraint style_abv_order check (
    case when jsonb_typeof(body -> 'abvMin') = 'number' and jsonb_typeof(body -> 'abvMax') = 'number'
      then (body ->> 'abvMax')::numeric >= (body ->> 'abvMin')::numeric
      else false end
  )
);

create index style_owner_id_idx on public.style (owner_id);

alter table public.style enable row level security;
revoke all on public.style from anon;
grant select, insert, update, delete on public.style to authenticated;

create policy owner_select on public.style for select to authenticated
  using (owner_id = (select auth.uid()));
create policy owner_insert on public.style for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy owner_update on public.style for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy owner_delete on public.style for delete to authenticated
  using (owner_id = (select auth.uid()));
