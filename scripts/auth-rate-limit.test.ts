import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { tomlSection } from "./toml-section";

const source = process.env.SUPABASE_AUTH_CONTAINER;
const throttled = `krausenbrew_auth_throttled_${randomUUID()}`;
let baseUrl = "";

const docker = (args: string[], env = process.env) =>
  execFileSync("docker", args, { encoding: "utf8", env, stdio: ["ignore", "pipe", "pipe"] }).trim();

const inspect = (container: string, path: string) =>
  JSON.parse(docker(["container", "inspect", "--format", `{{json ${path}}}`, container]));

const containerEnv = (container: string): Record<string, string> =>
  Object.fromEntries(
    (inspect(container, ".Config.Env") as string[]).map((entry) => {
      const split = entry.indexOf("=");
      return [entry.slice(0, split), entry.slice(split + 1)];
    }),
  );

function startThrottled(container: string) {
  const env: Record<string, string> = { ...containerEnv(container), GOTRUE_RATE_LIMIT_HEADER: "X-Forwarded-For" };
  delete env.PATH;
  const [network] = Object.keys(inspect(container, ".NetworkSettings.Networks"));
  docker(
    [
      "run", "--detach", "--name", throttled, "--network", network, "--publish", "127.0.0.1::9999",
      ...Object.keys(env).flatMap((name) => ["--env", name]),
      inspect(container, ".Config.Image"),
    ],
    { ...process.env, ...env },
  );
  return `http://${docker(["port", throttled, "9999/tcp"])}`;
}

async function waitForHealth() {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    const healthy = await fetch(`${baseUrl}/health`).then((res) => res.ok, () => false);
    if (healthy) return;
    await sleep(100);
  }
  throw new Error("The throttled auth container did not become healthy in 30 seconds");
}

async function postWrongCode(address: string) {
  const res = await fetch(`${baseUrl}/verify`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Forwarded-For": address },
    body: JSON.stringify({ type: "email", email: "otp-guess@example.com", token: "000000" }),
  });
  return { status: res.status, errorCode: (await res.json()).error_code as string };
}

async function guessUntilThrottled(address: string) {
  const replies = [];
  while (replies.length < 45) {
    replies.push(await postWrongCode(address));
    if (replies.at(-1)!.status === 429) break;
  }
  return replies;
}

describe.skipIf(source === undefined)("sign-in code rate limit", () => {
  beforeAll(async () => {
    baseUrl = startThrottled(source!);
    await waitForHealth();
  }, 60_000);

  afterAll(() => {
    docker(["rm", "--force", "--volumes", throttled]);
  });

  it("repeated wrong codes from one address get a 429", async () => {
    const replies = await guessUntilThrottled("203.0.113.1");
    const statuses = replies.map((reply) => reply.status);
    console.log(`Wrong codes from one address: ${statuses.join(" ")} (${replies.at(-1)!.errorCode})`);
    expect(statuses.slice(0, 30)).toEqual(Array(30).fill(403));
    expect(replies.at(-1)).toEqual({ status: 429, errorCode: "over_request_rate_limit" });
  }, 30_000);

  it("the throttled container runs with the pinned verification limit", () => {
    const pinned = tomlSection(readFileSync("supabase/config.toml", "utf8"), "auth.rate_limit").token_verifications;
    expect(containerEnv(throttled).GOTRUE_RATE_LIMIT_VERIFY).toBe(pinned);
  });

  it("another address is not throttled", async () => {
    const replies = await guessUntilThrottled("203.0.113.2");
    expect(replies.at(-1)!.status).toBe(429);
    expect((await postWrongCode("203.0.113.3")).status).toBe(403);
  }, 30_000);
});
