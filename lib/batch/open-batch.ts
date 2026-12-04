export type OpenSource<S> = { initial: S | null; fresh: () => Promise<S | null>; startFresh: boolean };

export async function openBatch<S, O>(open: (source: S | null) => Promise<O | null>, { initial, fresh, startFresh }: OpenSource<S>): Promise<O | null> {
  const opened = await open(startFresh ? await fresh() : initial);
  if (opened || startFresh) return opened;
  return open(await fresh());
}
