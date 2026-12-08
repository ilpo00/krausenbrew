"use client";

import type { Starter } from "@krausenbrew/catalog";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type Ref } from "react";
import { getOutbox } from "../../../lib/outbox/browser";
import { copyStarter } from "../../../lib/recipe/copy-starter";
import recipes from "../../recipes/recipes.module.css";

export const START_FAILED = "Couldn't start a recipe from this starter. Give it another go.";

type ViewProps = { busy: boolean; failed: boolean; notice?: Ref<HTMLParagraphElement>; onStart: () => void };

export function StartButtonView({ busy, failed, notice, onStart }: ViewProps) {
  return (
    <div>
      <button type="button" className={recipes.primary} aria-disabled={busy ? true : undefined} onClick={onStart}>
        Start from this
      </button>
      {failed && (
        <p ref={notice} tabIndex={-1} role="alert" className={recipes.notice}>
          {START_FAILED}
        </p>
      )}
    </div>
  );
}

type Props = { userId: string; starter: Starter; autoStart?: boolean };

export function StartButton({ userId, starter, autoStart = false }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const notice = useRef<HTMLParagraphElement>(null);
  const autoStarted = useRef(false);

  useEffect(() => {
    if (failed) notice.current?.focus();
  }, [failed]);

  async function start() {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    try {
      const id = await copyStarter(getOutbox(userId), starter);
      router.replace(`/recipes/${id}`);
    } catch {
      setFailed(true);
      setBusy(false);
      if (autoStart) router.replace(`/starters/${starter.slug}`);
    }
  }

  useEffect(() => {
    if (!autoStart || autoStarted.current) return;
    autoStarted.current = true;
    void start();
  });

  return <StartButtonView busy={busy} failed={failed} notice={notice} onStart={start} />;
}
