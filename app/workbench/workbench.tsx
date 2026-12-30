"use client";

import type { Starter, StarterHopUse } from "@krausenbrew/catalog";
import { useId, useState, useSyncExternalStore } from "react";
import { PRESET } from "../../lib/equipment/preset";
import { NBSP } from "../../lib/recipe/fields";
import { HOP_USE_LABEL } from "../../lib/recipe/hop-use";
import { starterToBody } from "../../lib/recipe/starter";
import { format, type FitKey } from "../../lib/recipe/style-fit";
import {
  beerColour,
  formatGrams,
  formatKg,
  MAX_G,
  MAX_KG,
  solveTarget,
  TARGET_RANGE,
  starterAmounts,
  targetPosition,
  targetRange,
  workbenchNumbers,
  type Amounts,
  type Target,
} from "../../lib/recipe/workbench";
import styles from "./workbench.module.css";

const CELLS: { key: FitKey; label: string; unit: string | null }[] = [
  { key: "og", label: "OG", unit: null },
  { key: "fg", label: "FG (estimate)", unit: null },
  { key: "abv", label: "ABV", unit: "%" },
  { key: "ibu", label: "IBU", unit: "IBU" },
  { key: "ebc", label: "EBC", unit: "EBC" },
];

const TARGETS: { key: Target; label: string; unit: string | null; locked: string }[] = [
  { key: "ibu", label: "Target IBU", unit: "IBU", locked: "set by the hops" },
  { key: "og", label: "Target OG", unit: null, locked: "set by the malts" },
  { key: "ebc", label: "Target EBC", unit: "EBC", locked: "set by the malts" },
];

const subscribe = () => () => {};

const shown = (key: FitKey, unit: string | null) => (value: number) => `${format(key, value)}${unit ? `${NBSP}${unit}` : ""}`;

type Row = { line: string; name: string; when: string | null; min: number; max: number; step: number };

type SliderProps = {
  className?: string;
  id: string;
  row: Row;
  value: number;
  text: string;
  mounted: boolean;
  disabled?: boolean;
  onChange: (value: number) => void;
};

function Slider({ className, id, row, value, text, mounted, disabled, onChange }: SliderProps) {
  return (
    <li className={className ? `${styles.row} ${className}` : styles.row}>
      <label htmlFor={id}>
        <span className={styles.name}>{row.name}</span>
        {row.when && <span className={styles.when}> {row.when}</span>}
      </label>
      <input
        type="range"
        id={id}
        min={row.min}
        max={row.max}
        step={row.step}
        value={value}
        aria-valuetext={text}
        hidden={!mounted}
        disabled={disabled}
        onChange={(event) => onChange(Number(event.target.value))}
      />
      <output htmlFor={id} aria-live="off">
        {text}
      </output>
    </li>
  );
}

export function Workbench({ starter, v2 = false }: { starter: Starter; v2?: boolean }) {
  const id = useId();
  const [amounts, setAmounts] = useState<Amounts>(() => starterAmounts(starter));
  const [reason, setReason] = useState<string | null>(null);
  const mounted = useSyncExternalStore(subscribe, () => true, () => false);

  const body = starterToBody(starter);
  const numbers = workbenchNumbers(starter, amounts);
  const malts: Row[] = body.fermentables.map((line) => ({
    line: line.id,
    name: line.name,
    when: null,
    min: 0,
    max: MAX_KG,
    step: 0.05,
  }));
  const hops: Row[] = body.hops.map((line, index) => {
    const { use, timeMin } = starter.hops[index];
    return {
      line: line.id,
      name: line.name,
      when: use === "dryHop" ? HOP_USE_LABEL[use] : `${HOP_USE_LABEL[use]} ${timeMin}${NBSP}min`,
      min: 0,
      max: MAX_G,
      step: 1,
    };
  });
  const slider = (row: Row, text: (value: number) => string) => (
    <Slider
      key={row.line}
      id={`${id}-${row.line}`}
      row={row}
      value={amounts[row.line]}
      text={text(amounts[row.line])}
      mounted={mounted}
      onChange={(value) => {
        setReason(null);
        setAmounts((current) => ({ ...current, [row.line]: value }));
      }}
    />
  );
  const target = ({ key, label, unit, locked }: (typeof TARGETS)[number]) => {
    const reachable = targetRange(starter, amounts, key);
    const range = reachable ?? TARGET_RANGE[key];
    return (
      <Slider
        key={key}
        className={styles.target}
        id={`${id}-target-${key}`}
        row={{ line: `target-${key}`, name: label, when: reachable ? null : locked, ...range }}
        value={targetPosition(range, numbers ? numbers[key] : range.min)}
        text={numbers ? shown(key, unit)(numbers[key]) : "–"}
        mounted={mounted}
        disabled={!numbers || !reachable}
        onChange={(value) => {
          const result = solveTarget(starter, amounts, key, value);
          if ("amounts" in result) {
            setAmounts(result.amounts);
            setReason(null);
          } else {
            setReason(result.reason);
          }
        }}
      />
    );
  };

  const ingredients = (
    <>
      <h3 className={styles.group}>Malt</h3>
      <ul className={styles.list}>{malts.map((row) => slider(row, formatKg))}</ul>
      <h3 className={styles.group}>Hops</h3>
      <ul className={styles.list}>{hops.map((row) => slider(row, formatGrams))}</ul>
    </>
  );
  const tryIt = `Try it · ${PRESET.batchSizeL} L on a 30 L all-in-one`;

  return (
    <section className={v2 ? `${styles.card} ${styles.v2}` : styles.card} aria-labelledby={`${id}-title`}>
      <header className={styles.head}>
        <div>
          {!v2 && <p className={styles.eyebrow}>{tryIt}</p>}
          <h2 id={`${id}-title`}>{starter.name}</h2>
          {v2 && <p className={styles.try}>{tryIt}</p>}
        </div>
        <button
          type="button"
          className={styles.reset}
          hidden={!mounted}
          onClick={() => {
            setReason(null);
            setAmounts(starterAmounts(starter));
          }}
        >
          Reset
        </button>
      </header>
      <div className={styles.strip} aria-live="polite">
        <dl className={styles.numbers}>
          {CELLS.map(({ key, label, unit }) => (
            <div key={key}>
              <dt>{label}</dt>
              <dd data-testid={`number-${key}`}>
                {numbers ? shown(key, unit)(numbers[key]) : "–"}
              </dd>
            </div>
          ))}
        </dl>
        {numbers && <div className={styles.swatch} aria-hidden="true" style={{ background: beerColour(numbers.srm) }} />}
        {reason && <p className={styles.reason}>{reason}</p>}
      </div>
      <h3 className={styles.group}>Targets</h3>
      <ul className={styles.list}>{TARGETS.map(target)}</ul>
      {v2 ? (
        <details className={styles.fold}>
          <summary>Malt and hops</summary>
          {ingredients}
        </details>
      ) : (
        ingredients
      )}
      <p className={styles.foot}>
        Yeast: {body.yeasts[0].name} · mash {starter.mashTemperatureC}
        {NBSP}°C. Numbers from the Krausenbrew calc engine, as you drag.
      </p>
    </section>
  );
}
