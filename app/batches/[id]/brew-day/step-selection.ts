export function firstUnticked(stepIds: string[], ticked: string[]): string | null {
  return stepIds.find((id) => !ticked.includes(id)) ?? null;
}

export function nextUnticked(stepIds: string[], ticked: string[], after: string): string | null {
  const start = stepIds.indexOf(after) + 1;
  return firstUnticked([...stepIds.slice(start), ...stepIds.slice(0, start)], ticked);
}

export function lastToUndo(doneHere: string[], ticked: string[]): string | null {
  return doneHere.findLast((id) => ticked.includes(id)) ?? null;
}
