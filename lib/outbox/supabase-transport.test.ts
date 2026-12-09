import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { supabaseTransport } from "./supabase-transport";
import { TransportError } from "./types";

function client(result: { error: { message: string; code?: string } | null; status: number }) {
  const upsert = vi.fn(() => ({ abortSignal: async () => result }));
  const from = vi.fn(() => ({ upsert }));
  return { supabase: { from } as unknown as SupabaseClient, from, upsert };
}

const signal = new AbortController().signal;

describe("insertRow", () => {
  it("upserts with the client id and ignores duplicates", async () => {
    const { supabase, from, upsert } = client({ error: null, status: 201 });
    const response = await supabaseTransport(supabase).insertRow({ table: "reading", id: "r1", row: { gravity_sg: 1.05 } }, signal);
    expect(response).toEqual({ status: "ok" });
    expect(from).toHaveBeenCalledWith("reading");
    expect(upsert).toHaveBeenCalledWith({ gravity_sg: 1.05, id: "r1" }, { onConflict: "id", ignoreDuplicates: true });
  });

  it("rejects a table outside the allow-list without calling the server", async () => {
    const { supabase, from } = client({ error: null, status: 201 });
    const response = await supabaseTransport(supabase).insertRow({ table: "recipe", id: "r1", row: {} }, signal);
    expect(response).toEqual({ status: "rejected", reason: "unknown_table" });
    expect(from).not.toHaveBeenCalled();
  });

  it("treats a missing parent row as a retryable conflict", async () => {
    const { supabase } = client({ error: { message: "violates foreign key", code: "23503" }, status: 409 });
    await expect(supabaseTransport(supabase).insertRow({ table: "reading", id: "r1", row: {} }, signal)).rejects.toMatchObject({
      failure: "server",
      httpStatus: 409,
    });
  });

  it("returns a rejection for a 4xx and throws for network, server and auth failures", async () => {
    const request = { table: "reading", id: "r1", row: {} };
    const rejected = client({ error: { message: "violates check", code: "23514" }, status: 400 });
    expect(await supabaseTransport(rejected.supabase).insertRow(request, signal)).toEqual({ status: "rejected", reason: "invalid_row" });
    for (const [status, failure] of [[0, "network"], [503, "server"], [401, "auth"]] as const) {
      const failing = client({ error: { message: "x" }, status });
      await expect(supabaseTransport(failing.supabase).insertRow(request, signal)).rejects.toMatchObject({ failure });
      await expect(supabaseTransport(failing.supabase).insertRow(request, signal)).rejects.toBeInstanceOf(TransportError);
    }
  });
});

describe("sendEvents", () => {
  const events = [{ id: "e1" }] as never;

  it("upserts the events and ignores duplicates", async () => {
    const { supabase, from, upsert } = client({ error: null, status: 201 });
    await supabaseTransport(supabase).sendEvents(events, signal);
    expect(from).toHaveBeenCalledWith("client_event");
    expect(upsert).toHaveBeenCalledWith(events, { onConflict: "id", ignoreDuplicates: true });
  });

  it("resolves without throwing when the row cap rejects the batch with 23514", async () => {
    const { supabase } = client({ error: { message: "row cap of 20000 reached on client_event", code: "23514" }, status: 400 });
    await expect(supabaseTransport(supabase).sendEvents(events, signal)).resolves.toBeUndefined();
  });

  it("still throws a TransportError for a 500 and a network failure", async () => {
    for (const [status, failure] of [[500, "server"], [0, "network"]] as const) {
      const failing = client({ error: { message: "x" }, status });
      await expect(supabaseTransport(failing.supabase).sendEvents(events, signal)).rejects.toMatchObject({ failure });
      await expect(supabaseTransport(failing.supabase).sendEvents(events, signal)).rejects.toBeInstanceOf(TransportError);
    }
  });
});

describe("keepRevision", () => {
  function rpc(result: { data?: unknown; error: { message: string; code?: string } | null; status: number }) {
    const call = vi.fn(() => ({ abortSignal: async () => result }));
    return { supabase: { rpc: call } as unknown as SupabaseClient, call };
  }

  it("calls keep_revision with the version and maps ok and rejected", async () => {
    const ok = rpc({ data: { status: "ok", version: 4 }, error: null, status: 200 });
    expect(await supabaseTransport(ok.supabase).keepRevision({ table: "recipe", id: "r1", version: 4 }, signal)).toEqual({ status: "ok" });
    expect(ok.call).toHaveBeenCalledWith("keep_revision", { p_table: "recipe", p_id: "r1", p_version: 4 });
    const stale = rpc({ data: { status: "rejected", reason: "stale" }, error: null, status: 200 });
    expect(await supabaseTransport(stale.supabase).keepRevision({ table: "recipe", id: "r1", version: 3 }, signal)).toEqual({
      status: "rejected",
      reason: "stale",
    });
  });

  it("throws for network failures", async () => {
    const down = rpc({ error: { message: "x" }, status: 0 });
    await expect(supabaseTransport(down.supabase).keepRevision({ table: "recipe", id: "r1", version: 1 }, signal)).rejects.toMatchObject({
      failure: "network",
    });
  });
});
