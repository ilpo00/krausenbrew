import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it } from "vitest";
import { Outbox } from "../outbox/outbox";
import { openDraftStore } from "../outbox/store";
import type { SaveRequest, Transport } from "../outbox/types";
import { openBatch, type LoadedRow } from "./open-batch";

type Row = { version: number; body: { note: string } };

const old: Row = { version: 1, body: { note: "old" } };

function setup() {
  let server = old;
  const transport = {
    save: async (request: SaveRequest) => {
      server = { version: request.expectedVersion + 1, body: request.body as Row["body"] };
      return { status: "ok" as const, version: server.version };
    },
    sendEvents: async () => undefined,
    currentUserId: async () => "u1",
    refreshSession: async () => true,
  } as unknown as Transport;
  const outbox = new Outbox({ ownerId: "u1", store: openDraftStore("u1", new IDBFactory()), transport });
  const open = (source: Row | null) => outbox.open("batch", "b1", 1, source);
  const found = async (): Promise<LoadedRow<Row>> => ({ status: "found", row: server });
  return { outbox, open, found, server: () => server };
}

const failed = async (): Promise<LoadedRow<Row>> => ({ status: "failed" });
const missing = async (): Promise<LoadedRow<Row>> => ({ status: "missing" });
const live = { startFresh: false, cancelled: () => false };

describe("openBatch", () => {
  it("shows the saved change when the page's row is older than the same-tab hand-over", async () => {
    const { outbox, open, found, server } = setup();
    await open(old);
    await outbox.commit("batch", "b1", { note: "ticked" });
    expect(await outbox.release("batch", "b1")).toBe(true);
    expect(server().version).toBe(2);
    const outcome = await openBatch(open, { initial: old, load: found, ...live });
    expect(outcome).toMatchObject({ status: "opened", doc: { body: { note: "ticked" } } });
  });

  it("opens when the page had no row", async () => {
    const { open, found } = setup();
    expect(await openBatch(open, { initial: null, load: found, ...live })).toMatchObject({ status: "opened" });
  });

  it("falls back to the page's row when the load fails", async () => {
    const { open } = setup();
    expect(await openBatch(open, { initial: old, load: failed, ...live })).toMatchObject({ doc: { body: old.body } });
  });

  it("does not fall back to the page's row after a take-over", async () => {
    const { open } = setup();
    const outcome = await openBatch(open, { initial: old, load: failed, startFresh: true, cancelled: () => false });
    expect(outcome).toEqual({ status: "failed" });
  });

  it("reports a deleted batch as missing", async () => {
    const { open } = setup();
    expect(await openBatch(open, { initial: old, load: missing, ...live })).toEqual({ status: "missing" });
  });

  it("leaves nothing open when cancelled while loading", async () => {
    const { outbox, open, found } = setup();
    let cancelled = false;
    const outcome = await openBatch(open, {
      initial: old,
      load: async () => ((cancelled = true), found()),
      startFresh: true,
      cancelled: () => cancelled,
    });
    expect(outcome).toEqual({ status: "cancelled" });
    await expect(outbox.commit("batch", "b1", old.body)).rejects.toThrow("is not open");
  });
});
