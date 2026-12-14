import type { Draft, DraftStore, EditSession, OutboxEvent, PendingRow } from "./types";

const DRAFTS = "drafts";
const EVENTS = "events";
const ROWS = "rows";
const SESSIONS = "sessions";

const databaseName = (userId: string) => `krausenbrew-drafts-${userId}`;

export function deleteDraftStore(userId: string, factory: IDBFactory | undefined = globalThis.indexedDB): Promise<void> {
  return new Promise((resolve) => {
    if (!factory) return resolve();
    const request = factory.deleteDatabase(databaseName(userId));
    request.onsuccess = request.onerror = request.onblocked = () => resolve();
  });
}

export function openDraftStore(userId: string, factory: IDBFactory | undefined = globalThis.indexedDB): DraftStore {
  const opened = new Promise<IDBDatabase>((resolve, reject) => {
    if (!factory) {
      reject(new Error("IndexedDB is not available"));
      return;
    }
    const request = factory.open(databaseName(userId), 3);
    request.onupgradeneeded = (event) => {
      if (event.oldVersion < 1) {
        request.result.createObjectStore(DRAFTS);
        request.result.createObjectStore(EVENTS, { keyPath: "id" });
      }
      if (event.oldVersion < 2) request.result.createObjectStore(ROWS);
      if (event.oldVersion < 3) request.result.createObjectStore(SESSIONS);
    };
    request.onsuccess = () => {
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("IndexedDB is blocked"));
  });
  opened.catch(() => undefined);

  async function run<T>(name: string, mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const db = await opened;
    return new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(name, mode);
      const request = work(transaction.objectStore(name));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = () => reject(transaction.error ?? request.error);
      transaction.onabort = () => reject(transaction.error ?? new Error("IndexedDB transaction aborted"));
    });
  }

  const key = (table: string, id: string) => `${table}:${id}`;

  return {
    async put(draft: Draft) {
      await run(DRAFTS, "readwrite", (store) => store.put(draft, key(draft.table, draft.id)));
    },
    get: (table, id) => run<Draft | undefined>(DRAFTS, "readonly", (store) => store.get(key(table, id))),
    async remove(table, id) {
      await run(DRAFTS, "readwrite", (store) => store.delete(key(table, id)));
    },
    listDrafts: () => run<Draft[]>(DRAFTS, "readonly", (store) => store.getAll()),
    async putSession(session: EditSession) {
      await run(SESSIONS, "readwrite", (store) => store.put(session, key(session.table, session.id)));
    },
    getSession: (table, id) => run<EditSession | undefined>(SESSIONS, "readonly", (store) => store.get(key(table, id))),
    async removeSession(table, id) {
      await run(SESSIONS, "readwrite", (store) => store.delete(key(table, id)));
    },
    async putEvent(event: OutboxEvent) {
      await run(EVENTS, "readwrite", (store) => store.put(event));
    },
    listEvents: () => run<OutboxEvent[]>(EVENTS, "readonly", (store) => store.getAll()),
    async removeEvents(ids) {
      await Promise.all(ids.map((id) => run(EVENTS, "readwrite", (store) => store.delete(id))));
    },
    async putRow(row: PendingRow) {
      await run(ROWS, "readwrite", (store) => store.put(row, key(row.table, row.id)));
    },
    async listRows(table) {
      const rows = await run<PendingRow[]>(ROWS, "readonly", (store) => store.getAll());
      return rows.filter((row) => row.table === table);
    },
    async removeRow(table, id) {
      await run(ROWS, "readwrite", (store) => store.delete(key(table, id)));
    },
  };
}
