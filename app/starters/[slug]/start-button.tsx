"use client";

import type { Starter } from "@krausenbrew/catalog";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { getOutbox } from "../../../lib/outbox/browser";
import { copyStarter } from "../../../lib/recipe/copy-starter";
import { StartButtonView, START_FAILED } from "./start-button-view";

export { StartButtonView, START_FAILED };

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
