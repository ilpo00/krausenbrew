import type { ChannelLike, LockGrant, LockManagerLike } from "./doc-lock";

type Callback = (lock: LockGrant | null) => Promise<void> | void;
type Waiter = { callback: Callback; resolve: (value: unknown) => void };

export function fakeLocks(releaseDelayMs = 0, settleBeforeFree = false): LockManagerLike & { held(name: string): boolean } {
  const holders = new Set<string>();
  const queues = new Map<string, Waiter[]>();

  async function run(name: string, waiter: Waiter) {
    holders.add(name);
    let result: unknown;
    try {
      result = await waiter.callback({ name });
    } finally {
      if (settleBeforeFree) waiter.resolve(result);
      await new Promise((resolve) => setTimeout(resolve, releaseDelayMs));
      holders.delete(name);
      if (!settleBeforeFree) waiter.resolve(result);
      const next = queues.get(name)?.shift();
      if (next) void run(name, next);
    }
  }

  return {
    held: (name) => holders.has(name),
    request(name: string, second: unknown, third?: Callback): Promise<unknown> {
      const options = typeof second === "function" ? {} : (second as { ifAvailable?: boolean });
      const callback = (typeof second === "function" ? second : third) as Callback;
      return new Promise((resolve) => {
        setTimeout(() => {
          const waiter = { callback, resolve };
          if (!holders.has(name)) return void run(name, waiter);
          if (options.ifAvailable) return resolve(callback(null));
          queues.set(name, [...(queues.get(name) ?? []), waiter]);
        }, 0);
      });
    },
  } as LockManagerLike & { held(name: string): boolean };
}

export function fakeChannels() {
  const open = new Map<string, Set<FakeChannel>>();
  class FakeChannel implements ChannelLike {
    onmessage: ((event: { data: unknown }) => void) | null = null;
    constructor(private readonly name: string) {
      open.set(name, (open.get(name) ?? new Set()).add(this));
    }
    postMessage(message: unknown) {
      for (const other of open.get(this.name) ?? []) {
        if (other !== this) setTimeout(() => other.onmessage?.({ data: message }), 0);
      }
    }
    close() {
      open.get(this.name)?.delete(this);
    }
  }
  return (name: string): ChannelLike => new FakeChannel(name);
}

export async function settle(): Promise<void> {
  for (let i = 0; i < 5; i++) await new Promise<void>((resolve) => setTimeout(resolve, 0));
}
