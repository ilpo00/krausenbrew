"use client";

import type { CatalogItem } from "@krausenbrew/catalog";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type Ref } from "react";
import { getOutbox } from "../../../../lib/outbox/browser";
import { startFromIngredient } from "../../../../lib/recipe/start-ingredient";
import recipes from "../../../recipes/recipes.module.css";

export const START_FAILED = "Couldn't start a recipe with this ingredient. Give it another go.";

type ViewProps = { busy: boolean; failed: boolean; notice?: Ref<HTMLParagraphElement>; onStart: () => void; label?: string };

export function StartIngredientButtonView({ busy, failed, notice, onStart, label = "Start a recipe with this" }: ViewProps) {
  return (
    <div>
      <button type="button" className={recipes.primary} aria-disabled={busy ? true : undefined} onClick={onStart}>
        {label}
      </button>
      {failed && (
        <p ref={notice} tabIndex={-1} role="alert" className={recipes.notice}>
          {START_FAILED}
        </p>
      )}
    </div>
  );
}

type Props = { userId: string; item: CatalogItem; label?: string; autoStart?: boolean };

export function StartIngredientButton({ userId, item, label, autoStart = false }: Props) {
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
      const id = await startFromIngredient(getOutbox(userId), item);
      router.replace(`/recipes/${id}`);
    } catch {
      setFailed(true);
      setBusy(false);
      if (autoStart) router.replace(`/ingredients/${item.type}/${item.id}`);
    }
  }

  useEffect(() => {
    if (!autoStart || autoStarted.current) return;
    autoStarted.current = true;
    void start();
  });

  return <StartIngredientButtonView busy={busy} failed={failed} notice={notice} onStart={start} label={label} />;
}
