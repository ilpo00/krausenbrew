import type { RecipeBody } from "../recipe/body";
import type { Finding } from "./assemble";
import type { IngredientReference } from "./request";

export type GenerateReferences = {
  text?: string;
  recipes?: { id: string; body: RecipeBody }[];
  ingredients?: IngredientReference[];
};

export type GenerateRequest = { prompt: string; references: GenerateReferences; choices?: string[]; findings?: Finding[] };

export type ModelUsage = { inputTokens: number; outputTokens: number; costUsd: number };

export type ModelReply = { output: unknown; usage: ModelUsage };

export type RecipeModel = { generate(request: GenerateRequest): Promise<unknown | ModelReply> };

const USAGE_KEYS = ["inputTokens", "outputTokens", "costUsd"] as const;

const hasExactly = (value: unknown, keys: readonly string[]): value is Record<string, unknown> =>
  typeof value === "object" &&
  value !== null &&
  Object.getPrototypeOf(value) === Object.prototype &&
  Object.keys(value).length === keys.length &&
  keys.every((key) => Object.hasOwn(value, key));

export function unwrapReply(value: unknown): { output: unknown; usage: ModelUsage | null } {
  if (!hasExactly(value, ["output", "usage"])) return { output: value, usage: null };
  const { usage } = value;
  if (!hasExactly(usage, USAGE_KEYS)) return { output: value, usage: null };
  const valid = USAGE_KEYS.every((key) => {
    const amount = usage[key];
    return typeof amount === "number" && Number.isFinite(amount) && amount >= 0;
  });
  return valid ? { output: value.output, usage: usage as ModelUsage } : { output: value, usage: null };
}

export class ModelTimeoutError extends Error {
  constructor() {
    super("DeepSeek request timed out.");
    this.name = "ModelTimeoutError";
  }
}

export class FakeModel implements RecipeModel {
  private readonly fixtures: Record<string, unknown>;

  constructor(fixtures: Record<string, unknown>) {
    this.fixtures = fixtures;
  }

  async generate(request: Pick<GenerateRequest, "prompt">): Promise<unknown> {
    if (!Object.hasOwn(this.fixtures, request.prompt)) throw new Error(`No fixture for prompt "${request.prompt}"`);
    return structuredClone(this.fixtures[request.prompt]);
  }
}
