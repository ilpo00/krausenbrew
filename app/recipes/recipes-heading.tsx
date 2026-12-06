"use client";

import { useEffect, useRef } from "react";
import styles from "./recipes.module.css";

let focusNext = false;

export function focusRecipesHeadingNext(): void {
  focusNext = true;
}

export function RecipesHeading() {
  const ref = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (!focusNext) return;
    focusNext = false;
    ref.current?.focus();
  });

  return (
    <h1 ref={ref} tabIndex={-1} className={styles.title}>
      Your recipes
    </h1>
  );
}
