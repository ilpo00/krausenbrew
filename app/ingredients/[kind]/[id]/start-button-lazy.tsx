"use client";

import dynamic from "next/dynamic";
import { StartIngredientButtonView } from "./start-button-view";

export const LazyStartIngredientButton = dynamic(() => import("./start-button").then((module) => module.StartIngredientButton), {
  ssr: false,
  loading: () => <StartIngredientButtonView busy failed={false} onStart={() => {}} />,
});
