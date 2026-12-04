import { beforeEach, describe, expect, it, vi } from "vitest";
import { requestPersistentStorage, resetPersistentStorageRequest } from "./persist";

const nav = (persist: unknown) => ({ storage: { persist } }) as unknown as Pick<Navigator, "storage">;

beforeEach(() => resetPersistentStorageRequest());

describe("requestPersistentStorage", () => {
  it("calls persist once across repeated requests", () => {
    const persist = vi.fn(async () => true);
    requestPersistentStorage(nav(persist));
    requestPersistentStorage(nav(persist));
    expect(persist).toHaveBeenCalledTimes(1);
  });

  it("does nothing without navigator, storage or persist", () => {
    expect(() => requestPersistentStorage(undefined)).not.toThrow();
    expect(() => requestPersistentStorage({} as Pick<Navigator, "storage">)).not.toThrow();
    expect(() => requestPersistentStorage({ storage: {} } as Pick<Navigator, "storage">)).not.toThrow();
    const persist = vi.fn(async () => true);
    requestPersistentStorage(nav(persist));
    expect(persist).toHaveBeenCalledTimes(1);
  });

  it("ignores a rejection, a throw and a false result", async () => {
    const rejected = vi.fn(async () => {
      throw new Error("denied");
    });
    expect(() => requestPersistentStorage(nav(rejected))).not.toThrow();
    resetPersistentStorageRequest();
    const thrown = vi.fn(() => {
      throw new Error("blocked");
    });
    expect(() => requestPersistentStorage(nav(thrown))).not.toThrow();
    resetPersistentStorageRequest();
    const refused = vi.fn(async () => false);
    expect(() => requestPersistentStorage(nav(refused))).not.toThrow();
    await Promise.resolve();
    expect(rejected).toHaveBeenCalledTimes(1);
    expect(thrown).toHaveBeenCalledTimes(1);
    expect(refused).toHaveBeenCalledTimes(1);
  });
});
