"use client";

import { useEffect, useState, type ComponentType } from "react";
import type { StartIngredientButton } from "./start-button";
import { StartIngredientButtonView } from "./start-button-view";

export function LazyStartIngredientButton(props: Parameters<typeof StartIngredientButton>[0]) {
  const [Loaded, setLoaded] = useState<ComponentType<typeof props> | null>(null);
  useEffect(() => {
    void import("./start-button").then((module) => setLoaded(() => module.StartIngredientButton));
  }, []);
  return Loaded ? <Loaded {...props} /> : <StartIngredientButtonView busy failed={false} onStart={() => {}} label={props.label} />;
}
