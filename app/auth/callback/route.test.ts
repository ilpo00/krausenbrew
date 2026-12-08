import { beforeEach, describe, expect, it, vi } from "vitest";

const exchangeCodeForSession = vi.fn();
vi.mock("../../../lib/supabase/server", () => ({
  createClient: async () => ({ auth: { exchangeCodeForSession } }),
}));

import { GET } from "./route";

const call = (query: string, cookie?: string) =>
  GET(new Request(`http://localhost:3000/auth/callback${query}`, cookie === undefined ? undefined : { headers: { cookie } }));
const CLEARED = "kb_next=; Path=/auth/callback; Max-Age=0";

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

  it("follows a same-origin kb_next and clears the cookie", async () => {
    exchangeCodeForSession.mockResolvedValue({ error: null });
    const res = await call("?code=abc", "theme=dark; kb_next=%2Fstarters%2Fcitra-pale-ale%3Fstart%3D1");
    expect(res.headers.get("location")).toBe("http://localhost:3000/starters/citra-pale-ale?start=1");
    expect(res.headers.get("set-cookie")).toBe(CLEARED);
  });

  it.each([["//example.com"], ["https://example.com"], ["/\\example.com"], ["%2F%2Fexample.com"]])(
    "sends kb_next=%s to /recipes",
    async (value) => {
      exchangeCodeForSession.mockResolvedValue({ error: null });
      const res = await call("?code=abc", `kb_next=${value}`);
      expect(res.headers.get("location")).toBe("http://localhost:3000/recipes");
      expect(res.headers.get("set-cookie")).toBe(CLEARED);
    },
  );

  it("redirects to /recipes without the cookie", async () => {
    exchangeCodeForSession.mockResolvedValue({ error: null });
    const res = await call("?code=abc");
    expect(res.headers.get("location")).toBe("http://localhost:3000/recipes");
    expect(res.headers.get("set-cookie")).toBe(CLEARED);
  });

  it("keeps the error redirect and clears kb_next when the callback fails", async () => {
    const cookie = "kb_next=%2Fstarters%2Fcitra-pale-ale%3Fstart%3D1";
    const missing = await call("", cookie);
    expect(missing.headers.get("location")).toBe("http://localhost:3000/sign-in?error=auth");
    expect(missing.headers.get("set-cookie")).toBe(CLEARED);

    exchangeCodeForSession.mockResolvedValue({ error: { code: "bad_code" } });
    const failed = await call("?code=abc", cookie);
    expect(failed.headers.get("location")).toBe("http://localhost:3000/sign-in?error=auth");
    expect(failed.headers.get("set-cookie")).toBe(CLEARED);
  });
});
