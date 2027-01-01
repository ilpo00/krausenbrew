import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";

const rpc = vi.fn();
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ rpc }) }));

const call = (body: string, key: string | null = "k".repeat(30)) =>
  POST(new Request("http://localhost/api/rapt", { method: "POST", body, headers: key ? { "x-rapt-key": key } : {} }));

describe("POST /api/rapt", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://localhost:54321");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon");
    rpc.mockReset().mockResolvedValue({ data: "saved", error: null });
  });
  afterEach(() => vi.unstubAllEnvs());

  it("passes a reading on", async () => {
    const response = await call('{"device":"Pill","gravity":1048,"temperature":19}');
    expect(response.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("ingest_rapt_reading", {
      p_key: "k".repeat(30),
      p_gravity: 1.048,
      p_temperature: 19,
      p_device: "Pill",
    });
  });

  it("refuses a missing key, a wrong key, a large body and bad JSON", async () => {
    expect((await call("{}", null)).status).toBe(401);
    expect((await call("x".repeat(3000))).status).toBe(413);
    expect((await call("nope")).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
    rpc.mockResolvedValue({ data: "unknown_key", error: null });
    expect((await call("{}")).status).toBe(401);
  });

  it("says so when the database fails", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "boom" } });
    expect((await call("{}")).status).toBe(502);
  });
});
