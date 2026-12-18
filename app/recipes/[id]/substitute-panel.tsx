"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { hopAmount, kgAmount } from "../../../lib/batch/format";
import type { EquipmentBody } from "../../../lib/equipment/body";
import type { HopLine, RecipeBody } from "../../../lib/recipe/body";
import { computeNumbers, type Numbers } from "../../../lib/recipe/calc";
import type { Line, Source } from "../../../lib/recipe/edit";
import { keepIbuMassG, replacementLine, substitute, type Amount } from "../../../lib/recipe/substitute";
import { format, styleFit, type FitKey, type StyleOption } from "../../../lib/recipe/style-fit";
import type { OwnIngredient } from "../../../lib/library/repository";
import { AddPanel } from "./add-panel";
import { TEXT, withUnit } from "./messages";
import styles from "./recipe-editor.module.css";

export type Substituting = { kind: "fermentables" | "hops"; id: string };

type Props = {
  kind: "fermentables" | "hops";
  line: Line;
  body: RecipeBody;
  equipment: EquipmentBody | null;
  style: StyleOption | undefined;
  ingredients: OwnIngredient[];
  onAccept: (source: Source, amount: Amount) => void;
  onCancel: () => void;
};

const ROWS: { key: "og" | "ibu" | "ebc"; label: string; unit: string | null }[] = [
  { key: "og", label: "OG", unit: null },
  { key: "ibu", label: "IBU", unit: "IBU" },
  { key: "ebc", label: "Colour", unit: "EBC" },
];

export const substituteButtonId = (id: string) => `${id}-substitute`;

function Cell({ when, rowKey, numbers, unit, style }: { when: "before" | "after"; rowKey: FitKey; numbers: Numbers | null; unit: string | null; style: StyleOption | undefined }) {
  if (!numbers) return <td data-label={when === "before" ? "Before" : "After"} data-testid={`sub-${when}-${rowKey}`}>–</td>;
  const value = format(rowKey, numbers[rowKey]);
  const fit = style ? styleFit(rowKey, numbers[rowKey], style.body) : null;
  return (
    <td data-label={when === "before" ? "Before" : "After"}>
      <div data-testid={`sub-${when}-${rowKey}`}>{unit ? withUnit(value, unit) : value}</div>
      {fit && (
        <div className={styles.fitNote} data-testid={`sub-${when}-fit-${rowKey}`}>
          {fit.verdict ? (
            <span role="img" aria-label={fit.name ?? undefined} className={styles.outOfRange}>
              {fit.verdict === "above" ? "Above" : "Below"} style range
            </span>
          ) : (
            TEXT.substituteWithinStyle
          )}
        </div>
      )}
    </td>
  );
}

type PreviewProps = {
  kind: "fermentables" | "hops";
  line: Line;
  picked: Source;
  amount: Amount;
  body: RecipeBody;
  equipment: EquipmentBody | null;
  style: StyleOption | undefined;
  onAmount: (amount: Amount) => void;
  onAccept: () => void;
  onChoose: () => void;
  onCancel: () => void;
};

export function SubstitutePreview({ kind, line, picked, amount, body, equipment, style, onAmount, onAccept, onChoose, onCancel }: PreviewProps) {
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => heading.current?.focus(), []);

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      onCancel();
    }
  }

  const replacement = replacementLine(line, picked, "preview", body.boilTimeMin);
  const keepIbu = kind === "hops" ? keepIbuMassG(body, equipment, line.id, replacement as HopLine) : null;
  const keepIbuReason = "use" in line && line.use === "dryHop" ? TEXT.keepIbuDry : TEXT.keepIbuImpossible;
  const after = substitute(body, equipment, kind, line.id, picked, amount, "preview");
  const before = computeNumbers(body, equipment);
  const afterNumbers = after ? computeNumbers(after, equipment) : null;
  const computable = before !== null && afterNumbers !== null;
  const unverified = "type" in picked && !picked.verified;
  const id = `${line.id}-preview`;
  const keepAmountText = "massG" in line ? hopAmount(line.massG) : kgAmount((line as { massKg: number }).massKg);

  const options: { value: Amount; label: string; disabled: boolean }[] = [
    { value: "keep-amount", label: `Keep amount (${keepAmountText})`, disabled: false },
  ];
  if (kind === "hops") {
    options.push({
      value: "keep-ibu",
      label: `Keep IBU (${keepIbu === null ? "not possible" : hopAmount(keepIbu)})`,
      disabled: keepIbu === null,
    });
  }

  return (
    <div role="group" aria-labelledby={`${id}-title`} className={styles.panel} onKeyDown={onKeyDown}>
      <h3 id={`${id}-title`} ref={heading} tabIndex={-1} className={styles.previewTitle}>
        Replace {line.name} with {picked.name}
      </h3>
      {unverified && (
        <p className={styles.help}>
          <span className={styles.marker}>unverified</span> {TEXT.unverifiedHelp}
        </p>
      )}
      <fieldset className={styles.amounts}>
        <legend className={styles.label}>Amount</legend>
        {options.map((option) => (
          <label key={option.value} className={styles.option}>
            <input
              type="radio"
              name={`${id}-amount`}
              value={option.value}
              checked={amount === option.value}
              aria-disabled={option.disabled ? true : undefined}
              aria-describedby={option.disabled ? `${id}-${option.value}-reason` : undefined}
              onChange={() => {
                if (!option.disabled) onAmount(option.value);
              }}
            />
            <span>{option.label}</span>
          </label>
        ))}
        {options.some((option) => option.disabled) && (
          <p id={`${id}-keep-ibu-reason`} className={styles.help}>
            {keepIbuReason}
          </p>
        )}
      </fieldset>
      {computable ? (
        <div className={styles.tableWrap}>
          <table className={`${styles.table} ${styles.previewTable}`}>
            <caption>{TEXT.substitutePreviewTitle}</caption>
            <thead>
              <tr>
                <th scope="col">
                  <span className={styles.srOnly}>Number</span>
                </th>
                <th scope="col">Before</th>
                <th scope="col">After</th>
              </tr>
            </thead>
            <tbody>
              {ROWS.map((row) => (
                <tr key={row.key}>
                  <th scope="row">{row.label}</th>
                  <Cell when="before" rowKey={row.key} numbers={before} unit={row.unit} style={style} />
                  <Cell when="after" rowKey={row.key} numbers={afterNumbers} unit={row.unit} style={style} />
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className={styles.notice}>{TEXT.substituteNoNumbers}</p>
      )}
      {computable && !style && <p className={styles.help}>{TEXT.substituteNoStyle}</p>}
      <div className={styles.lineActions}>
        <button
          type="button"
          className={styles.secondary}
          aria-disabled={computable ? undefined : true}
          aria-describedby={computable ? undefined : `${id}-accept-reason`}
          onClick={() => {
            if (computable) onAccept();
          }}
        >
          Accept
        </button>
        <button type="button" className={styles.secondary} onClick={onChoose}>
          Choose another
        </button>
        <button type="button" className={styles.secondary} onClick={onCancel}>
          Cancel
        </button>
      </div>
      {!computable && (
        <p id={`${id}-accept-reason`} className={styles.help}>
          {TEXT.substituteAcceptBlocked}
        </p>
      )}
    </div>
  );
}

export function SubstitutePanel({ kind, line, body, equipment, style, ingredients, onAccept, onCancel }: Props) {
  const [picked, setPicked] = useState<Source | null>(null);
  const [amount, setAmount] = useState<Amount>("keep-amount");

  if (!picked) {
    return (
      <AddPanel
        kind={kind}
        idPrefix={`${line.id}-substitute`}
        title={kind === "hops" ? "Hops" : "Fermentables"}
        label={`Search replacements for ${line.name}`}
        type={kind === "hops" ? "hop" : "fermentable"}
        ingredients={ingredients}
        onPick={(source) => {
          setAmount("keep-amount");
          setPicked(source);
        }}
        onCancel={onCancel}
      />
    );
  }

  return (
    <SubstitutePreview
      kind={kind}
      line={line}
      picked={picked}
      amount={amount}
      body={body}
      equipment={equipment}
      style={style}
      onAmount={setAmount}
      onAccept={() => onAccept(picked, amount)}
      onChoose={() => setPicked(null)}
      onCancel={onCancel}
    />
  );
}
