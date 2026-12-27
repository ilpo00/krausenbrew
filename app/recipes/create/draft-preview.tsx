import type { Ref } from "react";
import type { HopLine } from "../../../lib/recipe/body";
import { HOP_USE_LABEL } from "../../../lib/recipe/hop-use";
import { NBSP } from "../../../lib/recipe/fields";
import { amount, hopAmount, kgAmount } from "../../../lib/batch/format";
import { format } from "../../../lib/recipe/style-fit";
import { withUnit } from "../[id]/messages";
import { numberRows } from "../[id]/number-rows";
import { CLONE_WARNING, findingText, type Draft } from "./messages";
import styles from "./recipe-creator.module.css";

const USE_LABEL: Record<HopLine["use"], string> = {
  mash: "Mash",
  firstWort: "First wort",
  ...HOP_USE_LABEL,
};

const kg = (value: number) => (value > 0 && value < 0.01 ? `<${NBSP}0.01${NBSP}kg` : kgAmount(value));
const grams = (value: number) => (value > 0 && value < 0.1 ? `<${NBSP}0.1${NBSP}g` : hopAmount(value));

function hopDetail(hop: HopLine): string {
  if (hop.use === "boil") return `${USE_LABEL.boil}, ${amount(hop.timeMin, "min", 0)}`;
  if (hop.use === "hopStand") {
    const at = hop.temperatureC === null ? "" : ` at ${amount(hop.temperatureC, "°C", 0)}`;
    return `${USE_LABEL.hopStand}, ${amount(hop.timeMin, "min", 0)}${at}`;
  }
  return USE_LABEL[hop.use];
}

export function DraftPreview({ draft, heading }: { draft: Draft; heading?: Ref<HTMLHeadingElement> }) {
  const { body, targets } = draft;
  const aimed = [
    { label: "OG", value: format("og", targets.og) },
    { label: "IBU", value: withUnit(format("ibu", targets.ibu), "IBU") },
    ...(targets.ebc === null ? [] : [{ label: "Colour", value: withUnit(format("ebc", targets.ebc), "EBC") }]),
    { label: "Batch size", value: withUnit(targets.batchSizeL.toFixed(1), "L") },
  ];
  return (
    <article className={styles.draft} aria-labelledby="draft-title">
      <h2 id="draft-title" ref={heading} tabIndex={-1} className={styles.draftTitle}>
        {body.name}
      </h2>
      {draft.description.trim() !== "" && <p>{draft.description}</p>}
      {draft.clone && (
        <div className={styles.clone}>
          <p>{CLONE_WARNING}</p>
          {draft.cloneOf && <p>{`Clone of ${draft.cloneOf}`}</p>}
        </div>
      )}
      <section aria-labelledby="draft-ingredients">
        <h3 id="draft-ingredients">Ingredients</h3>
        <ul className={styles.lines}>
          {body.fermentables.map((line) => (
            <li key={line.id}>
              <span>{line.name}</span> <span className={styles.amount}>{kg(line.massKg)}</span>
            </li>
          ))}
          {body.hops.map((line) => (
            <li key={line.id}>
              <span>{line.name}</span> <span className={styles.amount}>{grams(line.massG)}</span>{" "}
              <span className={styles.meta}>{hopDetail(line)}</span>
            </li>
          ))}
          {body.yeasts.map((line) => (
            <li key={line.id}>
              <span>{line.name}</span> <span className={styles.meta}>Yeast</span>
            </li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="draft-numbers">
        <h3 id="draft-numbers">Computed by the engine</h3>
        <dl className={styles.numbers}>
          {numberRows(draft.numbers)
            .slice(0, 5)
            .map((row) => (
              <div key={row.id}>
                <dt>{row.label}</dt>
                <dd data-testid={`draft-number-${row.id}`}>{row.value ?? "–"}</dd>
              </div>
            ))}
        </dl>
      </section>
      <section aria-labelledby="draft-aimed">
        <h3 id="draft-aimed">Aimed at</h3>
        <dl className={styles.numbers}>
          {aimed.map((item) => (
            <div key={item.label}>
              <dt>{item.label}</dt>
              <dd>{item.value}</dd>
            </div>
          ))}
        </dl>
      </section>
      {draft.findings.length > 0 && (
        <section aria-labelledby="draft-findings">
          <h3 id="draft-findings">Notes from the engine</h3>
          <ul className={styles.findings}>
            {draft.findings.map((finding, index) => (
              <li key={index}>{findingText(finding)}</li>
            ))}
          </ul>
        </section>
      )}
      {draft.rationale.trim() !== "" && (
        <section aria-labelledby="draft-why">
          <h3 id="draft-why">Why this recipe</h3>
          <p>{draft.rationale}</p>
        </section>
      )}
    </article>
  );
}
