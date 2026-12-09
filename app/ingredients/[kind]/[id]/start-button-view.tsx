"use client";

import type { Ref } from "react";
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
