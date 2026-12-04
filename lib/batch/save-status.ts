import type { DocStatus } from "../outbox/types";

export function statusViewWhileUnsent<View>(next: DocStatus, unsent: boolean, toView: (status: DocStatus) => View): View {
  return toView(unsent && next.status === "synced" ? { ...next, status: "pending" } : next);
}
