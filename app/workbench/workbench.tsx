"use client";

import type { Starter, StarterHopUse } from "@krausenbrew/catalog";
import { useId, useState, useSyncExternalStore } from "react";
import { PRESET } from "../../lib/equipment/preset";
import { NBSP } from "../../lib/recipe/fields";
import { starterToBody } from "../../lib/recipe/starter";
import { format, type FitKey } from "../../lib/recipe/style-fit";
import { beerColour, starterAmounts, workbenchNumbers, type Amounts } from "../../lib/recipe/workbench";
import styles from "./workbench.module.css";

const USE: Record<StarterHopUse, string> = { boil: "boil", hopStand: "whirlpool", dryHop: "dry hop" };

const CELLS: { key: FitKey; label: string; unit: string | null }[] = [
  { key: "og", label: "OG", unit: null },
  { key: "fg", label: "FG (estimate)", unit: null },
  { key: "abv", label: "ABV", unit: "%" },
  { key: "ibu", label: "IBU", unit: "IBU" },
  { key: "ebc", label: "EBC", unit: "EBC" },
];

const subscribe = () => () => {};

const kg = (value: number) => `${value.toFixed(2)}${NBSP}kg`;
const grams = (value: number) => `${value}${NBSP}g`;

type Row = { line: string; name: string; when: string | null; max: number; step: number; text: (value: number) => string };

type SliderProps = { id: string; row: Row; value: number; mounted: boolean; onChange: (value: number) => void };

function Slider({ id, row, value, mounted, onChange }: SliderProps) {
  return (
    <li className={styles.row}>
      <label htmlFor={id}>
        <span className={styles.name}>{row.name}</span>
        {row.when && <span className={styles.when}> {row.when}</span>}
      </label>
      <input
        type="range"
        id={id}
        min={0}
        max={row.max}
        step={row.step}
        value={value}
        aria-valuetext={row.text(value)}
        hidden={!mounted}
        onChange={(event) => onChange(Number(event.target.value))}
      />
      <output htmlFor={id} aria-live="off">
        {row.text(value)}
      </output>
    </li>
  );
}

export function Workbench({ starter }: { starter: Starter }) {
  const id = useId();
  const [amounts, setAmounts] = useState<Amounts>(() => starterAmounts(starter));
  const mounted = useSyncExternalStore(subscribe, () => true, () => false);

  const body = starterToBody(starter);
  const numbers = workbenchNumbers(starter, amounts);
  const malts: Row[] = body.fermentables.map((line) => ({
    line: line.id,
    name: line.name,
    when: null,
    max: 8,
    step: 0.05,
    text: kg,
  }));
  const hops: Row[] = body.hops.map((line, index) => {
    const { use, timeMin } = starter.hops[index];
    return {
      line: line.id,
      name: line.name,
      when: use === "dryHop" ? USE[use] : `${USE[use]} ${timeMin}${NBSP}min`,
      max: 150,
      step: 1,
      text: grams,
    };
  });
  const slider = (row: Row) => (
    <Slider
      key={row.line}
      id={`${id}-${row.line}`}
      row={row}
      value={amounts[row.line]}
      mounted={mounted}
      onChange={(value) => setAmounts((current) => ({ ...current, [row.line]: value }))}
    />
  );

  return (
    <section className={styles.card} aria-labelledby={`${id}-title`}>
      <header className={styles.head}>
        <div>
          <p className={styles.eyebrow}>Try it · {PRESET.batchSizeL} L on a 30 L all-in-one</p>
          <h2 id={`${id}-title`}>{starter.name}</h2>
        </div>
        <button type="button" className={styles.reset} hidden={!mounted} onClick={() => setAmounts(starterAmounts(starter))}>
          Reset
        </button>
      </header>
      <div className={styles.strip} aria-live="polite">
        <dl className={styles.numbers}>
          {CELLS.map(({ key, label, unit }) => (
            <div key={key}>
              <dt>{label}</dt>
              <dd data-testid={`number-${key}`}>
                {numbers ? `${format(key, numbers[key])}${unit ? `${NBSP}${unit}` : ""}` : "–"}
              </dd>
            </div>
          ))}
        </dl>
        {numbers && <div className={styles.swatch} aria-hidden="true" style={{ background: beerColour(numbers.srm) }} />}
      </div>
      <h3 className={styles.group}>Malt</h3>
      <ul className={styles.list}>{malts.map(slider)}</ul>
      <h3 className={styles.group}>Hops</h3>
      <ul className={styles.list}>{hops.map(slider)}</ul>
      <p className={styles.foot}>
        Yeast: {body.yeasts[0].name} · mash {starter.mashTemperatureC}
        {NBSP}°C. Numbers from the Krausenbrew calc engine, as you drag.
      </p>
    </section>
  );
}
