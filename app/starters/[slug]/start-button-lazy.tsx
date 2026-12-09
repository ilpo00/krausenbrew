"use client";

import { useEffect, useState, type ComponentType } from "react";
import type { StartButton } from "./start-button";
import { StartButtonView } from "./start-button-view";

export function LazyStartButton(props: Parameters<typeof StartButton>[0]) {
  const [Loaded, setLoaded] = useState<ComponentType<typeof props> | null>(null);
  useEffect(() => {
    void import("./start-button").then((module) => setLoaded(() => module.StartButton));
  }, []);
  return Loaded ? <Loaded {...props} /> : <StartButtonView busy failed={false} onStart={() => {}} />;
}
