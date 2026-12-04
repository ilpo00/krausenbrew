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
  onYield?: () => Promise<void>;
};

export type DocLock = {
  readonly name: string;
  state(): LockState;
  subscribe(listener: (state: LockState) => void): () => void;
  requestHandover(): void;
  release(): void;
};

const HANDOVER = "handover";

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
  let state: LockState = "acquiring";
  let hold: (() => void) | null = null;
  let closed = false;
  let yielding = false;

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
      requestHandover: () => undefined,
      release: () => undefined,
    };
  }

  const channel = createChannel(name);

  function holdLock(): Promise<void> | void {
    if (closed) return;
    set("held");
    return new Promise<void>((resolve) => {
      hold = resolve;
    });
  }

  function waitInQueue() {
    void locks!.request(name, holdLock);
  }

  async function yieldLock() {
    if (state !== "held" || yielding) return;
    yielding = true;
    set("blocked");
    try {
      await options.onYield?.();
    } finally {
      hold?.();
      hold = null;
      yielding = false;
      if (!closed) waitInQueue();
    }
  }

  channel.onmessage = (event) => {
    if ((event.data as { type?: string } | null)?.type === HANDOVER) void yieldLock();
  };

  void locks.request(name, { ifAvailable: true }, (lock) => {
    if (lock === null) {
      set("blocked");
      waitInQueue();
      return;
    }
    return holdLock();
  });

  return {
    name,
    state: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    requestHandover() {
      if (state === "blocked") channel.postMessage({ type: HANDOVER });
    },
    release() {
      closed = true;
      listeners.clear();
      hold?.();
      hold = null;
      channel.onmessage = null;
      channel.close();
    },
  };
}
