import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  BACKOFF_CAP_MS,
  JITTER,
  Outbox,
  REQUEST_TIMEOUT_MS,
  SYNC_DELAY_MS,
  SYNC_MAX_WAIT_MS,
  backoffDelay,
} from "./outbox";
import { openDraftStore } from "./store";
import {
  TransportError,
  type Draft,
  type DraftStore,
  type OutboxEvent,
  type SaveRequest,
  type SaveResponse,
  type Transport,
} from "./types";

const USER = "user-1";
const TABLE = "recipe";
const ID = "recipe-1";

type Handler = (request: SaveRequest, call: number) => Promise<SaveResponse> | SaveResponse;

async function until(check: () => boolean | Promise<boolean>): Promise<void> {
  for (let i = 0; i < 500; i++) {
    if (await check()) return;
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
  throw new Error("condition not met");
}

async function advance(ms: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms);
  await new Promise<void>((resolve) => setImmediate(resolve));
  await vi.advanceTimersByTimeAsync(0);
}

function setup(options: { user?: string | null; handler?: Handler; store?: DraftStore; random?: () => number; refresh?: () => Promise<boolean> } = {}) {
  const store = options.store ?? openDraftStore(USER, new IDBFactory());
  const requests: SaveRequest[] = [];
  const events: OutboxEvent[] = [];
  const handler: Handler = options.handler ?? ((request) => ({ status: "ok", version: request.expectedVersion + 1 }));
  const transport: Transport = {
    save: vi.fn(async (request: SaveRequest) => {
      requests.push(request);
      return handler(request, requests.length);
    }),
    sendEvents: vi.fn(async (batch: OutboxEvent[]) => {
      events.push(...batch.filter((event) => !events.some((seen) => seen.id === event.id)));
    }),
    refreshSession: vi.fn(options.refresh ?? (async () => true)),
    currentUserId: vi.fn(async () => (options.user === undefined ? USER : options.user)),
  };
  let counter = 0;
  const outbox = new Outbox({
    ownerId: USER,
    store,
    transport,
    uuid: () => `uuid-${++counter}`,
    random: options.random ?? (() => 0),
  });
  return { outbox, store, transport, requests, events };
}

const kinds = (events: OutboxEvent[]) => events.map((event) => event.kind);

const offline = () => {
  throw new TransportError("network");
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("local draft", () => {
  it("writes the draft before the status says saved on this computer", async () => {
    const base = openDraftStore(USER, new IDBFactory());
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const store: DraftStore = {
      ...base,
      put: async (draft) => {
        await gate;
        await base.put(draft);
      },
    };
    const { outbox } = setup({ store, handler: offline });
    await outbox.open(TABLE, ID, 1, { version: 1, body: { name: "a" } });
    const seen: string[] = [];
    outbox.subscribe(TABLE, ID, (status) => seen.push(status.status));
    const committing = outbox.commit(TABLE, ID, { name: "b" });
    await advance(SYNC_DELAY_MS * 3);
    expect(seen).toEqual([]);
    expect(await base.get(TABLE, ID)).toBeUndefined();
    release();
    await committing;
    expect(seen[0]).toBe("pending");
    expect((await base.get(TABLE, ID))?.body).toEqual({ name: "b" });
    await advance(SYNC_DELAY_MS);
    await until(() => seen.includes("local-only"));
    expect((await base.get(TABLE, ID))?.body).toEqual({ name: "b" });
  });

  it("keeps the draft record shape and removes it after a sync when local_seq has not moved", async () => {
    const { outbox, store, requests } = setup();
    await outbox.open(TABLE, ID, 1, { version: 3, body: { name: "a" } });
    await outbox.commit(TABLE, ID, { name: "b" });
    const draft = (await store.get(TABLE, ID)) as Draft;
    expect(draft).toMatchObject({
      table: TABLE,
      id: ID,
      owner_id: USER,
      base_version: 3,
      base_body: { name: "a" },
      body: { name: "b" },
      schema_version: 1,
      local_seq: 1,
      attempts: 0,
      last_error: null,
    });
    expect(typeof draft.dirty_since).toBe("number");
    await advance(SYNC_DELAY_MS);
    await until(() => outbox.status(TABLE, ID).status === "synced");
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({ expectedVersion: 3, body: { name: "b" }, overwriteReason: null });
    expect(await store.get(TABLE, ID)).toBeUndefined();
  });

  it("keeps the draft and syncs again when an edit lands during a save", async () => {
    let release: (value: SaveResponse) => void = () => undefined;
    const { outbox, store, requests } = setup({
      handler: (request, call) =>
        call === 1 ? new Promise<SaveResponse>((resolve) => (release = resolve)) : { status: "ok", version: request.expectedVersion + 1 },
    });
    await outbox.open(TABLE, ID, 1, { version: 1, body: { name: "a" } });
    await outbox.commit(TABLE, ID, { name: "b" });
    await advance(SYNC_DELAY_MS);
    await until(() => requests.length === 1);
    await outbox.commit(TABLE, ID, { name: "c" });
    release({ status: "ok", version: 2 });
    await advance(SYNC_DELAY_MS);
    await until(() => outbox.status(TABLE, ID).status === "synced");
    expect(requests[1]).toMatchObject({ expectedVersion: 2, body: { name: "c" } });
    expect(await store.get(TABLE, ID)).toBeUndefined();
  });

  it("opens a dirty draft over the server copy and never overwrites it with the server body", async () => {
    const first = setup();
    await first.outbox.open(TABLE, ID, 1, { version: 1, body: { name: "server" } });
    await first.outbox.commit(TABLE, ID, { name: "draft" });
    const second = setup({ store: first.store, handler: offline });
    const opened = await second.outbox.open(TABLE, ID, 1, { version: 2, body: { name: "newer server" } });
    expect(opened).toEqual({ body: { name: "draft" }, fromDraft: true });
    await advance(SYNC_DELAY_MS);
    await until(() => second.requests.length > 0);
    expect(second.requests[0]).toMatchObject({ expectedVersion: 1, body: { name: "draft" } });
  });

  it("opens the server copy when there is no draft, and nothing when there is neither", async () => {
    const { outbox } = setup();
    expect(await outbox.open(TABLE, ID, 1, { version: 2, body: { name: "server" } })).toEqual({
      body: { name: "server" },
      fromDraft: false,
    });
    expect(await outbox.open(TABLE, "other", 1, null)).toBeNull();
  });

  it("creates a document with expected_version 0", async () => {
    const { outbox, requests } = setup();
    await outbox.create(TABLE, "new-id", 1, { name: "fresh" });
    await advance(SYNC_DELAY_MS);
    await until(() => outbox.status(TABLE, "new-id").status === "synced");
    expect(requests[0]).toMatchObject({ id: "new-id", expectedVersion: 0, body: { name: "fresh" } });
  });
});

describe("sync timing", () => {
  it("syncs one second after the last commit", async () => {
    const { outbox, requests } = setup();
    await outbox.open(TABLE, ID, 1, { version: 1, body: { name: "a" } });
    await outbox.commit(TABLE, ID, { name: "b" });
    await advance(SYNC_DELAY_MS - 1);
    expect(requests).toHaveLength(0);
    await advance(1);
    await until(() => requests.length === 1);
  });

  it("syncs within five seconds of the first commit during continuous edits", async () => {
    const times: number[] = [];
    const { outbox } = setup({
      handler: (request) => {
        times.push(Date.now());
        return { status: "ok", version: request.expectedVersion + 1 };
      },
    });
    await outbox.open(TABLE, ID, 1, { version: 1, body: { name: "a" } });
    const start = Date.now();
    for (let i = 0; i < 20; i++) {
      await outbox.commit(TABLE, ID, { name: `edit ${i}` });
      await advance(400);
    }
    expect(times.length).toBeGreaterThanOrEqual(1);
    expect(times[0] - start).toBeGreaterThan(SYNC_DELAY_MS);
    expect(times[0] - start).toBeLessThanOrEqual(SYNC_MAX_WAIT_MS);
  });

  it("syncs immediately on the online trigger", async () => {
    const { outbox, requests } = setup();
    await outbox.open(TABLE, ID, 1, { version: 1, body: { name: "a" } });
    await outbox.commit(TABLE, ID, { name: "b" });
    outbox.trigger();
    await until(() => requests.length === 1);
  });
});

describe("offline retry", () => {
  it("backs off from 1 s doubling to a 60 s cap with bounded jitter", () => {
    const seen = [1, 2, 3, 4, 5, 6, 7, 8, 12].map((attempt) => ({
      low: backoffDelay(attempt, () => 0),
      high: backoffDelay(attempt, () => 1),
    }));
    expect(seen.map((s) => s.low)).toEqual([1000, 2000, 4000, 8000, 16000, 32000, 60000, 60000, 60000]);
    for (const s of seen) {
      expect(s.high).toBeLessThanOrEqual(BACKOFF_CAP_MS);
      expect(s.high).toBeLessThanOrEqual(s.low * (1 + JITTER) + 1e-9);
    }
  });

  it("retries on the schedule while offline, forever, then saves once when back online", async () => {
    let online = false;
    const { outbox, requests, store } = setup({
      handler: (request) => {
        if (!online) throw new TransportError("network");
        return { status: "ok", version: request.expectedVersion + 1 };
      },
    });
    await outbox.open(TABLE, ID, 1, { version: 1, body: { name: "a" } });
    await outbox.commit(TABLE, ID, { name: "b" });
    await advance(SYNC_DELAY_MS);
    await until(() => requests.length === 1);
    await until(() => outbox.status(TABLE, ID).status === "local-only");
    for (const [index, wait] of [1000, 2000, 4000, 8000, 16000, 32000, 60000, 60000].entries()) {
      await advance(wait - 1);
      expect(requests).toHaveLength(index + 1);
      await advance(1);
      await until(() => requests.length === index + 2);
    }
    expect(outbox.status(TABLE, ID).status).toBe("local-only");
    expect((await store.get(TABLE, ID))?.attempts).toBeGreaterThan(5);
    online = true;
    await advance(60_000);
    await until(() => outbox.status(TABLE, ID).status === "synced");
    expect(requests.at(-1)).toMatchObject({ body: { name: "b" } });
    expect(await store.get(TABLE, ID)).toBeUndefined();
  });

  it("counts a request that takes longer than 10 s as a failure and retries", async () => {
    const { outbox, requests } = setup({ handler: () => new Promise<SaveResponse>(() => undefined) });
    await outbox.open(TABLE, ID, 1, { version: 1, body: { name: "a" } });
    await outbox.commit(TABLE, ID, { name: "b" });
    await advance(SYNC_DELAY_MS);
    await until(() => requests.length === 1);
    await advance(REQUEST_TIMEOUT_MS);
    await until(() => outbox.status(TABLE, ID).status === "local-only");
  });

  it("retries a server error the same way", async () => {
    let calls = 0;
    const { outbox } = setup({
      handler: (request) => {
        if (++calls === 1) throw new TransportError("server", 503);
        return { status: "ok", version: request.expectedVersion + 1 };
      },
    });
    await outbox.open(TABLE, ID, 1, { version: 1, body: { name: "a" } });
    await outbox.commit(TABLE, ID, { name: "b" });
    await advance(SYNC_DELAY_MS);
    await until(() => outbox.status(TABLE, ID).status === "local-only");
    await advance(1200);
    await until(() => outbox.status(TABLE, ID).status === "synced");
  });
});

describe("error events", () => {
  it("emits one save_failed for a failing spell and one matching save_recovered", async () => {
    let online = false;
    const { outbox, events } = setup({
      handler: (request) => {
        if (!online) throw new TransportError("network");
        return { status: "ok", version: request.expectedVersion + 1 };
      },
    });
    await outbox.open(TABLE, ID, 1, { version: 1, body: { name: "a" } });
    await outbox.commit(TABLE, ID, { name: "b" });
    await advance(SYNC_DELAY_MS);
    for (const wait of [1200, 2400, 4800]) await advance(wait);
    await until(() => kinds(events).length === 1);
    expect(kinds(events)).toEqual(["save_failed"]);
    online = true;
    await advance(10_000);
    await until(() => kinds(events).length === 2);
    expect(kinds(events)).toEqual(["save_failed", "save_recovered"]);
    const [failed, recovered] = events;
    expect(failed.payload).toMatchObject({ reason_class: "network" });
    expect(recovered.payload.failure_id).toBe(failed.payload.failure_id);
    expect(new Set(events.map((event) => event.id)).size).toBe(2);
  });

  it("keeps events queued while the server is unreachable and sends them once", async () => {
    let reachable = false;
    const { outbox, transport, events } = setup({ handler: offline });
    vi.mocked(transport.sendEvents).mockImplementation(async (batch) => {
      if (!reachable) throw new TransportError("network");
      events.push(...batch);
    });
    await outbox.open(TABLE, ID, 1, { version: 1, body: { name: "a" } });
    await outbox.commit(TABLE, ID, { name: "b" });
    await advance(SYNC_DELAY_MS);
    await until(() => vi.mocked(transport.sendEvents).mock.calls.length > 0);
    expect(events).toHaveLength(0);
    reachable = true;
    outbox.trigger();
    await until(() => events.length === 1);
    outbox.trigger();
    await advance(10);
    expect(events).toHaveLength(1);
  });
});

describe("auth", () => {
  it("refreshes once on a 401 and retries the save", async () => {
    let calls = 0;
    const { outbox, transport, requests } = setup({
      handler: (request) => {
        if (++calls === 1) throw new TransportError("auth", 401);
        return { status: "ok", version: request.expectedVersion + 1 };
      },
    });
    await outbox.open(TABLE, ID, 1, { version: 1, body: { name: "a" } });
    await outbox.commit(TABLE, ID, { name: "b" });
    await advance(SYNC_DELAY_MS);
    await until(() => outbox.status(TABLE, ID).status === "synced");
    expect(transport.refreshSession).toHaveBeenCalledTimes(1);
    expect(requests).toHaveLength(2);
  });

  it("moves to auth-required when the refresh fails, retains drafts and keeps accepting edits", async () => {
    const { outbox, store, requests } = setup({
      handler: () => {
        throw new TransportError("auth", 401);
      },
      refresh: async () => false,
    });
    await outbox.open(TABLE, ID, 1, { version: 1, body: { name: "a" } });
    await outbox.commit(TABLE, ID, { name: "b" });
    await advance(SYNC_DELAY_MS);
    await until(() => outbox.status(TABLE, ID).status === "auth-required");
    await outbox.commit(TABLE, ID, { name: "c" });
    await outbox.commit(TABLE, ID, { name: "d" });
    await advance(SYNC_DELAY_MS * 5);
    expect(requests).toHaveLength(1);
    expect(outbox.status(TABLE, ID).status).toBe("auth-required");
    const draft = (await store.get(TABLE, ID)) as Draft;
    expect(draft.body).toEqual({ name: "d" });
    expect(draft.local_seq).toBe(3);
    expect(draft.base_version).toBe(1);
  });

  it("pushes the drafts after SIGNED_IN with the same user id", async () => {
    let signedIn = false;
    const { outbox, requests, store } = setup({
      handler: (request) => {
        if (!signedIn) throw new TransportError("auth", 401);
        return { status: "ok", version: request.expectedVersion + 1 };
      },
      refresh: async () => false,
    });
    await outbox.open(TABLE, ID, 1, { version: 1, body: { name: "a" } });
    await outbox.commit(TABLE, ID, { name: "b" });
    await advance(SYNC_DELAY_MS);
    await until(() => outbox.status(TABLE, ID).status === "auth-required");
    signedIn = true;
    outbox.handleAuth("SIGNED_IN", USER);
    await until(() => outbox.status(TABLE, ID).status === "synced");
    expect(requests.at(-1)).toMatchObject({ body: { name: "b" } });
    expect(await store.get(TABLE, ID)).toBeUndefined();
  });

  it("does not push the drafts after a sign-in by a different user id", async () => {
    const { outbox, requests } = setup({
      handler: () => {
        throw new TransportError("auth", 401);
      },
      refresh: async () => false,
    });
    await outbox.open(TABLE, ID, 1, { version: 1, body: { name: "a" } });
    await outbox.commit(TABLE, ID, { name: "b" });
    await advance(SYNC_DELAY_MS);
    await until(() => outbox.status(TABLE, ID).status === "auth-required");
    outbox.handleAuth("SIGNED_IN", "someone-else");
    outbox.handleAuth("TOKEN_REFRESHED", null);
    await advance(SYNC_DELAY_MS * 3);
    expect(requests).toHaveLength(1);
    expect(outbox.status(TABLE, ID).status).toBe("auth-required");
  });
});

describe("owner check", () => {
  it("never sends user A's draft under user B's session", async () => {
    const { outbox, requests, transport, events } = setup({ user: "user-2", refresh: async () => true });
    await outbox.create(TABLE, "new-id", 1, { name: "A's recipe" });
    await advance(SYNC_DELAY_MS);
    await until(() => outbox.status(TABLE, "new-id").status === "auth-required");
    outbox.trigger();
    outbox.handleAuth("SIGNED_IN", USER);
    await advance(SYNC_DELAY_MS * 3);
    expect(requests).toHaveLength(0);
    expect(transport.save).not.toHaveBeenCalled();
    expect(transport.sendEvents).not.toHaveBeenCalled();
    expect(events).toHaveLength(0);
  });

  it("does not send without a session", async () => {
    const { outbox, requests } = setup({ user: null, refresh: async () => false });
    await outbox.open(TABLE, ID, 1, { version: 1, body: { name: "a" } });
    await outbox.commit(TABLE, ID, { name: "b" });
    await advance(SYNC_DELAY_MS);
    await until(() => outbox.status(TABLE, ID).status === "auth-required");
    expect(requests).toHaveLength(0);
  });
});

describe("rejection and conflict", () => {
  it("keeps the draft and queues exactly one save_rejected when the server rejects", async () => {
    const { outbox, store, events } = setup({ handler: () => ({ status: "rejected", reason: "invalid_body" }) });
    await outbox.open(TABLE, ID, 1, { version: 1, body: { name: "a" } });
    await outbox.commit(TABLE, ID, { name: "b" });
    await advance(SYNC_DELAY_MS);
    await until(() => outbox.status(TABLE, ID).status === "rejected");
    expect(outbox.status(TABLE, ID).reason).toBe("invalid_body");
    expect((await store.get(TABLE, ID))?.body).toEqual({ name: "b" });
    await outbox.commit(TABLE, ID, { name: "c" });
    await advance(SYNC_DELAY_MS);
    await until(() => outbox.status(TABLE, ID).status === "rejected");
    await advance(60_000);
    expect(kinds(events)).toEqual(["save_rejected"]);
    expect(events[0].payload).toMatchObject({ reason: "invalid_body" });
    expect((await store.get(TABLE, ID))?.body).toEqual({ name: "c" });
  });

  it("answers a conflict with an overwrite request at the server version and logs save_conflict", async () => {
    const { outbox, requests, events } = setup({
      handler: (request, call) =>
        call === 1
          ? { status: "conflict", version: 7, serverBody: { name: "other device" } }
          : { status: "ok", version: request.expectedVersion + 1 },
    });
    await outbox.open(TABLE, ID, 1, { version: 2, body: { name: "a" } });
    await outbox.commit(TABLE, ID, { name: "mine" });
    await advance(SYNC_DELAY_MS);
    await until(() => outbox.status(TABLE, ID).status === "synced");
    expect(requests).toHaveLength(2);
    expect(requests[0]).toMatchObject({ expectedVersion: 2, overwriteReason: null });
    expect(requests[1]).toMatchObject({ expectedVersion: 7, overwriteReason: "conflict", body: { name: "mine" } });
    await until(() => kinds(events).includes("save_conflict"));
    expect(events.find((event) => event.kind === "save_conflict")?.payload).toMatchObject({ server_version: 7, local_version: 2 });
  });
});

describe("local store failure", () => {
  it("shows no-local-store, saves immediately against the server and emits local_store_failed once", async () => {
    const base = openDraftStore(USER, new IDBFactory());
    const store: DraftStore = {
      ...base,
      put: async () => {
        throw new DOMException("quota", "QuotaExceededError");
      },
    };
    const { outbox, requests, events } = setup({ store });
    await outbox.open(TABLE, ID, 1, { version: 1, body: { name: "a" } });
    const seen: string[] = [];
    outbox.subscribe(TABLE, ID, (status) => seen.push(status.status));
    await outbox.commit(TABLE, ID, { name: "b" });
    expect(seen).toContain("no-local-store");
    expect(outbox.status(TABLE, ID).localStoreFailed).toBe(true);
    await until(() => requests.length === 1);
    expect(requests[0]).toMatchObject({ body: { name: "b" } });
    await until(() => outbox.status(TABLE, ID).status === "synced");
    await outbox.commit(TABLE, ID, { name: "c" });
    expect(requests).toHaveLength(2);
    await until(() => events.length === 1);
    expect(events[0]).toMatchObject({ kind: "local_store_failed", payload: { error: "QuotaExceededError" } });
    expect(kinds(events)).toEqual(["local_store_failed"]);
  });

  it("treats a missing IndexedDB as a failed local store", async () => {
    const { outbox, requests } = setup({ store: openDraftStore(USER, undefined) });
    await outbox.open(TABLE, ID, 1, { version: 1, body: { name: "a" } });
    await outbox.commit(TABLE, ID, { name: "b" });
    await until(() => requests.length === 1);
    expect(outbox.status(TABLE, ID).localStoreFailed).toBe(true);
  });
});
