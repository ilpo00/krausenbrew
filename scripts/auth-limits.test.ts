import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { tomlSection } from "./toml-section";

const config = readFileSync("supabase/config.toml", "utf8");
const doc = readFileSync("docs/features/auth.md", "utf8");
const rateLimit = tomlSection(config, "auth.rate_limit");
const email = tomlSection(config, "auth.email");

describe("sign-in abuse limits", () => {
  it("config.toml pins each limit in its section", () => {
    expect(rateLimit).toMatchObject({ token_verifications: "30", sign_in_sign_ups: "30", email_sent: "2" });
    expect(email).toMatchObject({ max_frequency: '"1s"' });
  });

  it("the pinned values table in auth.md matches config.toml", () => {
    const table = doc.split("### Pinned values")[1]?.split(/\n##+ /)[0] ?? "";
    const documented = [...table.matchAll(/^\| `(\[.+?\] \w+)` \| `(.+?)` \|/gm)].map(([, key, value]) => [key, value]);
    const pinned = [
      ...Object.entries(rateLimit).map(([key, value]) => [`[auth.rate_limit] ${key}`, value]),
      ["[auth.email] max_frequency", email.max_frequency],
    ];
    expect(documented.sort()).toEqual(pinned.sort());
  });
});
