import { useEffect } from "react";

type Sentinel = { release(): Promise<void>; addEventListener(type: "release", listener: () => void): void };
type WakeLockNavigator = { wakeLock?: { request(type: "screen"): Promise<Sentinel> } };
type VisibilityDocument = Pick<Document, "visibilityState" | "addEventListener" | "removeEventListener">;

export function startWakeLock(nav: WakeLockNavigator, doc: VisibilityDocument): () => void {
  let sentinel: Sentinel | null = null;
  let requesting = false;
  let stopped = false;

  async function acquire() {
    if (!nav.wakeLock || sentinel || requesting || stopped) return;
    requesting = true;
    try {
      const next = await nav.wakeLock.request("screen");
      if (stopped) {
        void next.release().catch(() => undefined);
      } else {
        sentinel = next;
        next.addEventListener("release", () => {
          if (sentinel === next) sentinel = null;
        });
      }
    } catch {
      sentinel = null;
    } finally {
      requesting = false;
    }
  }

  const onVisibility = () => {
    if (doc.visibilityState === "visible") void acquire();
  };

  doc.addEventListener("visibilitychange", onVisibility);
  void acquire();

  return () => {
    stopped = true;
    doc.removeEventListener("visibilitychange", onVisibility);
    const held = sentinel;
    sentinel = null;
    if (held) void held.release().catch(() => undefined);
  };
}

export function useWakeLock(enabled: boolean) {
  useEffect(() => (enabled ? startWakeLock(navigator as WakeLockNavigator, document) : undefined), [enabled]);
}
