export type LockState = "acquiring" | "held" | "blocked" | "unsupported";

export type LockGrant = unknown;

export type LockManagerLike = {
  request(name: string, options: { ifAvailable: true }, callback: (lock: LockGrant | null) => Promise<void> | void): Promise<unknown>;
  request(name: string, callback: (lock: LockGrant | null) => Promise<void> | void): Promise<unknown>;
};

export type ChannelLike = {
  postMessage(message: unknown): void;
  onmessage: ((event: { data: unknown }) => void) | null;
  close(): void;
};

export type DocLockOptions = {
  locks?: LockManagerLike | null;
  createChannel?: ((name: string) => ChannelLike) | null;
  onYield?: () => Promise<boolean | void>;
};

export type DocLock = {
  readonly name: string;
  state(): LockState;
  subscribe(listener: (state: LockState) => void): () => void;
  onOtherHeld(listener: () => void): () => void;
  onRefused(listener: () => void): () => void;
  requestHandover(): void;
  release(): void;
};

const HANDOVER = "handover";
const HELD = "held";
const REFUSED = "refused";
const PING = "ping";
const HERE = "here";

const closing = new Map<string, number>();
const deferred = new Set<() => void>();
const freedAt = new Map<string, number>();
const FREEING_MS = 100;
const RETRY_MS = 30;
export const BLOCKED_GRACE_MS = 1500;

export const isWritable = (state: LockState) => state === "held" || state === "unsupported";

export const lockName = (table: string, id: string) => `doc:${table}:${id}`;

function defaultLocks(): LockManagerLike | null {
  return typeof navigator !== "undefined" && navigator.locks ? (navigator.locks as unknown as LockManagerLike) : null;
}

function defaultChannel(): ((name: string) => ChannelLike) | null {
  return typeof BroadcastChannel === "undefined" ? null : (name) => new BroadcastChannel(name) as unknown as ChannelLike;
}

export function createDocLock(table: string, id: string, options: DocLockOptions = {}): DocLock {
  const name = lockName(table, id);
  const locks = options.locks === undefined ? defaultLocks() : options.locks;
  const createChannel = options.createChannel === undefined ? defaultChannel() : options.createChannel;
  const listeners = new Set<(state: LockState) => void>();
  const holderListeners = new Set<() => void>();
  const refusedListeners = new Set<() => void>();
  let state: LockState = "acquiring";
  let hold: (() => void) | null = null;
  let closed = false;
  let yielding = false;
  let counted = false;
  let firstRequestPending = true;
  let heldSince = 0;
  let graceTimer: ReturnType<typeof setTimeout> | null = null;
  let leaving = false;

  function set(next: LockState) {
    if (state === next) return;
    state = next;
    for (const listener of [...listeners]) listener(next);
  }

  if (!locks || !createChannel) {
    state = "unsupported";
    return {
      name,
      state: () => state,
      subscribe(listener) {
        queueMicrotask(() => listener("unsupported"));
        return () => undefined;
      },
      onOtherHeld: () => () => undefined,
      onRefused: () => () => undefined,
      requestHandover: () => undefined,
      release: () => undefined,
    };
  }

  const channel = createChannel(name);

  function clearGrace() {
    if (graceTimer) clearTimeout(graceTimer);
    graceTimer = null;
  }

  function block() {
    clearGrace();
    if (!closed && state === "acquiring") set("blocked");
  }

  const hasWindow = typeof window !== "undefined" && typeof window.addEventListener === "function";
  const onPageHide = () => {
    leaving = true;
  };
  const onPageShow = () => {
    leaving = false;
  };
  if (hasWindow) {
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("pageshow", onPageShow);
  }

  function count() {
    if (counted) return;
    counted = true;
    closing.set(name, (closing.get(name) ?? 0) + 1);
  }

  function uncount() {
    if (!counted) return;
    counted = false;
    freedAt.set(name, Date.now());
    const left = (closing.get(name) ?? 1) - 1;
    if (left > 0) {
      closing.set(name, left);
      return;
    }
    closing.delete(name);
    setTimeout(() => {
      for (const check of [...deferred]) check();
    }, 0);
  }

  function holdLock(): Promise<void> | void {
    if (closed) return;
    heldSince = Date.now();
    clearGrace();
    set("held");
    channel.postMessage({ type: HELD });
    return new Promise<void>((resolve) => {
      hold = resolve;
    });
  }

  function waitInQueue() {
    void locks!.request(name, holdLock).finally(uncount);
  }

  async function yieldLock() {
    if (state !== "held" || yielding) return;
    yielding = true;
    set("blocked");
    let kept = false;
    try {
      kept = (await options.onYield?.()) === false;
    } finally {
      yielding = false;
      if (kept && !closed) {
        set("held");
        channel.postMessage({ type: REFUSED });
      } else {
        hold?.();
        hold = null;
        if (closed) channel.close();
        else waitInQueue();
      }
    }
  }

  channel.onmessage = (event) => {
    const data = event.data as { type?: string; at?: number } | null;
    const type = data?.type;
    if (type === PING && state === "held" && !leaving) channel.postMessage({ type: HERE });
    else if (type === HERE && state === "acquiring" && graceTimer) block();
    if (type === PING || type === HERE) return;
    if (type === HANDOVER && (data?.at ?? 0) > heldSince) void yieldLock();
    else if (type === HELD && state === "blocked") for (const listener of [...holderListeners]) listener();
    else if (type === REFUSED && state === "blocked") for (const listener of [...refusedListeners]) listener();
  };

  function tryAcquire() {
    void locks!
      .request(name, { ifAvailable: true }, (lock) => {
        firstRequestPending = false;
        if (lock !== null) return holdLock();
        if (closed) return;
        const retry = () => {
          deferred.delete(retry);
          if (!closed) {
            firstRequestPending = true;
            tryAcquire();
          }
        };
        if (closing.has(name)) {
          deferred.add(retry);
          return;
        }
        if (Date.now() - (freedAt.get(name) ?? 0) < FREEING_MS) {
          setTimeout(retry, RETRY_MS);
          return;
        }
        waitInQueue();
        graceTimer = setTimeout(block, BLOCKED_GRACE_MS);
        channel.postMessage({ type: PING });
      })
      .finally(uncount);
  }

  tryAcquire();

  return {
    name,
    state: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    onRefused(listener) {
      refusedListeners.add(listener);
      return () => refusedListeners.delete(listener);
    },
    onOtherHeld(listener) {
      holderListeners.add(listener);
      return () => holderListeners.delete(listener);
    },
    requestHandover() {
      if (state === "blocked") channel.postMessage({ type: HANDOVER, at: Date.now() });
    },
    release() {
      if (closed) return;
      closed = true;
      clearGrace();
      if (hasWindow) {
        window.removeEventListener("pagehide", onPageHide);
        window.removeEventListener("pageshow", onPageShow);
      }
      listeners.clear();
      holderListeners.clear();
      refusedListeners.clear();
      channel.onmessage = null;
      if (yielding) return;
      if (state === "held") {
        count();
        void (async () => {
          try {
            await options.onYield?.();
          } catch {
            // the lock is released regardless
          } finally {
            hold?.();
            hold = null;
            channel.close();
          }
        })();
        return;
      }
      if (state === "acquiring" && firstRequestPending) count();
      hold?.();
      hold = null;
      channel.close();
    },
  };
}
