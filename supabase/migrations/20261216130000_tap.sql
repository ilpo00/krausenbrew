create table public.tap (
  owner_id uuid not null default auth.uid() references auth.users on delete cascade,
  slot smallint not null,
  batch_id uuid not null,
  updated_at timestamptz not null default now(),
  primary key (owner_id, slot),
  unique (owner_id, batch_id),
  foreign key (batch_id, owner_id) references public.batch (id, owner_id) on delete cascade,
  constraint tap_slot_known check (slot in (1, 2))
);

alter table public.tap enable row level security;
revoke all on public.tap from anon;
grant select, insert, update, delete on public.tap to authenticated;

create policy owner_select on public.tap for select to authenticated
  using (owner_id = (select auth.uid()));
create policy owner_insert on public.tap for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy owner_update on public.tap for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy owner_delete on public.tap for delete to authenticated
  using (owner_id = (select auth.uid()));

create function public.tap_require_finished()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if not exists (
    select 1 from public.batch
    where id = new.batch_id and owner_id = new.owner_id and status = 'done'
  ) then
    raise exception 'only a finished batch can go on tap' using errcode = '23514';
  end if;
  new.updated_at = now();
  return new;
end;
$$;

create trigger tap_require_finished before insert or update on public.tap
  for each row execute function public.tap_require_finished();
