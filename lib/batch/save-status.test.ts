import { describe, expect, it } from "vitest";
import { statusView as batchStatusView } from "../../app/batches/[id]/messages";
import { statusView as brewDayStatusView } from "../../app/batches/[id]/brew-day/messages";
import type { DocStatus } from "../outbox/types";
import { statusViewWhileUnsent } from "./save-status";

const status = (value: DocStatus["status"]): DocStatus => ({ status: value, reason: null, localStoreFailed: false });

describe.each([
  ["batch editor", batchStatusView],
  ["brew-day editor", brewDayStatusView],
])("%s status text", (_name, toView) => {
  it("says Saving… at once for pending and no-local-store, with no delay", () => {
    expect(toView(status("pending")).text).toBe("Saving…");
    expect(toView(status("no-local-store")).text).toBe("Saving…");
  });

  it("says Saved only when synced and nothing is unsent", () => {
    expect(statusViewWhileUnsent(status("synced"), false, toView).text).toBe("Saved");
    expect(statusViewWhileUnsent(status("synced"), true, toView).text).toBe("Saving…");
  });

  it("leaves other statuses as they are while an edit is unsent", () => {
    for (const value of ["local-only", "auth-required", "rejected"] as const) {
      expect(statusViewWhileUnsent(status(value), true, toView)).toEqual(toView(status(value)));
    }
    expect(statusViewWhileUnsent(status("pending"), true, toView).text).toBe("Saving…");
  });
});
