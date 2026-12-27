import { CHOICE_SENTENCES, type Selections } from "./selections";

export type IngredientReference = { id: string; maxG?: number };
export type RequestReferences = { text?: string; recipeIds?: string[]; ingredients?: IngredientReference[] };
export type ParsedRequest = {
  prompt: string;
  dryHopGPerL: number;
  boilTimeMin?: number;
  selections?: Selections;
  references: RequestReferences;
};
export type RequestProblem = { path: string; message: string };
export type RequestParse = { ok: true; request: ParsedRequest } | { ok: false; problems: RequestProblem[] };

const PROMPT_MAX = 1000;
const TEXT_MAX = 4000;
const RECIPE_IDS_MAX = 5;
const INGREDIENTS_MAX = 20;
const INGREDIENT_ID_MAX = 100;
const MAX_G = 100_000;
const REFERENCES_MAX_BYTES = 16_000;
const DRY_HOP_G_PER_L_MIN = 0.5;
const DRY_HOP_G_PER_L_MAX = 20;
const BOIL_TIME_MIN = 30;
const BOIL_TIME_MAX = 90;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Fields = Record<string, unknown>;

const isRecord = (value: unknown): value is Fields => typeof value === "object" && value !== null && !Array.isArray(value);
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

export function parseGenerateRequest(json: unknown): RequestParse {
  const problems: RequestProblem[] = [];
  const problem = (path: string, message: string) => problems.push({ path, message });
  const keys = (value: Fields, path: string, allowed: readonly string[]) => {
    for (const key of Object.keys(value)) if (!allowed.includes(key)) problem(path === "" ? key : `${path}.${key}`, "Unknown key.");
  };

  if (!isRecord(json)) return { ok: false, problems: [{ path: "", message: "Must be an object." }] };
  keys(json, "", ["prompt", "dryHopGPerL", "boilTimeMin", "selections", "references"]);

  const { prompt, dryHopGPerL, boilTimeMin, selections } = json;
  if (typeof prompt !== "string" || prompt.length > PROMPT_MAX || prompt.trim() === "") {
    problem("prompt", `Must be text of 1 to ${PROMPT_MAX} characters.`);
  }
  if (!finite(dryHopGPerL) || dryHopGPerL < DRY_HOP_G_PER_L_MIN || dryHopGPerL > DRY_HOP_G_PER_L_MAX) {
    problem("dryHopGPerL", `Must be a number from ${DRY_HOP_G_PER_L_MIN} to ${DRY_HOP_G_PER_L_MAX}.`);
  }
  const wholeBoil = typeof boilTimeMin === "number" && Number.isInteger(boilTimeMin);
  if (boilTimeMin !== undefined && !(wholeBoil && boilTimeMin >= BOIL_TIME_MIN && boilTimeMin <= BOIL_TIME_MAX)) {
    problem("boilTimeMin", `Must be whole minutes from ${BOIL_TIME_MIN} to ${BOIL_TIME_MAX}.`);
  }

  if (selections !== undefined && !isRecord(selections)) {
    problem("selections", "Must be an object.");
  } else if (selections !== undefined) {
    keys(selections, "selections", Object.keys(CHOICE_SENTENCES));
    for (const [id, sentences] of Object.entries(CHOICE_SENTENCES)) {
      const allowed = Object.keys(sentences);
      if (Object.hasOwn(selections, id) && !allowed.includes(selections[id] as string)) {
        problem(`selections.${id}`, `Must be one of ${allowed.join(", ")}.`);
      }
    }
  }

  const references = json.references ?? {};
  if (!isRecord(references)) {
    problem("references", "Must be an object.");
  } else {
    keys(references, "references", ["text", "recipeIds", "ingredients"]);
    const { text, recipeIds, ingredients } = references;
    if (text !== undefined && (typeof text !== "string" || text.length > TEXT_MAX)) {
      problem("references.text", `Must be text of at most ${TEXT_MAX} characters.`);
    }
    if (recipeIds !== undefined) {
      if (!Array.isArray(recipeIds) || recipeIds.length > RECIPE_IDS_MAX) {
        problem("references.recipeIds", `Must be a list of at most ${RECIPE_IDS_MAX} recipe ids.`);
      } else {
        recipeIds.forEach((id, index) => {
          if (typeof id !== "string" || !UUID.test(id)) problem(`references.recipeIds[${index}]`, "Must be a recipe id.");
        });
      }
    }
    if (ingredients !== undefined) {
      if (!Array.isArray(ingredients) || ingredients.length > INGREDIENTS_MAX) {
        problem("references.ingredients", `Must be a list of at most ${INGREDIENTS_MAX} ingredients.`);
      } else {
        ingredients.forEach((item, index) => {
          const path = `references.ingredients[${index}]`;
          if (!isRecord(item)) return problem(path, "Must be an object.");
          keys(item, path, ["id", "maxG"]);
          if (typeof item.id !== "string" || item.id.length < 1 || item.id.length > INGREDIENT_ID_MAX) {
            problem(`${path}.id`, `Must be an id of 1 to ${INGREDIENT_ID_MAX} characters.`);
          }
          if (item.maxG !== undefined && !(finite(item.maxG) && item.maxG > 0 && item.maxG <= MAX_G)) {
            problem(`${path}.maxG`, `Must be above 0 and at most ${MAX_G} g.`);
          }
        });
      }
    }
  }

  if (problems.length > 0) return { ok: false, problems };
  if (new TextEncoder().encode(JSON.stringify(references)).length > REFERENCES_MAX_BYTES) {
    return { ok: false, problems: [{ path: "references", message: `Must fit in ${REFERENCES_MAX_BYTES} bytes.` }] };
  }
  return {
    ok: true,
    request: {
      prompt: (prompt as string).trim(),
      dryHopGPerL: dryHopGPerL as number,
      ...(boilTimeMin !== undefined && { boilTimeMin: boilTimeMin as number }),
      ...(selections !== undefined && { selections: selections as Selections }),
      references: references as RequestReferences,
    },
  };
}

export const STYLE_ORIGIN_WORDS = [
  "Belgian",
  "English",
  "American",
  "German",
  "Czech",
  "Irish",
  "Scottish",
  "British",
  "Japanese",
  "Bavarian",
] as const;

const STYLE_ORIGIN = new Set(STYLE_ORIGIN_WORDS.map((word) => word.toLowerCase()));

export function isCloneRequest(prompt: string): boolean {
  if (/\b(clone|copycat|tastes? like)\b/i.test(prompt)) return true;
  return [...prompt.matchAll(/\b[Ll]ike\s+(\p{Lu}\p{L}*)/gu)].some(([, word]) => !STYLE_ORIGIN.has(word.toLowerCase()));
}
