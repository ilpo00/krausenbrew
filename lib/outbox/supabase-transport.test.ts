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
    expect(await supabaseTransport(rejected.supabase).insertRow(request, signal)).toEqual({ status: "rejected", reason: "violates check" });
    for (const [status, failure] of [[0, "network"], [503, "server"], [401, "auth"]] as const) {
      const failing = client({ error: { message: "x" }, status });
      await expect(supabaseTransport(failing.supabase).insertRow(request, signal)).rejects.toMatchObject({ failure });
      await expect(supabaseTransport(failing.supabase).insertRow(request, signal)).rejects.toBeInstanceOf(TransportError);
    }
  });
});
