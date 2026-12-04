export const IDLE_MS = 300;

export type CommitQueue<T> = {
  stage(value: T): void;
  commit(value: T): Promise<void>;
  flush(): Promise<void>;
  hasPending(): boolean;
};

export function createCommitQueue<T>(commit: (value: T) => Promise<void> | void, idleMs = IDLE_MS): CommitQueue<T> {
  let pending: { value: T } | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  function clear() {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  }

  async function flush() {
    clear();
    if (!pending) return;
    const { value } = pending;
    pending = null;
    await commit(value);
  }

  return {
    stage(value) {
      pending = { value };
      clear();
      timer = setTimeout(() => void flush(), idleMs);
    },
    async commit(value) {
      clear();
      pending = null;
      await commit(value);
    },
    flush,
    hasPending: () => pending !== null,
  };
}

export function bindPageLifecycle(flush: () => void, onPageHide?: () => void): () => void {
  const onVisibility = () => {
    if (document.visibilityState === "hidden") flush();
  };
  document.addEventListener("visibilitychange", onVisibility);
  const onHide = () => {
    flush();
    onPageHide?.();
  };
  window.addEventListener("pagehide", onHide);
  return () => {
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("pagehide", onHide);
  };
}
