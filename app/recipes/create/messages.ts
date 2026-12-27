import type { Finding } from "../../../lib/recipe-gen/assemble";
import type { RecipeIntent } from "../../../lib/recipe-gen/intent";
import type { RecipeBody } from "../../../lib/recipe/body";
import type { Numbers } from "../../../lib/recipe/calc";
import { FIT_LABEL, format } from "../../../lib/recipe/style-fit";
import { withUnit } from "../[id]/messages";

export type Draft = {
  body: RecipeBody;
  numbers: Numbers | null;
  findings: Finding[];
  clone: boolean;
  retryCount: number;
  description: string;
  rationale: string;
  targets: RecipeIntent["targets"];
  cloneOf: string | null;
};

export function bodyToSave(draft: Draft): RecipeBody {
  const notes = draft.rationale.trim();
  const base = notes === "" ? draft.body : { ...draft.body, notes };
  if (draft.clone !== true) return base;
  const cloneOf = draft.cloneOf?.trim() ?? "";
  return { ...base, clone: true, cloneOf: cloneOf === "" ? null : cloneOf };
}

export const CLONE_WARNING =
  "Clone recipes are estimates. Breweries don't publish their recipes, so this is our interpretation from public descriptions and brewing knowledge. Brand names belong to their owners; use the recipe for your own homebrewing.";
export const NOT_SWITCHED_ON = "The recipe creator is not switched on yet.";
export const PROMPT_NOTICE =
  "Your description is sent to DeepSeek, an AI model provider, to write the draft. Don't include personal details.";
export const REFERENCE_HINT = "Pasted links are kept as plain text; Krausenbrew never opens them.";
export const DRY_HOP_UNUSED = "Not used: dry hop is out.";
export const SAVE_FAILED = "Couldn't save the draft. Give it another go.";
export const GENERIC_ERROR = "Something went wrong. Give it another go.";

const UNUSABLE_DRAFT = "The creator couldn't write a usable draft. Rephrase your description and try again.";

const MESSAGES: Record<string, string> = {
  daily_limit: "You've reached today's limit of 20 drafts. Try again tomorrow.",
  global_limit: "The recipe creator has reached its monthly limit. Try again later.",
  model_timeout: "The creator took too long to write a draft. Try again.",
  model_failed: UNUSABLE_DRAFT,
  invalid_intent: UNUSABLE_DRAFT,
  unauthenticated: "Your session has ended. Sign in again, then generate.",
  not_configured: NOT_SWITCHED_ON,
};

type Problem = { path: string; message: string };

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

export function generateErrorMessage(json: unknown): string {
  const error = isRecord(json) ? json.error : undefined;
  if (error === "invalid_request" && isRecord(json) && Array.isArray(json.problems)) {
    const problems = (json.problems as Problem[]).map(({ path, message }) => (path ? `${path}: ${message}` : message));
    return `Check the form. ${problems.join(" ")}`;
  }
  return typeof error === "string" && Object.hasOwn(MESSAGES, error) ? MESSAGES[error] : GENERIC_ERROR;
}

const TARGET_UNIT = { og: null, ibu: "IBU", ebc: "EBC" } as const;
const SOLVER = { og: "the grain amounts for OG", colour: "the grain amounts for colour", ibu: "the hop amounts for bitterness" };

export function findingText(finding: Finding): string {
  switch (finding.kind) {
    case "unresolved": {
      const matches = finding.matches.length > 0 ? `Close matches: ${finding.matches.join(", ")}.` : "No close matches.";
      return `The ${finding.line} "${finding.id}" is not in the catalogue or your library, so it was left out. ${matches}`;
    }
    case "unresolved-style":
      return `The style "${finding.id}" is not in your library, so the draft has no style.`;
    case "solver-null":
      return `The engine couldn't set ${SOLVER[finding.solver]}, so they were left as they were.`;
    case "not-computed":
      return "The engine couldn't compute the numbers for this draft, so the targets were not checked.";
    case "target-miss": {
      const unit = TARGET_UNIT[finding.target];
      const show = (value: number) => (unit ? withUnit(format(finding.target, value), unit) : format(finding.target, value));
      return `${FIT_LABEL[finding.target]} misses its target: aimed at ${show(finding.aimed)}, computed ${show(finding.computed)}.`;
    }
    case "dms":
      return `Pilsner malt is ${Math.round(finding.pilsPercent)} % of the grist with a ${finding.boilTimeMin}-minute boil. A boil under 60 minutes can leave a cooked-corn flavour (DMS).`;
    case "drier-than-yeast":
      return `Mash schedule makes this finish drier than the yeast's rated attenuation. The yeast is rated ${Math.round(finding.yeastPercent)} %; this schedule gives about ${Math.round(finding.effectivePercent)} %.`;
  }
}
