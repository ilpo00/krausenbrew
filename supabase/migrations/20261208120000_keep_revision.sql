alter table public.document_revision drop constraint document_revision_reason_known;
alter table public.document_revision add constraint document_revision_reason_known check (
  reason in ('checkpoint', 'conflict_overwritten', 'pre_delete', 'pre_upgrade', 'restore_replaced')
);

create function public.keep_revision(p_table text, p_id uuid, p_version bigint)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_row public.recipe;
begin
  if p_table <> 'recipe' then
    return jsonb_build_object('status', 'rejected', 'reason', 'unknown_table');
  end if;

  select * into v_row from public.recipe where id = p_id and deleted_at is null for update;
  if not found then
    return jsonb_build_object('status', 'rejected', 'reason', 'not_found');
  end if;
  if v_row.version <> p_version then
    return jsonb_build_object('status', 'rejected', 'reason', 'stale');
  end if;

  if false and not exists (
    select 1 from public.document_revision
    where subject_table = p_table and subject_id = p_id and version = p_version and reason = 'restore_replaced'
  ) then
    insert into public.document_revision (subject_table, subject_id, version, body, reason)
    values (p_table, p_id, v_row.version, v_row.body, 'restore_replaced');
  end if;

  return jsonb_build_object('status', 'ok', 'version', v_row.version);
end;
$$;

revoke all on function public.keep_revision(text, uuid, bigint) from public, anon;
grant execute on function public.keep_revision(text, uuid, bigint) to authenticated;
