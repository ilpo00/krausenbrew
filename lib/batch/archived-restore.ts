import { createDocLock, isWritable, type DocLock, type LockState } from "../outbox/doc-lock";
import { getOutbox } from "../outbox/browser";
import type { Outbox } from "../outbox/outbox";
import { SCHEMA_VERSION, TABLE, validateBatchBody, type BatchBody } from "./body";
import { restoreBatch } from "./status";

export type RestoreTarget = { id: string; version: number; body: BatchBody };

export type RestoreDeps = {
  createLock: (id: string) => Pick<DocLock, "state" | "subscribe" | "release">;
  outbox: () => Pick<Outbox, "open" | "commit" | "release"> | null;
  announcement: string;
};

export type RestoreView = {
  restored: ReadonlySet<string>;
  pending: ReadonlySet<string>;
  blocked: ReadonlySet<string>;
  failed: ReadonlySet<string>;
  announcement: string;
  focusHeading: boolean;
};

const settled = (state: LockState) => state !== "acquiring";

function acquired(lock: ReturnType<RestoreDeps["createLock"]>): Promise<LockState> {
  return new Promise((resolve) => {
    if (settled(lock.state())) return resolve(lock.state());
    const unsubscribe = lock.subscribe((state) => {
      if (!settled(state)) return;
      unsubscribe();
      resolve(state);
    });
  });
}

export function createRestoreController(deps: RestoreDeps) {
  let view: RestoreView = {
    restored: new Set(),
    pending: new Set(),
    blocked: new Set(),
    failed: new Set(),
    announcement: "",
    focusHeading: false,
  };
  const listeners = new Set<() => void>();
  const update = (patch: Partial<RestoreView>) => {
    view = { ...view, ...patch };
    for (const listener of [...listeners]) listener();
  };
  const without = (set: ReadonlySet<string>, id: string) => new Set([...set].filter((other) => other !== id));
  const plus = (set: ReadonlySet<string>, id: string) => new Set([...set, id]);

  async function write(target: RestoreTarget): Promise<boolean> {
    const outbox = deps.outbox();
    if (!outbox) return false;
    const opened = await outbox.open(TABLE, target.id, SCHEMA_VERSION, { version: target.version, body: target.body });
    if (!opened || !validateBatchBody(opened.body)) return false;
    await outbox.commit(TABLE, target.id, restoreBatch(opened.body));
    await outbox.release(TABLE, target.id);
    return true;
  }

  return {
    getView: () => view,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    clearFocus: () => update({ focusHeading: false }),
    async restore(target: RestoreTarget) {
      const id = target.id;
      if (view.pending.has(id) || view.restored.has(id)) return;
      update({ pending: plus(view.pending, id), blocked: without(view.blocked, id), failed: without(view.failed, id) });
      const lock = deps.createLock(id);
      try {
        const state = await acquired(lock);
        if (!isWritable(state)) {
          update({ pending: without(view.pending, id), blocked: plus(view.blocked, id) });
          return;
        }
        const done = await write(target);
        update(
          done
            ? { pending: without(view.pending, id), restored: plus(view.restored, id), announcement: deps.announcement, focusHeading: true }
            : { pending: without(view.pending, id), failed: plus(view.failed, id) },
        );
      } catch {
        update({ pending: without(view.pending, id), failed: plus(view.failed, id) });
      } finally {
        lock.release();
      }
    },
  };
}

export function browserRestoreDeps(userId: string, announcement: string): RestoreDeps {
  return { createLock: (id) => createDocLock(TABLE, id), outbox: () => getOutbox(userId), announcement };
}
