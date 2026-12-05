export type DeleteState = { batches: string[] | "loading" | "failed"; step: "idle" | "deleting" | "failed" };

export const OPENING: DeleteState = { batches: "loading", step: "idle" };

export type DeleteDeps = {
  listBatches: () => Promise<string[] | null>;
  prepare: () => Promise<void>;
  remove: () => Promise<boolean>;
  discard: (batchIds: string[]) => Promise<void>;
  leave: () => void;
  close: () => void;
};

export type DeleteFlow = {
  count(): Promise<void>;
  confirm(): Promise<void>;
  dismiss(): void;
  lost(): void;
};

export function createDeleteFlow(deps: DeleteDeps, onState: (state: DeleteState) => void): DeleteFlow {
  let state = OPENING;
  let counting = 0;
  let lost = false;
  let closed = false;
  const set = (next: Partial<DeleteState>) => {
    state = { ...state, ...next };
    if (!closed) onState(state);
  };
  const close = () => {
    if (closed) return;
    closed = true;
    deps.close();
  };
  const dismiss = () => {
    if (state.step !== "deleting") close();
  };
  return {
    async count() {
      const run = ++counting;
      set({ batches: "loading" });
      const found = await deps.listBatches().catch(() => null);
      if (run === counting) set({ batches: found ?? "failed" });
    },
    async confirm() {
      const { batches, step } = state;
      if (closed || step === "deleting" || !Array.isArray(batches)) return;
      set({ step: "deleting" });
      let removed = false;
      try {
        await deps.prepare();
        if (!lost) removed = await deps.remove();
      } catch {
        removed = false;
      }
      if (removed) {
        await deps.discard(batches);
        deps.leave();
      } else if (lost) close();
      else set({ step: "failed" });
    },
    dismiss,
    lost() {
      lost = true;
      dismiss();
    },
  };
}
