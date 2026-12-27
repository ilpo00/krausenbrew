"use client";

import { useEffect, useRef, useState } from "react";
import { useWakeLock } from "../batches/[id]/brew-day/use-wake-lock";
import { createClient } from "../../lib/supabase/browser";
import { listTaps, type TapBeer } from "../../lib/tap/repository";
import { startRefresh } from "./refresh";
import { DISPLAY_ID, EXIT_ID, ServingView } from "./serving-view";
import { ServingViewV2 } from "./serving-view-v2";

export function ServingScreen({ initial, v2 = false }: { initial: TapBeer[] | null; v2?: boolean }) {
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

  const View = v2 ? ServingViewV2 : ServingView;
  return <View beers={beers} display={display} failed={failed} onDisplay={() => setDisplay(true)} onExit={() => setDisplay(false)} />;
}
