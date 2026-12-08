"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { recordHomeContinue } from "../lib/home/events";
import { localIsNewer } from "../lib/home/overlay";
import type { OwnLibrary } from "../lib/library/repository";
import { getOutbox } from "../lib/outbox/browser";
import { TABLE, validateRecipeBody, withWater, type RecipeBody } from "../lib/recipe/body";
import { computeNumbers } from "../lib/recipe/calc";
import type { EquipmentOption, LatestRecipe } from "../lib/recipe/repository";
import { numberRows } from "./recipes/[id]/number-rows";
import styles from "./dashboard.module.css";

type FoundRecipe = Extract<LatestRecipe, { status: "found" }>;

type ViewProps = {
  recipe: FoundRecipe;
  local: RecipeBody | null;
  equipment: EquipmentOption[];
  styles: OwnLibrary["styles"];
  onOpen?: () => void;
};

const STRIP: Record<string, string> = {
  og: "OG",
  fg: "FG",
  abv: "ABV",
  ibu: "IBU",
  ebc: "Colour",
  "pre-boil": "Pre-boil",
  "post-boil": "Post-boil",
};

export function ContinueRecipeView({ recipe, local, equipment, styles: library, onOpen }: ViewProps) {
  const body = local ?? recipe.body;
  const name = local ? local.name : recipe.name;
  const styleId = local ? local.styleId : recipe.styleId;
  const styleName = library.find((style) => style.id === styleId)?.name ?? "No style";
  const numbers = computeNumbers(body, equipment.find((profile) => profile.id === body.equipmentProfileId)?.body ?? null);
  return (
    <section className={styles.panel} aria-labelledby="continue-title">
      <h2 id="continue-title" className={styles.title}>
        Continue
      </h2>
      <h3 className={styles.name}>{name}</h3>
      <p className={styles.meta}>{styleName}</p>
      {numbers ? (
        <dl className={styles.strip}>
          {numberRows(numbers).flatMap((row) =>
            row.id in STRIP ? (
              <div key={row.id}>
                <dt>{STRIP[row.id]}</dt>
                <dd>{row.value}</dd>
              </div>
            ) : [],
          )}
        </dl>
      ) : (
        <p className={styles.text}>Open the recipe to see its numbers.</p>
      )}
      <p className={styles.links}>
        <Link href={`/recipes/${recipe.id}`} className={styles.link} onClick={onOpen}>
          Open recipe
        </Link>
        <Link href="/recipes" className={styles.link}>
          All recipes
        </Link>
      </p>
    </section>
  );
}

export function ContinueRecipe({ userId, ...props }: Omit<ViewProps, "local" | "onOpen"> & { userId: string }) {
  const { id, version } = props.recipe;
  const [local, setLocal] = useState<RecipeBody | null>(null);

  useEffect(() => {
    let cancelled = false;
    getOutbox(userId)
      ?.peekDraft(TABLE, id)
      .then(
        (draft) => {
          if (!cancelled && draft && localIsNewer(version, draft) && validateRecipeBody(draft.body)) setLocal(withWater(draft.body));
        },
        () => undefined,
      );
    return () => {
      cancelled = true;
    };
  }, [userId, id, version]);

  return <ContinueRecipeView {...props} local={local} onOpen={() => void recordHomeContinue(getOutbox(userId), id)} />;
}
