create table public.recipe_generation (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  prompt text not null,
  reference_inputs jsonb not null default '[]'::jsonb,
  model text,
  provider text,
  input_tokens int not null default 0,
  output_tokens int not null default 0,
  cost_usd numeric not null default 0,
  intent jsonb,
  validation jsonb,
  retry_count int not null default 0,
  recipe_id uuid,
  foreign key (recipe_id, owner_id) references public.recipe (id, owner_id),
  constraint recipe_generation_prompt_length check (char_length(prompt) between 1 and 4000),
  constraint recipe_generation_reference_inputs_type check (jsonb_typeof(reference_inputs) in ('object', 'array')),
  constraint recipe_generation_reference_inputs_size check (octet_length(reference_inputs::text) <= 16384),
  constraint recipe_generation_model_length check (char_length(model) <= 100),
  constraint recipe_generation_provider_length check (char_length(provider) <= 100),
  constraint recipe_generation_input_tokens_nonnegative check (input_tokens >= 0),
  constraint recipe_generation_output_tokens_nonnegative check (output_tokens >= 0),
  constraint recipe_generation_cost_nonnegative check (cost_usd >= 0),
  constraint recipe_generation_intent_object check (jsonb_typeof(intent) = 'object'),
  constraint recipe_generation_intent_size check (octet_length(intent::text) <= 65536),
  constraint recipe_generation_validation_type check (jsonb_typeof(validation) in ('object', 'array')),
  constraint recipe_generation_validation_size check (octet_length(validation::text) <= 65536),
  constraint recipe_generation_retry_count_range check (retry_count between 0 and 1)
);

create index recipe_generation_owner_created_idx on public.recipe_generation (owner_id, created_at desc);

alter table public.recipe_generation enable row level security;
revoke all on public.recipe_generation from anon, authenticated;
grant select, insert on public.recipe_generation to authenticated;

create policy owner_select on public.recipe_generation for select to authenticated
  using (owner_id = (select auth.uid()));
create policy owner_insert on public.recipe_generation for insert to authenticated
  with check (owner_id = (select auth.uid()));

alter table public.client_event drop constraint client_event_kind_known;
alter table public.client_event add constraint client_event_kind_known check (
  kind in (
    'save_failed', 'save_recovered', 'save_conflict', 'save_rejected', 'local_store_failed', 'draft_stale', 'entry_session',
    'generation_requested', 'generation_saved', 'generation_discarded'
  )
);
