import { createCommitQueue } from "../../../lib/outbox/commit";
import type { RecipeBody } from "../../../lib/recipe/body";
import type { EditMode } from "./recipe-view";

export type GateDeps = { commit: (body: RecipeBody) => Promise<void>; release: () => Promise<boolean> };

export type EditGate = {
  bind(deps: GateDeps): void;
  open(body: RecipeBody): void;
  body(): RecipeBody | null;
  writable(): boolean;
  lock(): void;
  edit(update: (current: RecipeBody) => RecipeBody, mode: EditMode): RecipeBody | null;
  flush(): Promise<void>;
  hasPending(): boolean;
  yieldEdits(): Promise<boolean>;
  kept(): boolean;
};

export function createEditGate(): EditGate {
  let deps: GateDeps | null = null;
  const writing = new Set<Promise<void>>();
  const queue = createCommitQueue<RecipeBody>(async (next) => {
    const write = deps?.commit(next);
    if (!write) return;
    writing.add(write);
    try {
      await write;
    } finally {
      writing.delete(write);
    }
  });
  let current: RecipeBody | null = null;
  let writable = false;
  let keptLast = false;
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
    async flush() {
      await queue.flush();
      await Promise.all(writing);
    },
    hasPending: () => queue.hasPending(),
    async yieldEdits() {
      writable = false;
      let released = true;
      try {
        await queue.flush();
      } finally {
        released = (await deps?.release()) ?? true;
      }
      keptLast = !released;
      if (!released) writable = true;
      return released;
    },
    kept() {
      const was = keptLast;
      keptLast = false;
      return was;
    },
  };
}
