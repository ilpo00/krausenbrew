alter table public.client_event drop constraint client_event_kind_known;
alter table public.client_event add constraint client_event_kind_known check (
  kind in (
    'save_failed', 'save_recovered', 'save_conflict', 'save_rejected', 'local_store_failed', 'draft_stale', 'entry_session',
    'generation_requested', 'generation_saved', 'generation_discarded', 'starter_copied', 'home_continue', 'ingredient_started'
  )
);
