"use client";

import type { Ref } from "react";
import recipes from "../../recipes/recipes.module.css";

export const START_FAILED = "Couldn't start a recipe from this starter. Give it another go.";

type ViewProps = { busy: boolean; failed: boolean; notice?: Ref<HTMLParagraphElement>; onStart: () => void };

export function StartButtonView({ busy, failed, notice, onStart }: ViewProps) {
  return (
    <div>
      <button type="button" className={recipes.primary} aria-disabled={busy ? true : undefined} onClick={onStart}>
        Start from this
      </button>
      {failed && (
        <p ref={notice} tabIndex={-1} role="alert" className={recipes.notice}>
          {START_FAILED}
        </p>
      )}
    </div>
  );
}
