import { describe, expect, it } from "vitest";
import { hashKey, newKey, PAYLOAD_TEMPLATE } from "./key";
import { parsePayload } from "./payload";

describe("RAPT key", () => {
  it("is long, random and hashed as the database hashes it", async () => {
    expect(newKey()).toMatch(/^[0-9a-f]{48}$/);
    expect(newKey()).not.toBe(newKey());
    expect(await hashKey("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });

  it("gives a template the endpoint understands once RAPT fills it in", () => {
    const filled = PAYLOAD_TEMPLATE.replace("@device_name", "Pill").replace("@gravity", "1048").replace("@temperature", "19");
    expect(parsePayload(filled)).toEqual({ gravity: 1.048, temperature: 19, device: "Pill" });
  });
});
