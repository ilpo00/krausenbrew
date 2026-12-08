import { describe, expect, it } from "vitest";
import { startGoogle } from "./sign-in-methods";

function fakeGoogle(next?: string) {
  const order: string[] = [];
  const cookies: string[] = [];
  let redirectTo = "";
  const result = startGoogle(
    {
      auth: {
        signInWithOAuth: async (credentials) => {
          order.push("oauth");
          redirectTo = credentials.options.redirectTo;
          return { error: null };
        },
      },
    },
    "http://localhost:3000",
    {
      next,
      writeCookie: (cookie) => {
        order.push("cookie");
        cookies.push(cookie);
      },
    },
  );
  return { result, order, cookies, redirectTo: () => redirectTo };
}

describe("startGoogle", () => {
  it("writes the kb_next cookie before leaving and keeps redirectTo on /auth/callback", async () => {
    const google = fakeGoogle("/starters/x?start=1");
    await google.result;
    expect(google.order).toEqual(["cookie", "oauth"]);
    expect(google.cookies).toEqual(["kb_next=%2Fstarters%2Fx%3Fstart%3D1; Path=/auth/callback; Max-Age=600; SameSite=Lax"]);
    expect(google.redirectTo()).toBe("http://localhost:3000/auth/callback");
  });

  it("writes the /recipes cookie without a next", async () => {
    const google = fakeGoogle();
    await google.result;
    expect(google.cookies).toEqual(["kb_next=%2Frecipes; Path=/auth/callback; Max-Age=600; SameSite=Lax"]);
    expect(google.redirectTo()).toBe("http://localhost:3000/auth/callback");
  });
});
