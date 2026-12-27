import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { TEXT } from "./messages";

export type BrewResult = { ok: true; id: string } | { ok: false; reason: "unsaved" | "failed" };

export type BrewInput = { canBrew: boolean; readOnly: boolean; brew: () => Promise<BrewResult> };

export function useBrew({ canBrew, readOnly, brew }: BrewInput) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<"unsaved" | "failed" | null>(null);
  const notice = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (problem) notice.current?.focus();
  }, [problem]);

  async function start() {
    if (busy || !canBrew || readOnly) return;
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
      return;
    }
    setProblem(result.reason);
    setBusy(false);
  }

  return {
    start,
    notice,
    label: busy ? TEXT.brewStarting : TEXT.brewThis,
    disabled: busy || !canBrew || readOnly,
    reason: readOnly ? TEXT.brewReadOnly : canBrew ? null : TEXT.brewNeedsNumbers,
    failure: problem === null ? null : problem === "unsaved" ? TEXT.brewUnsaved : TEXT.brewFailed,
  };
}
