create table public.recipe (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references auth.users on delete cascade,
  version bigint not null default 1,
  schema_version int not null default 1,
  name text not null,
  equipment_profile_id uuid,
  style_id uuid,
  body jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (id, owner_id),
  foreign key (equipment_profile_id, owner_id) references public.equipment_profile (id, owner_id),
  foreign key (style_id, owner_id) references public.style (id, owner_id),
  constraint recipe_name_length check (char_length(name) between 1 and 100),
  constraint recipe_body_object check (jsonb_typeof(body) = 'object'),
  constraint recipe_body_size check (octet_length(body::text) <= 262144),
  constraint recipe_schema_version_known check (schema_version = 1)
);

create index recipe_owner_id_idx on public.recipe (owner_id);
create index recipe_equipment_profile_idx on public.recipe (equipment_profile_id, owner_id);
create index recipe_style_idx on public.recipe (style_id, owner_id);

alter table public.recipe enable row level security;
revoke all on public.recipe from anon;
grant select, insert, update, delete on public.recipe to authenticated;

create policy owner_select on public.recipe for select to authenticated
  using (owner_id = (select auth.uid()));
create policy owner_insert on public.recipe for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy owner_update on public.recipe for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy owner_delete on public.recipe for delete to authenticated
  using (owner_id = (select auth.uid()));

create table public.document_revision (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users on delete cascade,
  subject_table text not null,
  subject_id uuid not null,
  version bigint not null,
  body jsonb not null,
  reason text not null,
  created_at timestamptz not null default now(),
  constraint document_revision_reason_known check (
    reason in ('checkpoint', 'conflict_overwritten', 'pre_delete', 'pre_upgrade')
  )
);

create index document_revision_subject_idx on public.document_revision (owner_id, subject_table, subject_id, created_at desc);

alter table public.document_revision enable row level security;
revoke all on public.document_revision from anon, authenticated;
grant select, insert on public.document_revision to authenticated;

create policy owner_select on public.document_revision for select to authenticated
  using (owner_id = (select auth.uid()));
create policy owner_insert on public.document_revision for insert to authenticated
  with check (owner_id = (select auth.uid()));

create table public.client_event (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references auth.users on delete cascade,
  kind text not null,
  subject_table text,
  subject_id uuid,
  payload jsonb not null default '{}'::jsonb,
  occurred_at timestamptz not null,
  received_at timestamptz not null default now(),
  constraint client_event_kind_known check (
    kind in ('save_failed', 'save_recovered', 'save_conflict', 'save_rejected', 'local_store_failed', 'draft_stale', 'entry_session')
  ),
  constraint client_event_payload_object check (jsonb_typeof(payload) = 'object'),
  constraint client_event_payload_size check (octet_length(payload::text) <= 8192)
);

create index client_event_owner_id_idx on public.client_event (owner_id, kind);

alter table public.client_event enable row level security;
revoke all on public.client_event from anon, authenticated;
grant select, insert on public.client_event to authenticated;

create policy owner_select on public.client_event for select to authenticated
  using (owner_id = (select auth.uid()));
create policy owner_insert on public.client_event for insert to authenticated
  with check (owner_id = (select auth.uid()));

create view public.pilot_s3 with (security_invoker = true) as
select e.owner_id, e.id, e.kind, e.subject_table, e.subject_id, e.payload, e.occurred_at
from public.client_event e
where e.kind in ('save_rejected', 'local_store_failed')
  or (
    e.kind = 'save_failed'
    and not exists (
      select 1
      from public.client_event r
      where r.owner_id = e.owner_id
        and r.kind = 'save_recovered'
        and r.payload ->> 'failure_id' = e.payload ->> 'failure_id'
    )
  );

revoke all on public.pilot_s3 from anon, authenticated;
grant select on public.pilot_s3 to authenticated;

create function public.save_document(
  p_table text,
  p_id uuid,
  p_expected_version bigint,
  p_schema_version int,
  p_body jsonb,
  p_overwrite_reason text default null
)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_row public.recipe;
  v_version bigint;
  v_has_recent boolean;
begin
  if p_table <> 'recipe' then
    return jsonb_build_object('status', 'rejected', 'reason', 'unknown_table');
  end if;

  select * into v_row from public.recipe where id = p_id for update;

  begin
    if not found then
      if p_expected_version <> 0 then
        return jsonb_build_object('status', 'rejected', 'reason', 'not_found');
      end if;
      v_version := 1;
      insert into public.recipe (id, version, schema_version, name, equipment_profile_id, style_id, body)
      values (
        p_id, v_version, p_schema_version, p_body ->> 'name',
        (p_body ->> 'equipmentProfileId')::uuid, (p_body ->> 'styleId')::uuid, p_body
      );
    else
      if v_row.body = p_body and v_row.schema_version = p_schema_version then
        return jsonb_build_object('status', 'ok', 'version', v_row.version);
      end if;
      if v_row.version <> p_expected_version then
        if p_overwrite_reason is distinct from 'conflict' then
          return jsonb_build_object(
            'status', 'conflict', 'version', v_row.version, 'server_body', v_row.body
          );
        end if;
      end if;
      if p_overwrite_reason = 'conflict' then
        insert into public.document_revision (subject_table, subject_id, version, body, reason)
        values (p_table, p_id, v_row.version, v_row.body, 'conflict_overwritten');
      end if;
      v_version := v_row.version + 1;
      update public.recipe
      set version = v_version,
          schema_version = p_schema_version,
          name = p_body ->> 'name',
          equipment_profile_id = (p_body ->> 'equipmentProfileId')::uuid,
          style_id = (p_body ->> 'styleId')::uuid,
          body = p_body,
          updated_at = now()
      where id = p_id;
    end if;

    select exists (
      select 1 from public.document_revision
      where subject_table = p_table and subject_id = p_id and reason = 'checkpoint'
        and created_at > now() - interval '10 minutes'
    ) into v_has_recent;
    if not v_has_recent then
      insert into public.document_revision (subject_table, subject_id, version, body, reason)
      values (p_table, p_id, v_version, p_body, 'checkpoint');
    end if;
  exception
    when check_violation or not_null_violation or invalid_text_representation then
      return jsonb_build_object('status', 'rejected', 'reason', 'invalid_body');
    when foreign_key_violation then
      return jsonb_build_object('status', 'rejected', 'reason', 'unknown_reference');
    when unique_violation then
      select * into v_row from public.recipe where id = p_id;
      if found then
        if v_row.body = p_body and v_row.schema_version = p_schema_version then
          return jsonb_build_object('status', 'ok', 'version', v_row.version);
        end if;
        return jsonb_build_object(
          'status', 'conflict', 'version', v_row.version, 'server_body', v_row.body
        );
      end if;
      return jsonb_build_object('status', 'rejected', 'reason', 'id_taken');
  end;

  return jsonb_build_object('status', 'ok', 'version', v_version);
end;
$$;

revoke all on function public.save_document(text, uuid, bigint, int, jsonb, text) from public, anon;
grant execute on function public.save_document(text, uuid, bigint, int, jsonb, text) to authenticated;
