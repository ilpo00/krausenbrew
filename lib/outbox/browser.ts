import { createClient } from "../supabase/browser";
import { Outbox } from "./outbox";
import { openDraftStore } from "./store";
import { supabaseTransport } from "./supabase-transport";

const outboxes = new Map<string, Outbox>();

export function getOutbox(userId: string): Outbox | null {
  const existing = outboxes.get(userId);
  if (existing) return existing;
  const supabase = createClient();
  if (!supabase) return null;
  const outbox = new Outbox({ ownerId: userId, store: openDraftStore(userId), transport: supabaseTransport(supabase) });
  outboxes.set(userId, outbox);
  const trigger = () => outbox.trigger();
  window.addEventListener("online", trigger);
  window.addEventListener("focus", trigger);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") outbox.trigger();
  });
  supabase.auth.onAuthStateChange((event, session) => {
    const userId = session?.user.id ?? null;
    setTimeout(() => outbox.handleAuth(event, userId), 0);
  });
  return outbox;
}
