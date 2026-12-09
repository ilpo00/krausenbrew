export const REFRESH_MS = 60_000;

type Target = Pick<Window, "addEventListener" | "removeEventListener">;

export function startRefresh(load: () => Promise<void>, target: Target = window): () => void {
  let running = false;
  let stopped = false;

  async function tick() {
    if (running || stopped) return;
    running = true;
    try {
      await load();
    } finally {
      running = false;
    }
  }

  target.addEventListener("focus", tick);
  const timer = setInterval(tick, REFRESH_MS);

  return () => {
    stopped = true;
    target.removeEventListener("focus", tick);
    clearInterval(timer);
  };
}
