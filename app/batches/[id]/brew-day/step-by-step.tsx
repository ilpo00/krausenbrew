"use client";

import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import type { BatchBody } from "../../../../lib/batch/body";
import { generateSteps } from "../../../../lib/batch/brew-day";
import { brewedRecipe } from "../../../../lib/batch/changes";
import type { ChangeBody } from "./hop-changes";
import type { StatusView } from "./messages";
import { firstUnticked, lastToUndo, nextUnticked } from "./step-selection";
import { StepView } from "./step-view";

type Props = {
  body: BatchBody;
  batchId: string;
  writable: boolean;
  view: StatusView;
  localStoreFailed: boolean;
  lockNotice: ReactNode;
  headingRef: RefObject<HTMLHeadingElement | null>;
  onToggle: (stepId: string, checked: boolean) => void;
  onGrainTemperature: (value: number) => void;
  onChangeBody: ChangeBody;
};

export function StepByStep({ onToggle, ...props }: Props) {
  const { body, headingRef } = props;
  const steps = generateSteps(brewedRecipe(body), body.calc_snapshot, body.grainTemperatureC);
  const stepIds = steps.map((step) => step.id);
  const ticked = body.ticked ?? [];
  const [currentId, setCurrentId] = useState(() => firstUnticked(stepIds, ticked));
  const [doneHere, setDoneHere] = useState<string[]>([]);
  const [listOpen, setListOpen] = useState(false);
  const focusHeading = useRef(false);
  const undoId = lastToUndo(doneHere, ticked);

  useEffect(() => {
    if (!focusHeading.current) return;
    focusHeading.current = false;
    headingRef.current?.focus();
  });

  const show = (stepId: string | null) => {
    focusHeading.current = true;
    setCurrentId(stepId);
    setListOpen(false);
  };

  return (
    <StepView
      {...props}
      steps={steps}
      currentId={currentId}
      canUndo={undoId !== null}
      listOpen={listOpen}
      onToggleList={() => setListOpen((open) => !open)}
      onChoose={show}
      onDone={(stepId) => {
        onToggle(stepId, true);
        setDoneHere((ids) => [...ids, stepId]);
        show(nextUnticked(stepIds, [...ticked, stepId], stepId));
      }}
      onNotDone={(stepId) => onToggle(stepId, false)}
      onUndo={() => {
        if (undoId === null) return;
        onToggle(undoId, false);
        show(undoId);
      }}
    />
  );
}
