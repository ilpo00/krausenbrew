import { createCommitQueue } from "./commit";

export type GateDeps<T> = { commit: (body: T) => Promise<void>; release: () => Promise<boolean> };

export type EditGate<T> = {
  bind(deps: GateDeps<T>): void;
  open(body: T): void;
  body(): T | null;
  writable(): boolean;
  lock(): void;
  edit(update: (current: T) => T, mode: "stage" | "now"): T | null;
  flush(): Promise<void>;
  hasPending(): boolean;
  yieldEdits(): Promise<boolean>;
  kept(): boolean;
};

export function createEditGate<T>(): EditGate<T> {
  let deps: GateDeps<T> | null = null;
  const queue = createCommitQueue<T>(async (next) => {
    await deps?.commit(next);
  });
  let current: T | null = null;
  let writable = false;
  let keptLast = false;
  const inflight = new Set<Promise<void>>();
  const settled = () => Promise.allSettled([...inflight]);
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
      else {
        const running = queue.commit(next).finally(() => inflight.delete(running));
        inflight.add(running);
      }
      return next;
    },
    async flush() {
      await queue.flush();
      await settled();
    },
    hasPending: () => queue.hasPending(),
    async yieldEdits() {
      writable = false;
      let released = true;
      try {
        await queue.flush();
        await settled();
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
