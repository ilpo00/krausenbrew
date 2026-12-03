import { describe, expect, it, vi } from "vitest";
import { PRESET } from "./preset";

vi.mock("../supabase/server", () => ({ createClient: async () => null }));

import { saveEquipment } from "../../app/equipment/actions";

describe("saveEquipment", () => {
  it("rejects an out-of-range body before touching the database", async () => {
    const result = await saveEquipment("id", 1, { ...PRESET, boilOffLPerHour: -1, efficiency: 1.01 });
    expect(result).toEqual({ status: "invalid", errors: { boilOffLPerHour: true, efficiency: true } });
  });

  it("fails without a session", async () => {
    expect(await saveEquipment("id", 1, PRESET)).toEqual({ status: "failed" });
  });
});
