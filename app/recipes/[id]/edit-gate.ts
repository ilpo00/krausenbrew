import { createCommitQueue } from "../../../lib/outbox/commit";
import type { RecipeBody } from "../../../lib/recipe/body";
import type { EditMode } from "./recipe-view";

export type GateDeps = { commit: (body: RecipeBody) => Promise<void>; release: () => Promise<void> };

export type EditGate = {
  bind(deps: GateDeps): void;
  open(body: RecipeBody): void;
  body(): RecipeBody | null;
  writable(): boolean;
  lock(): void;
  edit(update: (current: RecipeBody) => RecipeBody, mode: EditMode): RecipeBody | null;
  flush(): Promise<void>;
  hasPending(): boolean;
  yieldEdits(): Promise<void>;
};

export function createEditGate(): EditGate {
  let deps: GateDeps | null = null;
  const queue = createCommitQueue<RecipeBody>(async (next) => {
    await deps?.commit(next);
  });
  let current: RecipeBody | null = null;
  let writable = false;
  return {
    bind(next) {
      deps = next;
    },
    open(body) {
      current = body;
      writable = true;
    },
    body: () => current,
    writable: () => writable,
    lock() {
      writable = false;
    },
    edit(update, mode) {
      if (!writable || !current) return null;
      const next = update(current);
      if (next === current) return null;
      current = next;
      if (mode === "stage") queue.stage(next);
      else void queue.commit(next);
      return next;
    },
    flush: () => queue.flush(),
    hasPending: () => queue.hasPending(),
    async yieldEdits() {
      writable = false;
      try {
        await queue.flush();
      } finally {
        await deps?.release();
      }
    },
  };
}
