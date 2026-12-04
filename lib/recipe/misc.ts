import { MISC_MAX_LINES, miscStageHasTime, withMisc, type MiscLine, type RecipeBody } from "./body";

export function addMiscLine(body: RecipeBody, id: string): RecipeBody {
  const misc = withMisc(body).misc;
  if (misc.length >= MISC_MAX_LINES) return body;
  const line: MiscLine = { id, name: "New addition", amount: 1, unit: "g", stage: "boil", timeMin: null, notes: "" };
  return { ...body, misc: [...misc, line] };
}

export function updateMiscLine(body: RecipeBody, id: string, patch: Partial<Omit<MiscLine, "id">>): RecipeBody {
  const misc = withMisc(body).misc;
  return {
    ...body,
    misc: misc.map((line) => {
      if (line.id !== id) return line;
      const next = { ...line, ...patch, unit: line.unit };
      return miscStageHasTime(next.stage) ? next : { ...next, timeMin: null };
    }),
  };
}

export function removeMiscLine(body: RecipeBody, id: string): RecipeBody {
  const misc = withMisc(body).misc;
  if (!misc.some((line) => line.id === id)) return body;
  return { ...body, misc: misc.filter((line) => line.id !== id) };
}
