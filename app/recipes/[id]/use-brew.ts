import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { DocStatus } from "../../../lib/outbox/types";
import { TEXT, reasonText } from "./messages";

export type BrewResult =
  | { ok: true; id: string }
  | { ok: false; reason: "failed" }
  | { ok: false; reason: "unsaved"; save: DocStatus };

type Problem = Extract<BrewResult, { ok: false }>;

export type BrewRun = { busy: boolean; problem: Problem | null; start: () => Promise<BrewResult | null>; clear: () => void };

export type BrewInput = { canBrew: boolean; readOnly: boolean; run: BrewRun };

export function useBrewRun(brew: () => Promise<BrewResult>): BrewRun {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const running = useRef(false);

  async function start() {
    if (running.current) return null;
    running.current = true;
    setBusy(true);
    setProblem(null);
    let result: BrewResult;
    try {
      result = await brew();
    } catch {
      result = { ok: false, reason: "failed" };
    }
    if (result.ok) {
      router.push(`/batches/${result.id}`);
      return result;
    }
    running.current = false;
    setProblem(result);
    setBusy(false);
    return result;
  }

  return { busy, problem, start, clear: () => setProblem(null) };
}

function failureText(problem: Problem): string {
  if (problem.reason === "failed") return TEXT.brewFailed;
  const { status, reason } = problem.save;
  if (status === "rejected") return TEXT.brewUnsaved(reasonText(reason));
  return TEXT.brewUnsaved(status === "auth-required" ? TEXT.brewSignIn : TEXT.brewUnreached);
}

export function useBrew({ canBrew, readOnly, run }: BrewInput) {
  const { busy, problem } = run;
  const notice = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (problem) notice.current?.focus();
  }, [problem]);

  return {
    start: () => {
      if (!busy && canBrew && !readOnly) void run.start();
    },
    notice,
    label: busy ? TEXT.brewStarting : TEXT.brewThis,
    disabled: busy || !canBrew || readOnly,
    reason: readOnly ? TEXT.brewReadOnly : canBrew ? null : TEXT.brewNeedsNumbers,
    failure: problem === null ? null : failureText(problem),
  };
}
