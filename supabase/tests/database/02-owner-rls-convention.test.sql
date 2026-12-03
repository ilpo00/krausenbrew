begin;
select plan(11);

insert into auth.users (id, instance_id, aud, role, email)
values
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a@example.com'),
  ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b@example.com');

create table public.owner_rls_probe (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users on delete cascade,
  label text
);
alter table public.owner_rls_probe enable row level security;
grant select, insert, update, delete on public.owner_rls_probe to authenticated;
create policy owner_select on public.owner_rls_probe for select to authenticated using (owner_id = (select auth.uid()));
create policy owner_insert on public.owner_rls_probe for insert to authenticated with check (owner_id = (select auth.uid()));
create policy owner_update on public.owner_rls_probe for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy owner_delete on public.owner_rls_probe for delete to authenticated using (owner_id = (select auth.uid()));

select * from tests.assert_owner_rls(
  'public.owner_rls_probe',
  '00000000-0000-0000-0000-00000000000a',
  '00000000-0000-0000-0000-00000000000b',
  'label',
  $$'brew'$$
);

select * from finish();
rollback;
