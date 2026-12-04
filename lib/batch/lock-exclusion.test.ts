import { describe, expect, it } from "vitest";
import { createDocLock, lockName } from "../outbox/doc-lock";
import { fakeChannels, fakeLocks, settle } from "../outbox/doc-lock.fakes";
import { TABLE } from "./body";

describe("batch document lock", () => {
  it("is named doc:batch:<id>", () => {
    expect(lockName(TABLE, "b1")).toBe("doc:batch:b1");
  });

  it("makes a batch-page lock and a brew-day lock on the same batch exclude each other", async () => {
    const locks = fakeLocks();
    const createChannel = fakeChannels();
    const batchPage = createDocLock(TABLE, "same", { locks, createChannel });
    const brewDay = createDocLock(TABLE, "same", { locks, createChannel });
    await settle();
    expect([batchPage.state(), brewDay.state()]).toEqual(["held", "blocked"]);
  });

  it("does not exclude a different batch", async () => {
    const locks = fakeLocks();
    const createChannel = fakeChannels();
    const first = createDocLock(TABLE, "one", { locks, createChannel });
    const second = createDocLock(TABLE, "two", { locks, createChannel });
    await settle();
    expect([first.state(), second.state()]).toEqual(["held", "held"]);
  });
});
