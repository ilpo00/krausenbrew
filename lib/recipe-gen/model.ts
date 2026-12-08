export type RecipeModel = { generate(request: { prompt: string }): Promise<unknown> };

export class FakeModel implements RecipeModel {
  private readonly fixtures: Record<string, unknown>;

  constructor(fixtures: Record<string, unknown>) {
    this.fixtures = fixtures;
  }

  async generate(request: { prompt: string }): Promise<unknown> {
    if (!Object.hasOwn(this.fixtures, request.prompt)) throw new Error(`No fixture for prompt "${request.prompt}"`);
    return structuredClone(this.fixtures[request.prompt]);
  }
}
