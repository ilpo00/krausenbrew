import { catalog } from "@krausenbrew/catalog";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PRESET } from "../equipment/preset";
import type { Finding } from "./assemble";
import { runAttempts } from "./attempts";
import { buildSystemPrompt, DEEPSEEK_MAX_TOKENS, DEEPSEEK_TIMEOUT_MS, DEEPSEEK_URL, DeepSeekModel } from "./deepseek";
import { STOUT } from "./fixtures";
import { HOP_ROLES } from "./intent";
import { ModelTimeoutError } from "./model";

const KEY = "sk-test-0123456789abcdef";
const SECRET_BODY = "planted-response-body-text";

const reply = (content: string, usage?: unknown) =>
  new Response(JSON.stringify({ choices: [{ message: { role: "assistant", content } }], ...(usage !== undefined && { usage }) }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });

const stubFetch = (response: () => Promise<Response>) => vi.fn<typeof fetch>(() => response());

const request = { prompt: "a dry stout", references: { text: "Roasty and dry, like a pub stout." } };

type Sent = { url: string; init: RequestInit; body: Record<string, unknown>; messages: { role: string; content: string }[] };

function sent(fetcher: ReturnType<typeof stubFetch>, call = 0): Sent {
  const [url, init] = fetcher.mock.calls[call] as [string, RequestInit];
  const body = JSON.parse(init.body as string);
  return { url, init, body, messages: body.messages };
}

afterEach(() => vi.restoreAllMocks());

describe("DeepSeekModel request", () => {
  it("posts once to the chat completions URL in JSON mode with the bearer key and a signal", async () => {
    const fetcher = stubFetch(async () => reply(JSON.stringify(STOUT)));
    await new DeepSeekModel({ apiKey: KEY, fetch: fetcher }).generate(request);
    expect(fetcher).toHaveBeenCalledTimes(1);
    const { url, init, body } = sent(fetcher);
    expect(url).toBe("https://api.deepseek.com/chat/completions");
    expect(url).toBe(DEEPSEEK_URL);
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({ Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" });
    expect(Object.keys(body).sort()).toEqual(["max_tokens", "messages", "model", "response_format", "stream"]);
    expect(body.model).toBe("deepseek-flash");
    expect(body.response_format).toEqual({ type: "json_object" });
    expect(body.stream).toBe(false);
    expect(body).not.toHaveProperty("temperature");
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("sends max_tokens equal to the exported constant of 8192", async () => {
    const fetcher = stubFetch(async () => reply(JSON.stringify(STOUT)));
    await new DeepSeekModel({ apiKey: KEY, fetch: fetcher }).generate(request);
    expect(DEEPSEEK_MAX_TOKENS).toBe(8192);
    expect(sent(fetcher).body.max_tokens).toBe(DEEPSEEK_MAX_TOKENS);
  });

  it("sends one system and one user message carrying the prompt and references", async () => {
    const fetcher = stubFetch(async () => reply(JSON.stringify(STOUT)));
    const references = { ...request.references, ingredients: [{ id: "citra", maxG: 50 }] };
    await new DeepSeekModel({ apiKey: KEY, fetch: fetcher }).generate({ prompt: request.prompt, references });
    const { messages } = sent(fetcher);
    expect(messages.map((message) => message.role)).toEqual(["system", "user"]);
    expect(messages[0].content).toBe(buildSystemPrompt(undefined));
    expect(messages[1].content).toContain("a dry stout");
    expect(messages[1].content).toContain("Roasty and dry, like a pub stout.");
    expect(JSON.parse(messages[1].content)).toEqual({ prompt: "a dry stout", references });
  });
});

describe("DeepSeekModel choices", () => {
  it("adds choices to the user message in one fetch when present, and leaves the message unchanged when absent", async () => {
    const fetcher = stubFetch(async () => reply(JSON.stringify(STOUT)));
    const model = new DeepSeekModel({ apiKey: KEY, fetch: fetcher });
    await model.generate({ ...request, choices: ["Make the body fuller than is typical for the style."] });
    expect(fetcher).toHaveBeenCalledTimes(1);
    await model.generate(request);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(JSON.parse(sent(fetcher, 0).messages[1].content)).toEqual({
      ...request,
      choices: ["Make the body fuller than is typical for the style."],
    });
    expect(sent(fetcher, 1).messages[1].content).toBe(JSON.stringify(request));
  });
});

describe("buildSystemPrompt", () => {
  const prompt = buildSystemPrompt();

  it("asks for a short description and rationale and lets a choice win over the prompt", () => {
    const line = (key: string) => prompt.split("\n").find((item) => item.startsWith(`- ${key}:`));
    expect(line("description")).toMatch(/two or three sentences.*what the beer is and its style.*no figures/);
    expect(line("rationale")).toContain("at most 400 characters");
    expect(prompt).toContain("when a choice and the prompt disagree, the choice wins");
  });

  it("names JSON mode, the intent keys, hop roles, refusal and no amounts", () => {
    for (const word of ["JSON", "sharePercent", "clone_of", "boilTimeMin", "refusal", "targets", "temperatureC", ...HOP_ROLES]) {
      expect(prompt).toContain(word);
    }
    expect(prompt).toMatch(/Never give amounts/);
  });

  it("explains the lowest mash step without giving the slope or centre", () => {
    for (const phrase of ["59 up to (not including) 72.5", "67 to 68", "finish drier", "66 to 68", "dry styles"]) {
      expect(prompt.toLowerCase()).toContain(phrase.toLowerCase());
    }
    expect(prompt).not.toContain("0.0225");
    expect(prompt).not.toContain("67.5");
  });

  it("forbids figures in the rationale and allows times in minutes, on the first attempt and the retry", () => {
    const rule =
      "State no figures in it: no OG or FG, ABV, IBU, colour (EBC or SRM), volume, mass or temperature, and no percentages. Times in minutes are allowed.";
    const line = (text: string) => text.split("\n").find((item) => item.startsWith("- rationale:"));
    expect(line(prompt)).toContain(rule);
    expect(line(buildSystemPrompt([{ kind: "not-computed" }]))).toContain(rule);
  });

  it.each(["fermentable", "hop", "yeast"] as const)("lists every %s id from the catalogue", (type) => {
    const ids = catalog.filter((item) => item.type === type).map((item) => item.id);
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) expect(prompt).toContain(`- ${id}:`);
  });

  it("adds a retry section only when there are findings", () => {
    expect(buildSystemPrompt([])).toBe(prompt);
    expect(prompt).not.toContain("previous draft");
    const findings: Finding[] = [
      { kind: "unresolved", line: "hop", id: "mosiac", matches: ["mosaic"] },
      { kind: "target-miss", target: "ebc", aimed: 3, computed: 70 },
      { kind: "solver-null", solver: "og" },
      { kind: "unresolved-style", id: "my-style" },
    ];
    const retry = buildSystemPrompt(findings);
    expect(retry).toContain("previous draft");
    expect(retry).toContain('"mosiac"');
    expect(retry).toContain("mosaic.");
    expect(retry).toMatch(/ebc target was 3, but the engine computed 70/);
    expect(retry).toMatch(/could not reach the og target/);
    expect(retry).toContain('"my-style"');
  });
});

describe("DeepSeekModel reply", () => {
  it("returns the parsed content with usage and cost from the list price", async () => {
    const fetcher = stubFetch(async () => reply(JSON.stringify(STOUT), { prompt_tokens: 1_000_000, completion_tokens: 500_000 }));
    const result = (await new DeepSeekModel({ apiKey: KEY, fetch: fetcher }).generate(request)) as {
      output: unknown;
      usage: { inputTokens: number; outputTokens: number; costUsd: number };
    };
    expect(result.output).toEqual(STOUT);
    expect(result.usage.inputTokens).toBe(1_000_000);
    expect(result.usage.outputTokens).toBe(500_000);
    expect(result.usage.costUsd).toBeCloseTo(0.9, 10);
  });

  it.each([
    ["no usage", undefined],
    ["negative tokens", { prompt_tokens: -1, completion_tokens: 5 }],
    ["missing completion tokens", { prompt_tokens: 10 }],
  ])("returns the parsed content bare with %s", async (_case, usage) => {
    const fetcher = stubFetch(async () => reply(JSON.stringify(STOUT), usage));
    expect(await new DeepSeekModel({ apiKey: KEY, fetch: fetcher }).generate(request)).toEqual(STOUT);
  });
});

const hangUntilAborted: typeof fetch = (_url, init) =>
  new Promise((_resolve, reject) => init?.signal?.addEventListener("abort", () => reject(init.signal?.reason)));

describe("DeepSeekModel failures", () => {
  it.each<[string, string | undefined, typeof fetch, number?]>([
    ["a missing key", undefined, async () => reply("{}")],
    ["an empty key", "", async () => reply("{}")],
    ["a 401 response", KEY, async () => new Response(`{"error":"${SECRET_BODY} ${KEY}"}`, { status: 401 })],
    ["a 500 response", KEY, async () => new Response(SECRET_BODY, { status: 500 })],
    ["a rejecting fetch", KEY, async () => Promise.reject(new Error(`${SECRET_BODY} ${KEY}`))],
    ["a timeout abort", KEY, hangUntilAborted, 5],
    ["a non-JSON body", KEY, async () => new Response(`<html>${SECRET_BODY}</html>`, { status: 200 })],
    ["missing choices", KEY, async () => Response.json({ error: SECRET_BODY })],
    ["content that is not JSON", KEY, async () => reply(`Here is your recipe: ${SECRET_BODY}`)],
  ])("rejects on %s without the key, the body or console output", async (_case, apiKey, fetcher, timeoutMs) => {
    const spy = vi.fn(fetcher);
    const consoles = (["log", "info", "warn", "error", "debug"] as const).map((method) => vi.spyOn(console, method));
    const model = new DeepSeekModel({ apiKey, fetch: spy, ...(timeoutMs !== undefined && { timeoutMs }) });
    const error = await model.generate(request).then(
      () => null,
      (reason: unknown) => reason,
    );
    expect(error).toBeInstanceOf(Error);
    const message = (error as Error).message;
    expect(message).not.toContain(KEY);
    expect(message).not.toContain(SECRET_BODY);
    if (!apiKey) expect(spy).not.toHaveBeenCalled();
    for (const method of consoles) expect(method).not.toHaveBeenCalled();
  });

  it("throws the timeout kind for a TimeoutError abort and a plain error for other failures", async () => {
    const timeout = new DeepSeekModel({ apiKey: KEY, fetch: async () => Promise.reject(new DOMException(`${KEY} ${SECRET_BODY}`, "TimeoutError")) });
    const error = await timeout.generate(request).catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(ModelTimeoutError);
    expect((error as Error).message).not.toContain(KEY);
    expect((error as Error).message).not.toContain(SECRET_BODY);
    const cases = [
      async () => Promise.reject(new Error("network")),
      async () => new Response(SECRET_BODY, { status: 500 }),
      async () => new Response("<html>", { status: 200 }),
      async () => Response.json({}),
    ];
    for (const fetcher of cases) {
      const other = await new DeepSeekModel({ apiKey: KEY, fetch: fetcher }).generate(request).catch((reason: unknown) => reason);
      expect(other).toBeInstanceOf(Error);
      expect(other).not.toBeInstanceOf(ModelTimeoutError);
    }
  });

  it("names the status of a non-2xx answer", async () => {
    const model = new DeepSeekModel({ apiKey: KEY, fetch: async () => new Response(SECRET_BODY, { status: 503 }) });
    await expect(model.generate(request)).rejects.toThrow("DeepSeek answered 503.");
  });

  it("defaults to a 60 s timeout", () => {
    expect(DEEPSEEK_TIMEOUT_MS).toBe(60_000);
  });
});

describe("DeepSeekModel in runAttempts", () => {
  it("ends a reply cut short by max_tokens as model_failed after one call", async () => {
    const cut = JSON.stringify(STOUT).slice(0, 200);
    const fetcher = stubFetch(async () => reply(cut));
    const model = new DeepSeekModel({ apiKey: KEY, fetch: fetcher });
    await expect(model.generate(request)).rejects.toThrow("DeepSeek content is not JSON.");
    expect(fetcher).toHaveBeenCalledTimes(1);
    const { attempts } = await runAttempts({
      model,
      prompt: "a dry stout",
      references: {},
      equipment: PRESET,
      own: { ingredients: [], styles: [] },
      dryHopGPerL: 1,
    });
    expect(attempts).toEqual([{ error: "model_failed" }]);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("turns a timeout into model_timeout", async () => {
    const model = new DeepSeekModel({ apiKey: KEY, fetch: hangUntilAborted, timeoutMs: 5 });
    const { attempts } = await runAttempts({
      model,
      prompt: "a dry stout",
      references: {},
      equipment: PRESET,
      own: { ingredients: [], styles: [] },
      dryHopGPerL: 1,
    });
    expect(attempts).toEqual([{ error: "model_timeout" }]);
  });

  it("turns a failed call into model_failed", async () => {
    const model = new DeepSeekModel({ apiKey: KEY, fetch: async () => new Response(SECRET_BODY, { status: 500 }) });
    const { attempts, usage } = await runAttempts({
      model,
      prompt: "a dry stout",
      references: {},
      equipment: PRESET,
      own: { ingredients: [], styles: [] },
      dryHopGPerL: 1,
    });
    expect(attempts).toEqual([{ error: "model_failed" }]);
    expect(usage).toEqual([null]);
  });
});
