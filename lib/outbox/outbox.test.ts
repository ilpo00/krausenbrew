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
  type InsertRequest,
  type KeepRequest,
  type KeepResponse,
  type InsertResponse,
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

type RowHandler = (request: InsertRequest, call: number) => Promise<InsertResponse> | InsertResponse;

function setup(
  options: {
    user?: string | null;
    handler?: Handler;
    rowHandler?: RowHandler;
    keepHandler?: (request: KeepRequest) => Promise<KeepResponse> | KeepResponse;
    store?: DraftStore;
    random?: () => number;
    refresh?: () => Promise<boolean>;
  } = {},
) {
  const store = options.store ?? openDraftStore(USER, new IDBFactory());
  const requests: SaveRequest[] = [];
  const events: OutboxEvent[] = [];
  const inserts: InsertRequest[] = [];
  const keeps: KeepRequest[] = [];
  const calls: string[] = [];
  const stored = new Map<string, Record<string, unknown>>();
  const handler: Handler = options.handler ?? ((request) => ({ status: "ok", version: request.expectedVersion + 1 }));
  const transport: Transport = {
    save: vi.fn(async (request: SaveRequest) => {
      requests.push(request);
      calls.push("save");
      return handler(request, requests.length);
    }),
    sendEvents: vi.fn(async (batch: OutboxEvent[]) => {
      events.push(...batch.filter((event) => !events.some((seen) => seen.id === event.id)));
    }),
    insertRow: vi.fn(async (request: InsertRequest) => {
      inserts.push(request);
      const response = await (options.rowHandler ?? (() => ({ status: "ok" as const })))(request, inserts.length);
      if (response.status === "ok" && !stored.has(request.id)) stored.set(request.id, request.row);
      return response;
    }),
    keepRevision: vi.fn(async (request: KeepRequest) => {
      keeps.push(request);
      calls.push("keep");
      return (options.keepHandler ?? (() => ({ status: "ok" as const })))(request);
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
  return { outbox, store, transport, requests, events, inserts, stored, keeps, calls };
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

  it("moves a clean open document to a newer server row and saves on top of it", async () => {
    const { outbox, requests } = setup();
    await outbox.open(TABLE, ID, 1, { version: 1, body: { name: "old" } });
    expect(await outbox.open(TABLE, ID, 1, { version: 3, body: { name: "newer" } })).toEqual({ body: { name: "newer" }, fromDraft: false });
    await outbox.commit(TABLE, ID, { name: "mine" });
    expect((await outbox.peekDraft(TABLE, ID))?.baseVersion).toBe(3);
    await outbox.send(TABLE, ID);
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({ expectedVersion: 3, overwriteReason: null, body: { name: "mine" } });
  });

  it("keeps the open document when it has an unsent edit or the server row is not newer", async () => {
    const { outbox } = setup();
    await outbox.open(TABLE, ID, 1, { version: 2, body: { name: "a" } });
    for (const version of [1, 2]) {
      expect(await outbox.open(TABLE, ID, 1, { version, body: { name: "other" } })).toEqual({ body: { name: "a" }, fromDraft: false });
      expect(await outbox.peekDraft(TABLE, ID)).toEqual({ baseVersion: 2, body: { name: "a" }, dirty: false });
    }
    await outbox.commit(TABLE, ID, { name: "unsent" });
    expect(await outbox.open(TABLE, ID, 1, { version: 5, body: { name: "newer" } })).toEqual({ body: { name: "unsent" }, fromDraft: true });
    expect(await outbox.peekDraft(TABLE, ID)).toEqual({ baseVersion: 2, body: { name: "unsent" }, dirty: true });
  });

  it("creates a document with expected_version 0", async () => {
    const { outbox, requests } = setup();
    await outbox.create(TABLE, "new-id", 1, { name: "fresh" });
    await advance(SYNC_DELAY_MS);
    await until(() => outbox.status(TABLE, "new-id").status === "synced");
    expect(requests[0]).toMatchObject({ id: "new-id", expectedVersion: 0, body: { name: "fresh" } });
  });
});

describe("peekDraft", () => {
  function watched(base: DraftStore) {
    const writes: string[] = [];
    const log =
      <A extends unknown[]>(name: string, write: (...args: A) => Promise<void>) =>
      async (...args: A) => {
        writes.push(name);
        await write(...args);
      };
    const store: DraftStore = {
      ...base,
      put: log("put", base.put),
      remove: log("remove", base.remove),
      putSession: log("putSession", base.putSession),
      removeSession: log("removeSession", base.removeSession),
      putEvent: log("putEvent", base.putEvent),
      removeEvents: log("removeEvents", base.removeEvents),
      putRow: log("putRow", base.putRow),
      removeRow: log("removeRow", base.removeRow),
    };
    return { store, writes };
  }

  async function storedDraft() {
    const first = setup({ handler: offline });
    await first.outbox.open(TABLE, ID, 1, { version: 2, body: { name: "server" } });
    await first.outbox.commit(TABLE, ID, { name: "draft" });
    return first.store;
  }

  it("returns the stored draft as dirty when no document is in memory, and sends or writes nothing", async () => {
    const { store, writes } = watched(await storedDraft());
    const { outbox, transport, events } = setup({ store });
    expect(await outbox.peekDraft(TABLE, ID)).toEqual({ baseVersion: 2, body: { name: "draft" }, dirty: true });
    await advance(SYNC_DELAY_MS * 3);
    expect(transport.save).not.toHaveBeenCalled();
    expect(transport.sendEvents).not.toHaveBeenCalled();
    expect(events).toHaveLength(0);
    expect(writes).toEqual([]);
    expect(outbox.status(TABLE, ID).status).toBe("synced");
  });

  it("returns the open document's base version, body and dirty flag", async () => {
    const { store, writes } = watched(openDraftStore(USER, new IDBFactory()));
    const { outbox, transport } = setup({ store, handler: offline });
    await outbox.open(TABLE, ID, 1, { version: 2, body: { name: "server" } });
    expect(await outbox.peekDraft(TABLE, ID)).toEqual({ baseVersion: 2, body: { name: "server" }, dirty: false });
    await outbox.commit(TABLE, ID, { name: "edited" });
    const written = writes.length;
    const saves = vi.mocked(transport.save).mock.calls.length;
    expect(await outbox.peekDraft(TABLE, ID)).toEqual({ baseVersion: 2, body: { name: "edited" }, dirty: true });
    expect(writes).toHaveLength(written);
    expect(vi.mocked(transport.save).mock.calls.length).toBe(saves);
  });

  it("returns null with no draft, another owner's draft, a throwing store or a discarded document", async () => {
    const empty = setup();
    expect(await empty.outbox.peekDraft(TABLE, ID)).toBeNull();

    const other = await storedDraft();
    const draft = (await other.get(TABLE, ID)) as Draft;
    await other.put({ ...draft, owner_id: "user-2" });
    const { store, writes } = watched(other);
    const foreign = setup({ store });
    expect(await foreign.outbox.peekDraft(TABLE, ID)).toBeNull();
    expect(writes).toEqual([]);
    expect(foreign.transport.save).not.toHaveBeenCalled();

    const broken = setup({
      store: {
        ...openDraftStore(USER, new IDBFactory()),
        get: async () => {
          throw new Error("store failed");
        },
      },
    });
    expect(await broken.outbox.peekDraft(TABLE, ID)).toBeNull();

    const gone = setup({ store: await storedDraft() });
    await gone.outbox.discard(TABLE, ID);
    expect(await gone.outbox.peekDraft(TABLE, ID)).toBeNull();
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

describe("commit during a successful save", () => {
  it("stays pending and keeps the newer draft when a commit lands while the old draft is removed", async () => {
    const base = openDraftStore(USER, new IDBFactory());
    let release: () => void = () => {};
    let removeCalls = 0;
    let removed = false;
    const store: DraftStore = {
      ...base,
      remove: async (table, id) => {
        if (++removeCalls === 1) {
          await new Promise<void>((resolve) => {
            release = resolve;
          });
        }
        await base.remove(table, id);
        removed = true;
      },
    };
    const { outbox, requests } = setup({ store });
    await outbox.open(TABLE, ID, 1, { version: 1, body: { name: "a" } });
    await outbox.commit(TABLE, ID, { name: "b" });
    await advance(SYNC_DELAY_MS);
    await until(() => removeCalls === 1);
    await outbox.commit(TABLE, ID, { name: "c" });
    release();
    await until(() => removed);
    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(outbox.status(TABLE, ID).status).toBe("pending");
    expect((await base.get(TABLE, ID))?.body).toEqual({ name: "c" });
    await advance(SYNC_DELAY_MS);
    await until(() => requests.length === 2);
    expect(requests[1]).toMatchObject({ body: { name: "c" } });
    await until(() => outbox.status(TABLE, ID).status === "synced");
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

describe("recordEvent", () => {
  it("stores and sends one event with a null subject", async () => {
    const { outbox, events } = setup();
    await outbox.recordEvent("generation_requested", null, {});
    await until(() => events.length === 1);
    expect(events).toEqual([
      expect.objectContaining({ kind: "generation_requested", subject_table: null, subject_id: null, payload: {} }),
    ]);
  });

  it("sends the subject it is given", async () => {
    const { outbox, events } = setup();
    await outbox.recordEvent("generation_saved", { table: TABLE, id: ID });
    await until(() => events.length === 1);
    expect(events[0]).toMatchObject({ kind: "generation_saved", subject_table: TABLE, subject_id: ID, payload: {} });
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

describe("conflict state", () => {
  const serverBody = { name: "other device" };
  const conflictOnce: Handler = (request, call) =>
    call === 1 ? { status: "conflict", version: 7, serverBody } : { status: "ok", version: request.expectedVersion + 1 };

  it("keeps the overwritten server version after the overwrite save, signals subscribers and clears on dismiss", async () => {
    const { outbox } = setup({ handler: conflictOnce });
    await outbox.open(TABLE, ID, 1, { version: 2, body: { name: "a" } });
    const seen: unknown[] = [];
    outbox.subscribe(TABLE, ID, () => seen.push(outbox.conflict(TABLE, ID)));
    await outbox.commit(TABLE, ID, { name: "mine" });
    expect(outbox.conflict(TABLE, ID)).toBeNull();
    await advance(SYNC_DELAY_MS);
    await until(() => outbox.status(TABLE, ID).status === "synced");
    expect(outbox.conflict(TABLE, ID)).toEqual({ body: serverBody, version: 7 });
    expect(seen.at(-1)).toEqual({ body: serverBody, version: 7 });
    outbox.dismissConflict(TABLE, ID);
    expect(outbox.conflict(TABLE, ID)).toBeNull();
    expect(seen.at(-1)).toBeNull();
  });

  it("is null after a plain ok save", async () => {
    const { outbox } = setup({ handler: (request) => ({ status: "ok", version: request.expectedVersion + 1 }) });
    await outbox.open(TABLE, ID, 1, { version: 2, body: { name: "a" } });
    await outbox.commit(TABLE, ID, { name: "mine" });
    await advance(SYNC_DELAY_MS);
    await until(() => outbox.status(TABLE, ID).status === "synced");
    expect(outbox.conflict(TABLE, ID)).toBeNull();
  });

  it("is null when the overwrite save fails", async () => {
    const { outbox } = setup({
      handler: (_request, call) => (call === 1 ? { status: "conflict", version: 7, serverBody } : { status: "rejected", reason: "invalid_body" }),
    });
    await outbox.open(TABLE, ID, 1, { version: 2, body: { name: "a" } });
    await outbox.commit(TABLE, ID, { name: "mine" });
    await advance(SYNC_DELAY_MS);
    await until(() => outbox.status(TABLE, ID).status === "rejected");
    expect(outbox.conflict(TABLE, ID)).toBeNull();
  });
});

describe("keep", () => {
  it("syncs a pending edit first, then keeps the synced version", async () => {
    const { outbox, keeps, calls } = setup();
    await outbox.open(TABLE, ID, 1, { version: 2, body: { name: "a" } });
    await outbox.commit(TABLE, ID, { name: "mine" });
    await expect(outbox.keep(TABLE, ID)).resolves.toBe(true);
    expect(calls).toEqual(["save", "keep"]);
    expect(keeps).toEqual([{ table: TABLE, id: ID, version: 3 }]);
  });

  it("keeps the opened version when nothing is pending", async () => {
    const { outbox, keeps } = setup();
    await outbox.open(TABLE, ID, 1, { version: 5, body: { name: "a" } });
    await expect(outbox.keep(TABLE, ID)).resolves.toBe(true);
    expect(keeps).toEqual([{ table: TABLE, id: ID, version: 5 }]);
  });

  it("is false when the server rejects or the edit cannot be sent, and sends no keep when unsynced", async () => {
    const rejected = setup({ keepHandler: () => ({ status: "rejected", reason: "stale" }) });
    await rejected.outbox.open(TABLE, ID, 1, { version: 5, body: { name: "a" } });
    await expect(rejected.outbox.keep(TABLE, ID)).resolves.toBe(false);

    const down = setup({ handler: offline });
    await down.outbox.open(TABLE, ID, 1, { version: 5, body: { name: "a" } });
    await down.outbox.commit(TABLE, ID, { name: "mine" });
    await expect(down.outbox.keep(TABLE, ID)).resolves.toBe(false);
    expect(down.keeps).toEqual([]);
    expect(await down.store.get(TABLE, ID)).toBeDefined();
  });

  it("is false for a document that is not open", async () => {
    await expect(setup().outbox.keep(TABLE, ID)).resolves.toBe(false);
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

describe("insert_row", () => {
  const TABLE_ROWS = "reading";
  const row = { batch_id: "b1", gravity_sg: 1.05 };
  const sent = (outbox: Outbox, id: string) => outbox.openRows(TABLE_ROWS).then((rows) => rows.some((entry) => entry.id === id));

  it("sends a queued row once and removes it from the store after the acknowledgement", async () => {
    const { outbox, store, inserts, stored } = setup();
    await outbox.insertRow(TABLE_ROWS, "r1", row);
    await until(() => stored.has("r1"));
    expect(inserts).toEqual([{ table: TABLE_ROWS, id: "r1", row }]);
    await until(async () => (await store.listRows(TABLE_ROWS)).length === 0);
    expect(await sent(outbox, "r1")).toBe(false);
  });

  it("keeps a row while the transport fails and sends it once when it recovers", async () => {
    let failing = true;
    const { outbox, store, inserts, stored } = setup({
      rowHandler: () => {
        if (failing) throw new TransportError("network");
        return { status: "ok" };
      },
    });
    const seen: string[] = [];
    outbox.subscribeRows(TABLE_ROWS, (id, status) => seen.push(`${id}:${status.status}`));
    await outbox.insertRow(TABLE_ROWS, "r1", row);
    await until(() => seen.includes("r1:local-only"));
    expect(stored.size).toBe(0);
    expect(await store.listRows(TABLE_ROWS)).toHaveLength(1);
    expect((await store.listRows(TABLE_ROWS))[0]).toMatchObject({ id: "r1", attempts: 1, last_error: "network", rejected: false });

    failing = false;
    await advance(backoffDelay(1, () => 0));
    await until(() => stored.has("r1"));
    expect(inserts).toHaveLength(2);
    expect(seen.at(-1)).toBe("r1:synced");
    await until(async () => (await store.listRows(TABLE_ROWS)).length === 0);
  });

  it("backs off between attempts with the document backoff", async () => {
    const { outbox, inserts } = setup({ rowHandler: offline });
    await outbox.insertRow(TABLE_ROWS, "r1", row);
    await until(() => inserts.length === 1);
    await advance(backoffDelay(1, () => 0) - 1);
    expect(inserts).toHaveLength(1);
    await advance(1);
    await until(() => inserts.length === 2);
    await advance(backoffDelay(2, () => 0) - 1);
    expect(inserts).toHaveLength(2);
    await advance(1);
    await until(() => inserts.length === 3);
  });

  it("does not create a second row when the same id is re-sent after a lost acknowledgement", async () => {
    let lost = true;
    const { outbox, inserts, stored } = setup({
      rowHandler: (request, call) => {
        if (lost && call === 1) {
          lost = false;
          throw new TransportError("timeout");
        }
        return { status: "ok" };
      },
    });
    await outbox.insertRow(TABLE_ROWS, "r1", row);
    await until(() => inserts.length === 1);
    await advance(backoffDelay(1, () => 0));
    await until(() => inserts.length === 2);
    expect(inserts.map((request) => request.id)).toEqual(["r1", "r1"]);
    expect([...stored.keys()]).toEqual(["r1"]);
  });

  it("sends rows left in the store by a previous instance after a reload", async () => {
    const store = openDraftStore(USER, new IDBFactory());
    const first = setup({ store, rowHandler: offline });
    await first.outbox.insertRow(TABLE_ROWS, "r1", row);
    await until(() => first.inserts.length === 1);

    const second = setup({ store });
    const views = await second.outbox.openRows(TABLE_ROWS);
    expect(views.map((view) => view.id)).toEqual(["r1"]);
    await until(() => second.stored.has("r1"));
    expect(second.stored.get("r1")).toEqual(row);
  });

  it("does not send rows when the session belongs to another user, and sends them once it is back", async () => {
    let user: string | null = "someone-else";
    const store = openDraftStore(USER, new IDBFactory());
    const { outbox, transport, stored } = setup({ store });
    vi.mocked(transport.currentUserId).mockImplementation(async () => user);
    await outbox.insertRow(TABLE_ROWS, "r1", row);
    await advance(SYNC_MAX_WAIT_MS);
    expect(transport.insertRow).not.toHaveBeenCalled();
    expect((await outbox.openRows(TABLE_ROWS))[0].status.status).toBe("auth-required");
    expect(await store.listRows(TABLE_ROWS)).toHaveLength(1);

    user = USER;
    outbox.handleAuth("SIGNED_IN", USER);
    await until(() => stored.has("r1"));
  });

  it("ignores stored rows that belong to another owner", async () => {
    const store = openDraftStore(USER, new IDBFactory());
    await store.putRow({ table: TABLE_ROWS, id: "r9", owner_id: "other", row, queued_at: 0, attempts: 0, last_error: null, rejected: false, after: null });
    const { outbox, transport } = setup({ store });
    expect(await outbox.openRows(TABLE_ROWS)).toEqual([]);
    await advance(SYNC_MAX_WAIT_MS);
    expect(transport.insertRow).not.toHaveBeenCalled();
  });

  it("refreshes the session after an auth failure and retries once", async () => {
    let calls = 0;
    const { outbox, transport, stored } = setup({
      rowHandler: () => {
        calls += 1;
        if (calls === 1) throw new TransportError("auth", 401);
        return { status: "ok" };
      },
    });
    await outbox.insertRow(TABLE_ROWS, "r1", row);
    await until(() => stored.has("r1"));
    expect(transport.refreshSession).toHaveBeenCalledTimes(1);
  });

  it("flushes pending rows on trigger", async () => {
    let failing = true;
    const { outbox, stored } = setup({
      rowHandler: () => {
        if (failing) throw new TransportError("network");
        return { status: "ok" };
      },
    });
    const seen: string[] = [];
    outbox.subscribeRows(TABLE_ROWS, (_id, status) => seen.push(status.status));
    await outbox.insertRow(TABLE_ROWS, "r1", row);
    await until(() => seen.includes("local-only"));
    failing = false;
    outbox.trigger();
    await until(() => stored.has("r1"));
  });

  it("marks a rejected row, keeps it, and does not retry it", async () => {
    const { outbox, store, inserts } = setup({ rowHandler: () => ({ status: "rejected", reason: "new row violates check" }) });
    const seen: string[] = [];
    outbox.subscribeRows(TABLE_ROWS, (id, status) => seen.push(`${id}:${status.status}:${status.reason}`));
    await outbox.insertRow(TABLE_ROWS, "r1", row);
    await until(() => seen.length > 0);
    expect(seen.at(-1)).toBe("r1:rejected:new row violates check");
    await advance(BACKOFF_CAP_MS * 2);
    outbox.trigger();
    await advance(SYNC_MAX_WAIT_MS);
    expect(inserts).toHaveLength(1);
    expect(await store.listRows(TABLE_ROWS)).toMatchObject([{ id: "r1", rejected: true, last_error: "new row violates check" }]);

    const reopened = setup({ store });
    const views = await reopened.outbox.openRows(TABLE_ROWS);
    expect(views[0].status).toMatchObject({ status: "rejected", reason: "new row violates check" });
    await advance(SYNC_MAX_WAIT_MS);
    expect(reopened.inserts).toHaveLength(0);

    await reopened.outbox.discardRow(TABLE_ROWS, "r1");
    expect(await store.listRows(TABLE_ROWS)).toEqual([]);
  });

  it("never rejects a row for a missing parent: it keeps retrying at the capped backoff", async () => {
    const { outbox, inserts } = setup({
      rowHandler: () => {
        throw new TransportError("server", 409);
      },
    });
    const seen: string[] = [];
    outbox.subscribeRows(TABLE_ROWS, (_id, status) => seen.push(status.status));
    await outbox.insertRow(TABLE_ROWS, "r1", row);
    await until(() => seen.length === 1);
    for (let i = 0; i < 30; i++) await advance(BACKOFF_CAP_MS);
    expect(inserts.length).toBeGreaterThan(12);
    expect(seen.every((status) => status === "local-only")).toBe(true);
  });

  describe("after a parent document", () => {
    const PARENT = { table: TABLE, id: ID };

    it("holds the row while the parent save keeps failing, then sends both in order, across a reload", async () => {
      const store = openDraftStore(USER, new IDBFactory());
      const order: string[] = [];
      const first = setup({
        store,
        handler: () => {
          throw new TransportError("server", 503);
        },
      });
      await first.outbox.create(TABLE, ID, 1, { name: "a" });
      await first.outbox.insertRow(TABLE_ROWS, "r1", row, PARENT);
      for (let i = 0; i < 12; i++) await advance(BACKOFF_CAP_MS);
      expect(first.requests.length).toBeGreaterThan(8);
      expect(first.inserts).toHaveLength(0);
      expect((await store.listRows(TABLE_ROWS))[0]).toMatchObject({ id: "r1", rejected: false, after: PARENT });

      const second = setup({
        store,
        handler: (request) => {
          order.push("parent");
          return { status: "ok", version: request.expectedVersion + 1 };
        },
        rowHandler: () => {
          order.push("row");
          return { status: "ok" };
        },
      });
      await second.outbox.open(TABLE, ID, 1, null);
      await advance(0);
      const views = await second.outbox.openRows(TABLE_ROWS);
      expect(views.map((view) => view.status.status)).toEqual(["pending"]);
      await until(() => second.stored.has("r1"));
      expect(order).toEqual(["parent", "row"]);
    });

    it("sends the row when the parent syncs, not before", async () => {
      let release: (value: SaveResponse) => void = () => undefined;
      const { outbox, inserts } = setup({
        handler: () => new Promise<SaveResponse>((resolve) => (release = resolve)),
      });
      await outbox.create(TABLE, ID, 1, { name: "a" });
      await outbox.insertRow(TABLE_ROWS, "r1", row, PARENT);
      await advance(SYNC_DELAY_MS * 2);
      expect(inserts).toHaveLength(0);
      release({ status: "ok", version: 1 });
      await until(() => inserts.length === 1);
    });

    it("keeps the row when the parent save is rejected", async () => {
      const { outbox, inserts } = setup({ handler: () => ({ status: "rejected", reason: "invalid_body" }) });
      await outbox.create(TABLE, ID, 1, { name: "a" });
      await outbox.insertRow(TABLE_ROWS, "r1", row, PARENT);
      await advance(SYNC_DELAY_MS * 3);
      expect(inserts).toHaveLength(0);
      expect((await outbox.openRows(TABLE_ROWS))[0].status.status).toBe("pending");
    });
  });

  it("sends a row again after a conflict once the server accepts it", async () => {
    let ready = false;
    const { outbox, stored } = setup({
      rowHandler: () => {
        if (!ready) throw new TransportError("server", 409);
        return { status: "ok" };
      },
    });
    await outbox.insertRow(TABLE_ROWS, "r1", row);
    await until(() => outbox.openRows(TABLE_ROWS).then((views) => views[0]?.status.status === "local-only"));
    ready = true;
    await advance(backoffDelay(1, () => 0));
    await until(() => stored.has("r1"));
  });

  it("keeps the row in memory and sends it when the local store fails", async () => {
    const base = openDraftStore(USER, new IDBFactory());
    const store: DraftStore = {
      ...base,
      putRow: async () => {
        throw new Error("quota");
      },
    };
    const { outbox, stored } = setup({ store });
    await outbox.insertRow(TABLE_ROWS, "r1", row);
    await until(() => stored.has("r1"));
  });

  it("keeps existing drafts and events when the database is upgraded from version 1", async () => {
    const factory = new IDBFactory();
    await new Promise<void>((resolve, reject) => {
      const request = factory.open(`krausenbrew-drafts-${USER}`, 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore("drafts");
        request.result.createObjectStore("events", { keyPath: "id" });
      };
      request.onsuccess = () => {
        const transaction = request.result.transaction(["drafts", "events"], "readwrite");
        transaction.objectStore("drafts").put({ table: TABLE, id: ID, body: { name: "old" } }, `${TABLE}:${ID}`);
        transaction.objectStore("events").put({ id: "e1", kind: "save_failed" });
        transaction.oncomplete = () => {
          request.result.close();
          resolve();
        };
        transaction.onerror = () => reject(transaction.error);
      };
    });
    const store = openDraftStore(USER, factory);
    expect(await store.get(TABLE, ID)).toMatchObject({ body: { name: "old" } });
    expect((await store.listEvents()).map((event) => event.id)).toEqual(["e1"]);
    expect(await store.listRows(TABLE_ROWS)).toEqual([]);
  });
});

describe("status stays pending until the server acknowledges", () => {
  function held() {
    const releases: Array<(response: SaveResponse) => void> = [];
    const handler: Handler = () => new Promise<SaveResponse>((resolve) => releases.push(resolve));
    return { handler, releases };
  }
  const ok = (version: number): SaveResponse => ({ status: "ok", version });

  it("is pending after commit, before and during the save, and synced only after it resolves", async () => {
    const { handler, releases } = held();
    const { outbox, requests } = setup({ handler });
    await outbox.open(TABLE, ID, 1, { version: 1, body: { name: "a" } });
    await outbox.commit(TABLE, ID, { name: "b" });
    expect(outbox.status(TABLE, ID).status).toBe("pending");
    await advance(SYNC_DELAY_MS - 1);
    expect(requests).toHaveLength(0);
    expect(outbox.status(TABLE, ID).status).toBe("pending");
    await advance(1);
    await until(() => requests.length === 1);
    expect(outbox.status(TABLE, ID).status).toBe("pending");
    releases[0](ok(2));
    await until(() => outbox.status(TABLE, ID).status === "synced");
  });

  it("stays pending after an older save resolves while a newer commit waits, then syncs", async () => {
    const { handler, releases } = held();
    const { outbox, requests } = setup({ handler });
    await outbox.open(TABLE, ID, 1, { version: 1, body: { name: "a" } });
    await outbox.commit(TABLE, ID, { name: "b" });
    await advance(SYNC_DELAY_MS);
    await until(() => requests.length === 1);
    await outbox.commit(TABLE, ID, { name: "c" });
    releases[0](ok(2));
    await until(() => outbox.status(TABLE, ID).status === "pending" && releases.length === 1);
    expect(outbox.status(TABLE, ID).status).toBe("pending");
    await advance(SYNC_DELAY_MS);
    await until(() => requests.length === 2);
    expect(requests[1].body).toEqual({ name: "c" });
    expect(outbox.status(TABLE, ID).status).toBe("pending");
    releases[1](ok(3));
    await until(() => outbox.status(TABLE, ID).status === "synced");
  });

  it("keeps pending when a second commit lands while the first save is in flight", async () => {
    const { handler, releases } = held();
    const seen: string[] = [];
    const { outbox, requests } = setup({ handler });
    await outbox.open(TABLE, ID, 1, { version: 1, body: { name: "a" } });
    outbox.subscribe(TABLE, ID, (status) => seen.push(status.status));
    await outbox.commit(TABLE, ID, { name: "b" });
    await advance(SYNC_DELAY_MS);
    await until(() => requests.length === 1);
    await outbox.commit(TABLE, ID, { name: "c" });
    releases[0](ok(2));
    await advance(SYNC_DELAY_MS);
    await until(() => requests.length === 2);
    releases[1](ok(3));
    await until(() => outbox.status(TABLE, ID).status === "synced");
    expect(seen.filter((status) => status === "synced")).toHaveLength(1);
    expect(seen.lastIndexOf("synced")).toBe(seen.length - 1);
  });
});

describe("release", () => {
  it("syncs a committed edit at once, forgets the document and leaves no draft", async () => {
    const { outbox, store, requests } = setup();
    await outbox.open(TABLE, ID, 1, { version: 1, body: { name: "a" } });
    await outbox.commit(TABLE, ID, { name: "b" });
    await outbox.release(TABLE, ID);
    expect(requests.map((request) => request.body)).toEqual([{ name: "b" }]);
    expect(await store.get(TABLE, ID)).toBeUndefined();
    await advance(SYNC_DELAY_MS * 3);
    expect(requests).toHaveLength(1);
    const reopened = await outbox.open(TABLE, ID, 1, { version: 2, body: { name: "c" } });
    expect(reopened).toEqual({ body: { name: "c" }, fromDraft: false });
  });

  it("waits for a save already in flight and does not send a second one", async () => {
    const releases: Array<(response: SaveResponse) => void> = [];
    const handler: Handler = () => new Promise<SaveResponse>((resolve) => releases.push(resolve));
    const { outbox, requests } = setup({ handler });
    await outbox.open(TABLE, ID, 1, { version: 1, body: { name: "a" } });
    await outbox.commit(TABLE, ID, { name: "b" });
    await advance(SYNC_DELAY_MS);
    await until(() => requests.length === 1);
    let done = false;
    const releasing = outbox.release(TABLE, ID).then(() => (done = true));
    await advance(10);
    expect(done).toBe(false);
    releases[0]({ status: "ok", version: 2 });
    await releasing;
    expect(requests).toHaveLength(1);
  });

  it("leaves the draft for the next opener when the save fails", async () => {
    const { outbox, store } = setup({ handler: offline });
    await outbox.open(TABLE, ID, 1, { version: 1, body: { name: "a" } });
    await outbox.commit(TABLE, ID, { name: "b" });
    await outbox.release(TABLE, ID);
    expect((await store.get(TABLE, ID))?.body).toEqual({ name: "b" });
    await advance(60_000);
    const reopened = await outbox.open(TABLE, ID, 1, { version: 1, body: { name: "a" } });
    expect(reopened).toEqual({ body: { name: "b" }, fromDraft: true });
  });

  it("leaves the draft and sends nothing when the save was rejected", async () => {
    const { outbox, store, requests } = setup({ handler: () => ({ status: "rejected", reason: "bad" }) });
    await outbox.open(TABLE, ID, 1, { version: 1, body: { name: "a" } });
    await outbox.commit(TABLE, ID, { name: "b" });
    await advance(SYNC_DELAY_MS);
    await until(() => outbox.status(TABLE, ID).status === "rejected");
    const sent = requests.length;
    expect(await outbox.release(TABLE, ID)).toBe(true);
    expect(requests).toHaveLength(sent);
    expect((await store.get(TABLE, ID))?.body).toEqual({ name: "b" });
    const reopened = await outbox.open(TABLE, ID, 1, { version: 1, body: { name: "a" } });
    expect(reopened).toEqual({ body: { name: "b" }, fromDraft: true });
  });

  it("leaves the draft and sends nothing when sign-in is needed", async () => {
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
    const sent = requests.length;
    expect(await outbox.release(TABLE, ID)).toBe(true);
    expect(requests).toHaveLength(sent);
    expect((await store.get(TABLE, ID))?.body).toEqual({ name: "b" });
  });

  it("keeps a dirty document that has no stored draft and says so", async () => {
    const base = openDraftStore(USER, new IDBFactory());
    const store: DraftStore = {
      ...base,
      put: async () => {
        throw new Error("quota");
      },
    };
    const { outbox } = setup({ store, handler: offline });
    await outbox.open(TABLE, ID, 1, { version: 1, body: { name: "a" } });
    await outbox.commit(TABLE, ID, { name: "typed" });
    expect(outbox.status(TABLE, ID).localStoreFailed).toBe(true);
    expect(await outbox.release(TABLE, ID)).toBe(false);
    expect(outbox.status(TABLE, ID).localStoreFailed).toBe(true);
    const reopened = await outbox.open(TABLE, ID, 1, { version: 1, body: { name: "a" } });
    expect(reopened).toEqual({ body: { name: "typed" }, fromDraft: true });
  });

  it("still releases a document with no stored draft once the server has it", async () => {
    const base = openDraftStore(USER, new IDBFactory());
    const store: DraftStore = {
      ...base,
      put: async () => {
        throw new Error("quota");
      },
    };
    const { outbox, requests } = setup({ store });
    await outbox.open(TABLE, ID, 1, { version: 1, body: { name: "a" } });
    await outbox.commit(TABLE, ID, { name: "typed" });
    expect(await outbox.release(TABLE, ID)).toBe(true);
    expect(requests.map((request) => request.body)).toEqual([{ name: "typed" }]);
  });
});

describe("deleted document", () => {
  const deleted: SaveResponse = { status: "rejected", reason: "deleted" };
  const SERVER = { version: 1, body: { name: "a" } };
  const ROW = { batch_id: ID, gravity_sg: 1.05 };

  const held = () => {
    const releases: Array<{ resolve: (response: SaveResponse) => void; reject: (error: Error) => void }> = [];
    const handler: Handler = () => new Promise<SaveResponse>((resolve, reject) => releases.push({ resolve, reject }));
    return { handler, releases };
  };

  async function settleFor(outbox: Outbox) {
    await advance(BACKOFF_CAP_MS * 2);
    outbox.trigger();
    outbox.handleAuth("SIGNED_IN", USER);
    await advance(BACKOFF_CAP_MS * 2);
  }

  async function refused() {
    const context = setup({ handler: () => deleted });
    const { outbox } = context;
    await outbox.open(TABLE, ID, 1, SERVER);
    const seen: Array<[string, string | null]> = [];
    outbox.subscribe(TABLE, ID, (status) => seen.push([status.status, status.reason]));
    await outbox.commit(TABLE, ID, { name: "b" });
    await advance(SYNC_DELAY_MS);
    await until(() => seen.at(-1)?.[0] === "rejected");
    return { ...context, seen };
  }

  it("removes the draft of a save answered with deleted and never sends it again", async () => {
    const { outbox, store, requests } = await refused();
    expect(await store.get(TABLE, ID)).toBeUndefined();
    await settleFor(outbox);
    expect(requests).toHaveLength(1);
    expect(await store.get(TABLE, ID)).toBeUndefined();
  });

  it("tells subscribers rejected/deleted and logs no save_rejected", async () => {
    const { outbox, events, store, seen } = await refused();
    expect(seen.at(-1)).toEqual(["rejected", "deleted"]);
    expect(outbox.status(TABLE, ID)).toEqual({ status: "rejected", reason: "deleted", localStoreFailed: false });
    await settleFor(outbox);
    expect(kinds(events)).not.toContain("save_rejected");
    expect(kinds((await store.listEvents()) as OutboxEvent[])).not.toContain("save_rejected");
  });

  it("then ignores commit and create, and opens nothing with or without a server row", async () => {
    const { outbox, store, requests, seen } = await refused();
    const count = seen.length;
    await expect(outbox.commit(TABLE, ID, { name: "c" })).resolves.toBeUndefined();
    await expect(outbox.create(TABLE, ID, 1, { name: "c" })).resolves.toBeUndefined();
    expect(await outbox.open(TABLE, ID, 1, SERVER)).toBeNull();
    expect(await outbox.open(TABLE, ID, 1, null)).toBeNull();
    await settleFor(outbox);
    expect(requests).toHaveLength(1);
    expect(seen).toHaveLength(count);
    expect(await store.get(TABLE, ID)).toBeUndefined();
  });

  it("drops a stored draft from an earlier visit once the server says deleted", async () => {
    const store = openDraftStore(USER, new IDBFactory());
    const first = setup({ store, handler: offline });
    await first.outbox.open(TABLE, ID, 1, SERVER);
    await first.outbox.commit(TABLE, ID, { name: "old edit" });
    await first.outbox.release(TABLE, ID);
    const second = setup({ store, handler: () => deleted });
    expect(await second.outbox.open(TABLE, ID, 1, null)).toEqual({ body: { name: "old edit" }, fromDraft: true });
    await advance(0);
    await until(() => second.outbox.status(TABLE, ID).reason === "deleted");
    expect(await store.get(TABLE, ID)).toBeUndefined();
    expect(await second.outbox.open(TABLE, ID, 1, null)).toBeNull();
  });

  it("releases a reading row that waited on the deleted document", async () => {
    const { outbox, inserts, store, stored } = setup({ handler: () => deleted });
    await outbox.create("batch", ID, 1, { notes: "" });
    await outbox.insertRow("reading", "r1", ROW, { table: "batch", id: ID });
    expect(inserts).toHaveLength(0);
    await advance(SYNC_DELAY_MS);
    await until(() => stored.has("r1"));
    await until(async () => (await store.listRows("reading")).length === 0);
    expect(inserts).toHaveLength(1);
    expect((await outbox.openRows("reading")).map((view) => view.status.status)).toEqual([]);
  });

  it("sends a row whose parent was discarded while the parent was being looked up", async () => {
    const base = openDraftStore(USER, new IDBFactory());
    const other = setup({ store: base, handler: offline });
    await other.outbox.create("batch", ID, 1, { notes: "unsent" });
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    let looked = false;
    const store: DraftStore = {
      ...base,
      get: async (table, id) => {
        const draft = await base.get(table, id);
        looked = true;
        await gate;
        return draft;
      },
    };
    const { outbox, stored } = setup({ store });
    await outbox.insertRow("reading", "r1", ROW, { table: "batch", id: ID });
    await until(() => looked);
    await outbox.discard("batch", ID);
    release();
    await until(() => stored.has("r1"));
  });

  it.each([
    ["an ok answer", (release: ReturnType<typeof held>["releases"][number]) => release.resolve({ status: "ok", version: 2 })],
    ["a conflict", (release: ReturnType<typeof held>["releases"][number]) => release.resolve({ status: "conflict", version: 5, serverBody: {} })],
    ["another rejection", (release: ReturnType<typeof held>["releases"][number]) => release.resolve({ status: "rejected", reason: "invalid_body" })],
    ["a network failure", (release: ReturnType<typeof held>["releases"][number]) => release.reject(new TransportError("network"))],
  ])("discard during an in-flight save that ends in %s leaves no draft and no retry", async (_label, finish) => {
    const { handler, releases } = held();
    const { outbox, store, requests, events } = setup({ handler });
    await outbox.open(TABLE, ID, 1, SERVER);
    const seen: string[] = [];
    outbox.subscribe(TABLE, ID, (status) => seen.push(status.status));
    await outbox.commit(TABLE, ID, { name: "b" });
    await advance(SYNC_DELAY_MS);
    await until(() => releases.length === 1);
    await outbox.commit(TABLE, ID, { name: "c" });
    const count = seen.length;
    await outbox.discard(TABLE, ID);
    expect(await store.get(TABLE, ID)).toBeUndefined();
    finish(releases[0]);
    await settleFor(outbox);
    expect(requests).toHaveLength(1);
    expect(await store.get(TABLE, ID)).toBeUndefined();
    expect(seen).toHaveLength(count);
    expect(kinds(events).filter((kind) => kind.startsWith("save_"))).toEqual([]);
  });

  it("discard cancels a pending retry", async () => {
    const { outbox, store, requests } = setup({ handler: offline });
    await outbox.open(TABLE, ID, 1, SERVER);
    await outbox.commit(TABLE, ID, { name: "b" });
    await advance(SYNC_DELAY_MS);
    await until(() => outbox.status(TABLE, ID).status === "local-only");
    expect(vi.getTimerCount()).toBe(1);
    await outbox.discard(TABLE, ID);
    expect(vi.getTimerCount()).toBe(0);
    await settleFor(outbox);
    expect(requests).toHaveLength(1);
    expect(await store.get(TABLE, ID)).toBeUndefined();
  });

  it("discard while a draft is being written leaves none behind and no save", async () => {
    const base = openDraftStore(USER, new IDBFactory());
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const store: DraftStore = {
      ...base,
      put: async (draft) => {
        await base.put(draft);
        await gate;
      },
    };
    const { outbox, requests } = setup({ store });
    await outbox.open(TABLE, ID, 1, SERVER);
    const seen: string[] = [];
    outbox.subscribe(TABLE, ID, (status) => seen.push(status.status));
    const committing = outbox.commit(TABLE, ID, { name: "b" });
    await outbox.discard(TABLE, ID);
    release();
    await committing;
    await settleFor(outbox);
    expect(await base.get(TABLE, ID)).toBeUndefined();
    expect(requests).toHaveLength(0);
    expect(seen).toEqual([]);
  });

  it("discard during open does not bring the document back", async () => {
    const { outbox, requests } = setup();
    const opening = outbox.open(TABLE, ID, 1, SERVER);
    await outbox.discard(TABLE, ID);
    expect(await opening).toBeNull();
    await expect(outbox.commit(TABLE, ID, { name: "b" })).resolves.toBeUndefined();
    await settleFor(outbox);
    expect(requests).toHaveLength(0);
  });

  it("discard removes the stored draft of a document this outbox never opened", async () => {
    const store = openDraftStore(USER, new IDBFactory());
    const other = setup({ store, handler: offline });
    await other.outbox.create("batch", "batch-1", 1, { notes: "unsent" });
    const { outbox } = setup({ store });
    await outbox.discard("batch", "batch-1");
    expect(await store.get("batch", "batch-1")).toBeUndefined();
  });

  it("does not write a draft back from the stale-draft check", async () => {
    const base = openDraftStore(USER, new IDBFactory());
    await base.put({
      table: "batch",
      id: "old",
      owner_id: USER,
      base_version: 1,
      base_body: {},
      body: {},
      schema_version: 1,
      local_seq: 1,
      dirty_since: Date.now() - 2 * 24 * 60 * 60_000,
      attempts: 0,
      last_error: null,
      spell: null,
    });
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    let listed = false;
    const store: DraftStore = {
      ...base,
      listDrafts: async () => {
        const drafts = await base.listDrafts();
        listed = true;
        await gate;
        return drafts;
      },
    };
    const { outbox, events } = setup({ store });
    outbox.trigger();
    await until(() => listed);
    await outbox.discard("batch", "old");
    release();
    await advance(SYNC_DELAY_MS);
    expect(await base.get("batch", "old")).toBeUndefined();
    expect(kinds(events)).not.toContain("draft_stale");
  });

  it("lets a document with a failing local store go once it is discarded", async () => {
    const base = openDraftStore(USER, new IDBFactory());
    const store: DraftStore = {
      ...base,
      put: async () => {
        throw new Error("quota");
      },
    };
    const { handler, releases } = held();
    const { outbox } = setup({ store, handler });
    await outbox.open(TABLE, ID, 1, SERVER);
    const committing = outbox.commit(TABLE, ID, { name: "typed" });
    await until(() => releases.length === 1);
    const releasing = outbox.release(TABLE, ID);
    await outbox.discard(TABLE, ID);
    releases[0].reject(new TransportError("network"));
    await committing;
    expect(await releasing).toBe(true);
  });
});

describe("send before a delete", () => {
  const SERVER = { version: 1, body: { name: "a" } };

  it("sends a pending edit at once and keeps the document open", async () => {
    const { outbox, requests } = setup();
    await outbox.open(TABLE, ID, 1, SERVER);
    await outbox.commit(TABLE, ID, { name: "b" });
    await outbox.send(TABLE, ID);
    expect(requests.map((request) => request.body)).toEqual([{ name: "b" }]);
    expect(outbox.status(TABLE, ID).status).toBe("synced");
    await expect(outbox.commit(TABLE, ID, { name: "c" })).resolves.toBeUndefined();
  });

  it("leaves the retry in place when the send fails, so the editor keeps working", async () => {
    let failing = true;
    const { outbox, requests, store } = setup({
      handler: (request) => {
        if (failing) throw new TransportError("network");
        return { status: "ok", version: request.expectedVersion + 1 };
      },
    });
    await outbox.open(TABLE, ID, 1, SERVER);
    await outbox.commit(TABLE, ID, { name: "b" });
    await outbox.send(TABLE, ID);
    expect(outbox.status(TABLE, ID).status).toBe("local-only");
    expect(await store.get(TABLE, ID)).toBeDefined();
    failing = false;
    await advance(BACKOFF_CAP_MS);
    await until(() => outbox.status(TABLE, ID).status === "synced");
    expect(requests).toHaveLength(2);
  });

  it("does not resend a rejected save and keeps its draft", async () => {
    const { outbox, requests, store } = setup({ handler: () => ({ status: "rejected", reason: "invalid_body" }) });
    await outbox.open(TABLE, ID, 1, SERVER);
    await outbox.commit(TABLE, ID, { name: "b" });
    await outbox.send(TABLE, ID);
    await outbox.send(TABLE, ID);
    await advance(BACKOFF_CAP_MS);
    expect(requests).toHaveLength(1);
    expect(await store.get(TABLE, ID)).toBeDefined();
    expect(outbox.status(TABLE, ID).reason).toBe("invalid_body");
  });
});
