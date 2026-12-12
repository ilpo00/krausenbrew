import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { signOut } from "./sign-out";

function client(error: Error | null) {
  const call = vi.fn(async () => ({ error }));
  return { call, supabase: { auth: { signOut: call } } as unknown as SupabaseClient };
}

describe("signOut", () => {
  it("signs out with the given scope and then moves on", async () => {
    for (const scope of ["local", "global"] as const) {
      const { call, supabase } = client(null);
      const done = vi.fn();
      expect(await signOut(supabase, scope, done)).toBe(true);
      expect(call).toHaveBeenCalledWith({ scope });
      expect(done).toHaveBeenCalledOnce();
    }
  });

  it("reports a returned error and does not move on", async () => {
    const { supabase } = client(new Error("offline"));
    const done = vi.fn();
    expect(await signOut(supabase, "global", done)).toBe(false);
    expect(done).not.toHaveBeenCalled();
  });
});
