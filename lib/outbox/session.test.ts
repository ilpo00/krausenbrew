import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Outbox, SESSION_GAP_MS, STALE_DRAFT_MS, SYNC_DELAY_MS, staleReason } from "./outbox";
import { openDraftStore } from "./store";
import type { Draft, DraftStore, OutboxEvent, SaveRequest, Transport } from "./types";

const USER = "user-1";
const T0 = 1_800_000_000_000;

async function drain(): Promise<void> {
  for (let i = 0; i < 40; i++) await new Promise<void>((resolve) => setImmediate(resolve));
}

function setup(store: DraftStore = openDraftStore(USER, new IDBFactory()), clock = { now: T0 }, save: "ok" | "fail" = "ok") {
  const events: OutboxEvent[] = [];
  const requests: SaveRequest[] = [];
  const transport: Transport = {
    save: vi.fn(async (request: SaveRequest) => {
      requests.push(request);
      if (save === "fail") throw new Error("offline");
      return { status: "ok" as const, version: request.expectedVersion + 1 };
    }),
    sendEvents: vi.fn(async (batch: OutboxEvent[]) => {
      events.push(...batch.filter((event) => !events.some((seen) => seen.id === event.id)));
    }),
    insertRow: vi.fn(async () => ({ status: "ok" as const })),
    keepRevision: vi.fn(async () => ({ status: "ok" as const })),
    refreshSession: vi.fn(async () => true),
    currentUserId: vi.fn(async () => USER),
  };
  let counter = 0;
  const outbox = new Outbox({ ownerId: USER, store, transport, uuid: () => `uuid-${++counter}`, random: () => 0, now: () => clock.now });
  return { outbox, store, events, requests, clock };
}

const ofKind = (events: OutboxEvent[], kind: string) => events.filter((event) => event.kind === kind);
const iso = (ms: number) => new Date(ms).toISOString();

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("entry_session", () => {
  it("continues a session after a gap of exactly 30 minutes", async () => {
    const { outbox, events, clock } = setup();
    await outbox.open("recipe", "r1", 1, { version: 1, body: {} });
    await outbox.commit("recipe", "r1", { a: 1 });
    clock.now += SESSION_GAP_MS;
    await outbox.commit("recipe", "r1", { a: 2 });
    await drain();
    expect(ofKind(events, "entry_session")).toEqual([]);
  });

  it("emits one event with start, end and edit count when the gap is 30 minutes and 1 ms", async () => {
    const { outbox, events, clock } = setup();
    await outbox.open("recipe", "r1", 1, { version: 1, body: {} });
    await outbox.commit("recipe", "r1", { a: 1 });
    clock.now += 1000;
    await outbox.commit("recipe", "r1", { a: 2 });
    clock.now += 1000;
    await outbox.commit("recipe", "r1", { a: 3 });
    const lastEdit = clock.now;
    clock.now += SESSION_GAP_MS + 1;
    await outbox.commit("recipe", "r1", { a: 4 });
    await drain();
    const sessions = ofKind(events, "entry_session");
    expect(sessions).toHaveLength(1);
    expect(sessions[0]).toMatchObject({
      subject_table: "recipe",
      subject_id: "r1",
      payload: { started_at: iso(T0), ended_at: iso(lastEdit), edits: 3 },
    });
  });

  it("emits the open session once on release and nothing on a second release", async () => {
    const { outbox, events, clock } = setup();
    await outbox.open("recipe", "r1", 1, { version: 1, body: {} });
    await outbox.commit("recipe", "r1", { a: 1 });
    clock.now += 5000;
    await outbox.commit("recipe", "r1", { a: 2 });
    await outbox.release("recipe", "r1");
    await drain();
    expect(ofKind(events, "entry_session")).toHaveLength(1);
    expect(ofKind(events, "entry_session")[0].payload).toEqual({ started_at: iso(T0), ended_at: iso(T0 + 5000), edits: 2 });
    await outbox.release("recipe", "r1");
    outbox.endSession("recipe", "r1");
    await drain();
    expect(ofKind(events, "entry_session")).toHaveLength(1);
  });

  it("ends the session on pagehide and does not emit it again on release", async () => {
    const { outbox, events } = setup();
    await outbox.open("recipe", "r1", 1, { version: 1, body: {} });
    await outbox.commit("recipe", "r1", { a: 1 });
    outbox.endSession("recipe", "r1");
    await drain();
    expect(ofKind(events, "entry_session")).toHaveLength(1);
    await outbox.release("recipe", "r1");
    await drain();
    expect(ofKind(events, "entry_session")).toHaveLength(1);
  });

  it("continues a persisted session across a reload within 30 minutes and ends it after more", async () => {
    const factory = new IDBFactory();
    const clock = { now: T0 };
    const first = setup(openDraftStore(USER, factory), clock);
    await first.outbox.open("recipe", "r1", 1, { version: 1, body: {} });
    await first.outbox.commit("recipe", "r1", { a: 1 });
    await drain();

    clock.now += SESSION_GAP_MS;
    const second = setup(openDraftStore(USER, factory), clock);
    await second.outbox.open("recipe", "r1", 1, { version: 1, body: {} });
    await second.outbox.commit("recipe", "r1", { a: 2 });
    await second.outbox.release("recipe", "r1");
    await drain();
    expect(ofKind(second.events, "entry_session").map((event) => event.payload)).toEqual([
      { started_at: iso(T0), ended_at: iso(T0 + SESSION_GAP_MS), edits: 2 },
    ]);

    const third = setup(openDraftStore(USER, factory), clock);
    await third.outbox.open("recipe", "r1", 1, { version: 1, body: {} });
    await third.outbox.commit("recipe", "r1", { a: 3 });
    clock.now += SESSION_GAP_MS + 1;
    await third.outbox.commit("recipe", "r1", { a: 4 });
    await drain();
    expect(ofKind(third.events, "entry_session").map((event) => event.payload.edits)).toEqual([1]);
  });

  it("ends a persisted session after a reload more than 30 minutes later", async () => {
    const factory = new IDBFactory();
    const clock = { now: T0 };
    const first = setup(openDraftStore(USER, factory), clock);
    await first.outbox.open("recipe", "r1", 1, { version: 1, body: {} });
    await first.outbox.commit("recipe", "r1", { a: 1 });
    await drain();
    clock.now += SESSION_GAP_MS + 1;
    const second = setup(openDraftStore(USER, factory), clock);
    await second.outbox.open("recipe", "r1", 1, { version: 1, body: {} });
    await second.outbox.commit("recipe", "r1", { a: 2 });
    await drain();
    expect(ofKind(second.events, "entry_session").map((event) => event.payload)).toEqual([
      { started_at: iso(T0), ended_at: iso(T0), edits: 1 },
    ]);
  });

  it("does not count other tables", async () => {
    const { outbox, events, clock } = setup();
    await outbox.open("batch", "b1", 1, { version: 1, body: {} });
    await outbox.commit("batch", "b1", { a: 1 });
    clock.now += SESSION_GAP_MS + 1;
    await outbox.commit("batch", "b1", { a: 2 });
    await outbox.release("batch", "b1");
    await drain();
    expect(ofKind(events, "entry_session")).toEqual([]);
  });

  it("keeps counting in memory and never fails a commit when the session store throws", async () => {
    const base = openDraftStore(USER, new IDBFactory());
    const broken: DraftStore = {
      ...base,
      putSession: async () => {
        throw new Error("denied");
      },
      getSession: async () => {
        throw new Error("denied");
      },
      removeSession: async () => {
        throw new Error("denied");
      },
    };
    const { outbox, events, requests } = setup(broken);
    await outbox.open("recipe", "r1", 1, { version: 1, body: {} });
    await outbox.commit("recipe", "r1", { a: 1 });
    await outbox.commit("recipe", "r1", { a: 2 });
    expect(outbox.status("recipe", "r1").status).toBe("pending");
    await vi.advanceTimersByTimeAsync(SYNC_DELAY_MS);
    await drain();
    expect(requests).toHaveLength(1);
    outbox.endSession("recipe", "r1");
    await drain();
    expect(outbox.status("recipe", "r1").status).toBe("synced");
    expect(ofKind(events, "entry_session")).toEqual([]);
  });

  it("does not change a save when the event store throws", async () => {
    const base = openDraftStore(USER, new IDBFactory());
    const store: DraftStore = {
      ...base,
      putEvent: async () => {
        throw new Error("denied");
      },
    };
    const { outbox, requests } = setup(store);
    await outbox.open("recipe", "r1", 1, { version: 1, body: {} });
    await outbox.commit("recipe", "r1", { a: 1 });
    await vi.advanceTimersByTimeAsync(SYNC_DELAY_MS);
    await drain();
    expect(requests).toHaveLength(1);
    expect(outbox.status("recipe", "r1")).toEqual({ status: "synced", reason: null, localStoreFailed: false });
  });
});

function stale(overrides: Partial<Draft> = {}): Draft {
  return {
    table: "recipe",
    id: "r1",
    owner_id: USER,
    base_version: 1,
    base_body: { a: 0 },
    body: { a: 1 },
    schema_version: 1,
    local_seq: 4,
    dirty_since: T0 - STALE_DRAFT_MS - 1,
    attempts: 3,
    last_error: "network",
    spell: null,
    ...overrides,
  };
}

describe("draft_stale", () => {
  it("emits one event for a draft older than 24 hours with its age and reason class", async () => {
    const { outbox, store, events } = setup(undefined, { now: T0 }, "fail");
    await store.put(stale());
    outbox.trigger();
    await drain();
    expect(ofKind(events, "draft_stale")).toHaveLength(1);
    expect(ofKind(events, "draft_stale")[0]).toMatchObject({
      subject_table: "recipe",
      subject_id: "r1",
      payload: { age_ms: STALE_DRAFT_MS + 1, reason_class: "network" },
    });
  });

  it("emits nothing for a draft exactly 24 hours old, a younger draft, another owner or no draft", async () => {
    const { outbox, store, events } = setup();
    await store.put(stale({ id: "exact", dirty_since: T0 - STALE_DRAFT_MS }));
    await store.put(stale({ id: "young", dirty_since: T0 - 1000 }));
    await store.put(stale({ id: "other", owner_id: "user-2" }));
    outbox.trigger();
    await drain();
    expect(ofKind(events, "draft_stale")).toEqual([]);
  });

  it("emits nothing for a document that synced and removed its draft", async () => {
    const { outbox, store, clock } = setup();
    await outbox.open("recipe", "r1", 1, { version: 1, body: {} });
    await outbox.commit("recipe", "r1", { a: 1 });
    await vi.advanceTimersByTimeAsync(SYNC_DELAY_MS);
    await drain();
    expect(await store.listDrafts()).toEqual([]);
    clock.now += STALE_DRAFT_MS * 2;
    const next = setup(store, clock);
    next.outbox.trigger();
    await drain();
    expect(ofKind(next.events, "draft_stale")).toEqual([]);
  });

  it("logs once per dirty spell, leaves the draft unchanged and still syncs it", async () => {
    const factory = new IDBFactory();
    const draft = stale();
    const first = setup(openDraftStore(USER, factory));
    await first.store.put(draft);
    first.outbox.trigger();
    await drain();
    expect(ofKind(first.events, "draft_stale")).toHaveLength(1);
    expect(await first.store.get("recipe", "r1")).toEqual({ ...draft, stale_logged: true });

    const second = setup(openDraftStore(USER, factory));
    second.outbox.trigger();
    await drain();
    expect(ofKind(second.events, "draft_stale")).toEqual([]);

    await second.outbox.open("recipe", "r1", 1, { version: 1, body: { a: 0 } });
    await vi.advanceTimersByTimeAsync(SYNC_DELAY_MS);
    await drain();
    expect(second.requests).toMatchObject([{ expectedVersion: 1, body: { a: 1 } }]);
    expect(await second.store.get("recipe", "r1")).toBeUndefined();
  });

  it("runs only once per outbox instance", async () => {
    const { outbox, store, events } = setup();
    outbox.trigger();
    await drain();
    await store.put(stale());
    outbox.trigger();
    await drain();
    expect(ofKind(events, "draft_stale")).toEqual([]);
  });

  it("maps last_error to a reason class and null when none is known", () => {
    expect(staleReason(null)).toBeNull();
    expect(staleReason("network")).toBe("network");
    expect(staleReason("auth")).toBe("auth");
    expect(staleReason("server")).toBe("server");
    expect(staleReason("timeout")).toBe("timeout");
    expect(staleReason("conflict")).toBe("conflict");
    expect(staleReason("new row violates check")).toBe("rejected");
  });

  it("emits null when the draft records no failure", async () => {
    const { outbox, store, events } = setup();
    await store.put(stale({ last_error: null }));
    outbox.trigger();
    await drain();
    expect(ofKind(events, "draft_stale")[0].payload.reason_class).toBeNull();
  });
});

describe("store version 3", () => {
  it("keeps drafts and outbox rows of a version 2 database and adds the sessions store", async () => {
    const factory = new IDBFactory();
    const name = `krausenbrew-drafts-${USER}`;
    const draft = stale();
    const row = { table: "reading", id: "x1", owner_id: USER, row: { gravity: 1.05 }, queued_at: 1, attempts: 0, last_error: null, rejected: false, after: null };
    await new Promise<void>((resolve, reject) => {
      const request = factory.open(name, 2);
      request.onupgradeneeded = () => {
        request.result.createObjectStore("drafts");
        request.result.createObjectStore("events", { keyPath: "id" });
        request.result.createObjectStore("rows");
      };
      request.onsuccess = () => {
        const db = request.result;
        const transaction = db.transaction(["drafts", "rows"], "readwrite");
        transaction.objectStore("drafts").put(draft, "recipe:r1");
        transaction.objectStore("rows").put(row, "reading:x1");
        transaction.oncomplete = () => {
          db.close();
          resolve();
        };
        transaction.onerror = () => reject(transaction.error);
      };
      request.onerror = () => reject(request.error);
    });

    const store = openDraftStore(USER, factory);
    expect(await store.get("recipe", "r1")).toEqual(draft);
    expect(await store.listDrafts()).toEqual([draft]);
    expect(await store.listRows("reading")).toEqual([row]);
    const session = { table: "recipe", id: "r1", started_at: 1, last_edit_at: 2, edits: 3 };
    await store.putSession(session);
    expect(await store.getSession("recipe", "r1")).toEqual(session);
    await store.removeSession("recipe", "r1");
    expect(await store.getSession("recipe", "r1")).toBeUndefined();
  });
});
