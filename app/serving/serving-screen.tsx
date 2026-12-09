"use client";

import { useEffect, useRef, useState } from "react";
import { useWakeLock } from "../batches/[id]/brew-day/use-wake-lock";
import { createClient } from "../../lib/supabase/browser";
import { listTaps, type TapBeer } from "../../lib/tap/repository";
import { startRefresh } from "./refresh";
import { DISPLAY_ID, EXIT_ID, ServingView } from "./serving-view";

export function ServingScreen({ initial }: { initial: TapBeer[] | null }) {
  const [beers, setBeers] = useState<TapBeer[]>(initial ?? []);
  const [failed, setFailed] = useState(initial === null);
  const [display, setDisplay] = useState(false);
  const moved = useRef(false);

  useWakeLock(true);

  useEffect(
    () =>
      startRefresh(async () => {
        const client = createClient();
        const next = client ? await listTaps(client) : null;
        if (next) setBeers(next);
        setFailed(next === null);
      }),
    [],
  );

  useEffect(() => {
    document.body.dataset.display = String(display);
    if (moved.current) document.getElementById(display ? EXIT_ID : DISPLAY_ID)?.focus();
    moved.current = true;
    return () => {
      delete document.body.dataset.display;
    };
  }, [display]);

  return <ServingView beers={beers} display={display} failed={failed} onDisplay={() => setDisplay(true)} onExit={() => setDisplay(false)} />;
}
