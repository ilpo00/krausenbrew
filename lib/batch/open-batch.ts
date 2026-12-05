export type LoadedRow<S> = { status: "found"; row: S } | { status: "missing" | "failed" };
export type OpenOutcome<O> = { status: "opened"; doc: O } | { status: "cancelled" | "missing" | "failed" };

type OpenSource<S> = { initial: S | null; load: () => Promise<LoadedRow<S>>; startFresh: boolean; cancelled: () => boolean };

export async function openBatch<S, O>(
  open: (source: S | null) => Promise<O | null>,
  { initial, load, startFresh, cancelled }: OpenSource<S>,
): Promise<OpenOutcome<O>> {
  const loaded = await load();
  if (cancelled()) return { status: "cancelled" };
  const source = loaded.status === "found" ? loaded.row : loaded.status === "failed" && !startFresh ? initial : null;
  const doc = await open(source);
  if (cancelled()) return { status: "cancelled" };
  if (doc) return { status: "opened", doc };
  return { status: loaded.status === "failed" ? "failed" : "missing" };
}
