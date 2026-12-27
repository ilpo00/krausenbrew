import type { EquipmentBody } from "../equipment/body";
import type { OwnLibrary } from "../library/repository";
import { assembleRecipe, type Assembly, type Finding } from "./assemble";
import { validateIntent, type IntentProblem, type RecipeIntent } from "./intent";
import { ModelTimeoutError, unwrapReply, type GenerateReferences, type ModelUsage, type RecipeModel } from "./model";
import type { Selections } from "./selections";

export type Attempt = { intent: RecipeIntent; assembly: Assembly } | { problems: IntentProblem[] } | { error: "model_failed" | "model_timeout" };

export type AttemptsInput = {
  model: RecipeModel;
  prompt: string;
  references: GenerateReferences;
  equipment: EquipmentBody;
  own: OwnLibrary;
  dryHopGPerL: number;
  boilTimeMin?: number;
  choices?: string[];
  dryHop?: Selections["dryHop"];
};

export const RETRY_KINDS: Finding["kind"][] = ["target-miss", "unresolved", "unresolved-style"];

export const withBoilTime = (intent: RecipeIntent, boilTimeMin: number | undefined): RecipeIntent =>
  boilTimeMin === undefined
    ? intent
    : {
        ...intent,
        boilTimeMin,
        hops: intent.hops.map((hop) => (hop.role === "boil" && hop.timeMin > boilTimeMin ? { ...hop, timeMin: boilTimeMin } : hop)),
      };

export async function runAttempts({
  model,
  prompt,
  references,
  equipment,
  own,
  dryHopGPerL,
  boilTimeMin,
  choices = [],
  dryHop,
}: AttemptsInput): Promise<{ attempts: Attempt[]; usage: (ModelUsage | null)[] }> {
  const usage: (ModelUsage | null)[] = [];

  const attempt = async (findings?: Finding[]): Promise<Attempt> => {
    let output: unknown;
    try {
      const reply = unwrapReply(
        await model.generate({ prompt, references, ...(choices.length > 0 && { choices }), ...(findings && { findings }) }),
      );
      output = reply.output;
      usage.push(reply.usage);
    } catch (error) {
      usage.push(null);
      return { error: error instanceof ModelTimeoutError ? "model_timeout" : "model_failed" };
    }
    const checked = validateIntent(output);
    if (!checked.ok) return { problems: checked.problems };
    const assembly = assembleRecipe(withBoilTime(checked.intent, boilTimeMin), equipment, { dryHopGPerL, dryHop }, own);
    return { intent: checked.intent, assembly };
  };

  const attempts = [await attempt()];
  const first = attempts[0];
  if ("assembly" in first && first.assembly.findings.some((finding) => RETRY_KINDS.includes(finding.kind))) {
    attempts.push(await attempt(first.assembly.findings));
  }
  return { attempts, usage };
}
