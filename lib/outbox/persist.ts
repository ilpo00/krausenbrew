let requested = false;

export function resetPersistentStorageRequest(): void {
  requested = false;
}

export function requestPersistentStorage(nav: Pick<Navigator, "storage"> | undefined = globalThis.navigator): void {
  if (requested) return;
  const persist = nav?.storage?.persist;
  if (typeof persist !== "function") return;
  requested = true;
  try {
    void Promise.resolve(persist.call(nav.storage)).catch(() => undefined);
  } catch {
    return;
  }
}
