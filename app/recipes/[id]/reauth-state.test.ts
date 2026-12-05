import { describe, expect, it } from "vitest";
import type { SyncStatus } from "../../../lib/outbox/types";
import { REAUTH_CLOSED, reauthReducer, type Reauth, type ReauthEvent } from "./reauth-state";

const status = (value: SyncStatus, writable = true): ReauthEvent => ({ type: "status", status: value, writable });
const run = (...events: ReauthEvent[]): Reauth => events.reduce(reauthReducer, REAUTH_CLOSED);

describe("re-auth dialog open rule", () => {
  it("opens on auth-required", () => {
    expect(run(status("auth-required")).open).toBe(true);
  });

  it("stays dismissed through later notifications until the button is used", () => {
    const dismissed = run(status("auth-required"), { type: "dismiss" });
    expect(dismissed.open).toBe(false);
    const later = [status("auth-required"), status("pending"), status("auth-required"), status("local-only"), status("auth-required")];
    for (let count = 1; count <= later.length; count++) {
      expect(later.slice(0, count).reduce(reauthReducer, dismissed).open).toBe(false);
    }
    expect(reauthReducer(dismissed, { type: "request", opener: null }).open).toBe(true);
  });

  it("opens again for a new expiry after synced", () => {
    expect(run(status("auth-required"), { type: "dismiss" }, status("synced"), status("auth-required")).open).toBe(true);
  });

  it("closes when the status leaves auth-required", () => {
    for (const next of ["synced", "pending", "local-only", "rejected", "no-local-store"] as const) {
      expect(run(status("auth-required"), status(next)).open).toBe(false);
    }
  });

  it("never opens in a tab that can't write, and closes when the lock is lost", () => {
    expect(run(status("auth-required", false)).open).toBe(false);
    expect(run(status("auth-required"), status("auth-required", false)).open).toBe(false);
    expect(run(status("auth-required"), { type: "lost" }).open).toBe(false);
  });
});
