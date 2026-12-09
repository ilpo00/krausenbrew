"use client";

import dynamic from "next/dynamic";
import { StartButtonView } from "./start-button-view";

export const LazyStartButton = dynamic(() => import("./start-button").then((module) => module.StartButton), {
  ssr: false,
  loading: () => <StartButtonView busy failed={false} onStart={() => {}} />,
});
