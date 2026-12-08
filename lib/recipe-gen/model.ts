import type { RecipeBody } from "../recipe/body";
import type { Finding } from "./assemble";
import type { IngredientReference } from "./request";

export type GenerateReferences = {
  text?: string;
  recipes?: { id: string; body: RecipeBody }[];
  ingredients?: IngredientReference[];
};

export type GenerateRequest = { prompt: string; references: GenerateReferences; findings?: Finding[] };

export type RecipeModel = { generate(request: GenerateRequest): Promise<unknown> };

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
