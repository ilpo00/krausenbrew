"use client";

import type { CatalogItem } from "@krausenbrew/catalog";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { getOutbox } from "../../../../lib/outbox/browser";
import { startFromIngredient } from "../../../../lib/recipe/start-ingredient";
import { StartIngredientButtonView, START_FAILED } from "./start-button-view";

export { StartIngredientButtonView, START_FAILED };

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
