import { describe, expect, it } from "vitest";
import { latestByRole, manualReadingRow, parseGravity, toReading, type Reading } from "./reading";

describe("parseGravity", () => {
  it.each([["1.050", 1.05], ["1,012", 1.012], ["0.990", 0.99], ["1.2", 1.2]])("accepts %s", (text, value) => {
    expect(parseGravity(text)).toEqual({ ok: true, value });
  });
  it.each(["", "abc", "0.989", "1.201", "1050", "1.0.5"])("rejects %s", (text) => {
    expect(parseGravity(text)).toEqual({ ok: false });
  });
});

describe("readings", () => {
  const reading = (id: string, role: Reading["role"], measuredAt: string, gravitySg: number | null = 1.05): Reading => ({ id, role, measuredAt, gravitySg });

  it("picks the latest reading per role", () => {
    const list = [
      reading("a", "og", "2026-12-01T10:00:00Z", 1.05),
      reading("b", "og", "2026-12-02T10:00:00Z", 1.052),
      reading("c", "fg", "2026-12-09T10:00:00Z", 1.01),
      reading("d", null, "2026-12-10T10:00:00Z"),
      reading("e", "fg", "2026-12-11T10:00:00Z", null),
    ];
    const latest = latestByRole(list);
    expect(latest.og?.id).toBe("b");
    expect(latest.fg?.id).toBe("c");
    expect(latestByRole([])).toEqual({ og: null, fg: null });
  });

  it("builds a manual row and reads it back", () => {
    const row = manualReadingRow({ batchId: "b1", role: "og", gravitySg: 1.05, measuredAt: "2026-12-04T10:00:00.000Z" });
    expect(row).toEqual({ batch_id: "b1", measured_at: "2026-12-04T10:00:00.000Z", gravity_sg: 1.05, role: "og", source: "manual" });
    expect(toReading(row, "r1")).toEqual({ id: "r1", measuredAt: "2026-12-04T10:00:00.000Z", gravitySg: 1.05, role: "og" });
    expect(toReading({ measured_at: "nope" }, "r2")).toBeNull();
  });
});
