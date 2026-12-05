create function public.delete_recipe(p_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_recipe public.recipe;
  v_batch public.batch;
  v_batches int := 0;
begin
  select * into v_recipe from public.recipe where id = p_id for update;
  if not found then
    return jsonb_build_object('status', 'rejected', 'reason', 'not_found');
  end if;
  if v_recipe.deleted_at is not null then
    return jsonb_build_object('status', 'ok', 'batches', 0);
  end if;

  insert into public.document_revision (subject_table, subject_id, version, body, reason)
  values ('recipe', p_id, v_recipe.version, v_recipe.body, 'pre_delete');
  update public.recipe
  set deleted_at = now(), updated_at = now(), version = version + 1
  where id = p_id;

  for v_batch in
    select * from public.batch where recipe_id = p_id and deleted_at is null order by id for update
  loop
    insert into public.document_revision (subject_table, subject_id, version, body, reason)
    values ('batch', v_batch.id, v_batch.version, v_batch.body, 'pre_delete');
    update public.batch
    set deleted_at = now(), updated_at = now(), version = version + 1
    where id = v_batch.id;
    v_batches := v_batches + 1;
  end loop;

  return jsonb_build_object('status', 'ok', 'batches', v_batches);
end;
$$;

revoke all on function public.delete_recipe(uuid) from public, anon;
grant execute on function public.delete_recipe(uuid) to authenticated;

create or replace function public.save_document(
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
  v_found boolean;
  v_cur_version bigint;
  v_cur_body jsonb;
  v_cur_schema int;
  v_cur_deleted timestamptz;
  v_recipe_deleted timestamptz;
  v_version bigint;
  v_has_recent boolean;
begin
  if p_table not in ('recipe', 'batch') then
    return jsonb_build_object('status', 'rejected', 'reason', 'unknown_table');
  end if;

  if p_table = 'recipe' then
    select version, body, schema_version, deleted_at into v_cur_version, v_cur_body, v_cur_schema, v_cur_deleted
    from public.recipe where id = p_id for update;
  else
    select version, body, schema_version, deleted_at into v_cur_version, v_cur_body, v_cur_schema, v_cur_deleted
    from public.batch where id = p_id for update;
  end if;
  v_found := found;

  if v_cur_deleted is not null then
    return jsonb_build_object('status', 'rejected', 'reason', 'deleted');
  end if;

  begin
    if not v_found then
      if p_expected_version <> 0 then
        return jsonb_build_object('status', 'rejected', 'reason', 'not_found');
      end if;
      v_version := 1;
      if p_table = 'recipe' then
        insert into public.recipe (id, version, schema_version, name, equipment_profile_id, style_id, body)
        values (
          p_id, v_version, p_schema_version, p_body ->> 'name',
          (p_body ->> 'equipmentProfileId')::uuid, (p_body ->> 'styleId')::uuid, p_body
        );
      else
        select deleted_at into v_recipe_deleted
        from public.recipe where id = (p_body ->> 'recipeId')::uuid for share;
        if v_recipe_deleted is not null then
          return jsonb_build_object('status', 'rejected', 'reason', 'deleted');
        end if;
        insert into public.batch (id, version, schema_version, recipe_id, status, brew_date, engine_version, body)
        values (
          p_id, v_version, p_schema_version, (p_body ->> 'recipeId')::uuid,
          coalesce(p_body ->> 'status', 'planned'), (p_body ->> 'brewDate')::date, p_body ->> 'engineVersion', p_body
        );
      end if;
    else
      if v_cur_body = p_body and v_cur_schema = p_schema_version then
        return jsonb_build_object('status', 'ok', 'version', v_cur_version);
      end if;
      if v_cur_version <> p_expected_version then
        if p_overwrite_reason is distinct from 'conflict' then
          return jsonb_build_object(
            'status', 'conflict', 'version', v_cur_version, 'server_body', v_cur_body
          );
        end if;
      end if;
      if p_overwrite_reason = 'conflict' then
        insert into public.document_revision (subject_table, subject_id, version, body, reason)
        values (p_table, p_id, v_cur_version, v_cur_body, 'conflict_overwritten');
      end if;
      v_version := v_cur_version + 1;
      if p_table = 'recipe' then
        update public.recipe
        set version = v_version,
            schema_version = p_schema_version,
            name = p_body ->> 'name',
            equipment_profile_id = (p_body ->> 'equipmentProfileId')::uuid,
            style_id = (p_body ->> 'styleId')::uuid,
            body = p_body,
            updated_at = now()
        where id = p_id;
      else
        update public.batch
        set version = v_version,
            schema_version = p_schema_version,
            status = coalesce(p_body ->> 'status', 'planned'),
            brew_date = (p_body ->> 'brewDate')::date,
            engine_version = p_body ->> 'engineVersion',
            body = p_body,
            updated_at = now()
        where id = p_id;
      end if;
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
    when check_violation or not_null_violation or invalid_text_representation
      or invalid_datetime_format or datetime_field_overflow then
      return jsonb_build_object('status', 'rejected', 'reason', 'invalid_body');
    when foreign_key_violation then
      return jsonb_build_object('status', 'rejected', 'reason', 'unknown_reference');
    when unique_violation then
      if p_table = 'recipe' then
        select version, body, schema_version, deleted_at into v_cur_version, v_cur_body, v_cur_schema, v_cur_deleted
        from public.recipe where id = p_id;
      else
        select version, body, schema_version, deleted_at into v_cur_version, v_cur_body, v_cur_schema, v_cur_deleted
        from public.batch where id = p_id;
      end if;
      if found then
        if v_cur_deleted is not null then
          return jsonb_build_object('status', 'rejected', 'reason', 'deleted');
        end if;
        if v_cur_body = p_body and v_cur_schema = p_schema_version then
          return jsonb_build_object('status', 'ok', 'version', v_cur_version);
        end if;
        return jsonb_build_object(
          'status', 'conflict', 'version', v_cur_version, 'server_body', v_cur_body
        );
      end if;
      return jsonb_build_object('status', 'rejected', 'reason', 'id_taken');
  end;

  return jsonb_build_object('status', 'ok', 'version', v_version);
end;
$$;

revoke all on function public.save_document(text, uuid, bigint, int, jsonb, text) from public, anon;
grant execute on function public.save_document(text, uuid, bigint, int, jsonb, text) to authenticated;
