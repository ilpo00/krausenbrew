import { beforeEach, describe, expect, it, vi } from "vitest";

const exchangeCodeForSession = vi.fn();
vi.mock("../../../lib/supabase/server", () => ({
  createClient: async () => ({ auth: { exchangeCodeForSession } }),
}));

import { GET } from "./route";

const call = (query: string) => GET(new Request(`http://localhost:3000/auth/callback${query}`));

describe("GET /auth/callback", () => {
  beforeEach(() => exchangeCodeForSession.mockReset());

  it("exchanges the code and redirects to /recipes", async () => {
    exchangeCodeForSession.mockResolvedValue({ error: null });
    const res = await call("?code=abc");
    expect(exchangeCodeForSession).toHaveBeenCalledWith("abc");
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost:3000/recipes");
  });

  it("redirects to /sign-in with an error when the exchange fails", async () => {
    exchangeCodeForSession.mockResolvedValue({ error: { code: "bad_code" } });
    const res = await call("?code=abc");
    expect(res.headers.get("location")).toBe("http://localhost:3000/sign-in?error=auth");
  });

  it("redirects to /sign-in with an error when there is no code", async () => {
    const res = await call("");
    expect(exchangeCodeForSession).not.toHaveBeenCalled();
    expect(res.headers.get("location")).toBe("http://localhost:3000/sign-in?error=auth");
  });

  it("reports a cancelled Google consent", async () => {
    const res = await call("?error=access_denied");
    expect(res.headers.get("location")).toBe("http://localhost:3000/sign-in?error=cancelled");
  });

  it("reports closed sign-ups", async () => {
    exchangeCodeForSession.mockResolvedValue({ error: { code: "signup_disabled" } });
    const res = await call("?code=abc");
    expect(res.headers.get("location")).toBe("http://localhost:3000/sign-in?error=closed");
  });
});
