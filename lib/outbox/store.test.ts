import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it } from "vitest";
import { deleteDraftStore, openDraftStore } from "./store";

const names = async (factory: IDBFactory) => (await factory.databases()).map((database) => database.name).sort();

describe("deleteDraftStore", () => {
  it("deletes only that user's drafts database, though a draft store still has it open", async () => {
    const factory = new IDBFactory();
    await openDraftStore("u1", factory).listDrafts();
    await openDraftStore("u2", factory).listDrafts();
    await deleteDraftStore("u1", factory);
    expect(await names(factory)).toEqual(["krausenbrew-drafts-u2"]);
  });

  it("resolves when another connection blocks the delete", async () => {
    const factory = new IDBFactory();
    await new Promise((resolve) => (factory.open("krausenbrew-drafts-u1").onsuccess = resolve));
    await expect(deleteDraftStore("u1", factory)).resolves.toBeUndefined();
  });

  it("resolves when the delete fails or there is no IndexedDB", async () => {
    const failing = {
      deleteDatabase: () => {
        const request = {} as IDBOpenDBRequest;
        queueMicrotask(() => request.onerror?.(new Event("error")));
        return request;
      },
    } as unknown as IDBFactory;
    await expect(deleteDraftStore("u1", failing)).resolves.toBeUndefined();
    await expect(deleteDraftStore("u1", undefined)).resolves.toBeUndefined();
  });
});
