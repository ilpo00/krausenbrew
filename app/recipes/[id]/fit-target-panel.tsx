"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import type { EquipmentBody } from "../../../lib/equipment/body";
import type { RecipeBody } from "../../../lib/recipe/body";
import { TARGETS, TARGET_LABEL, currentTarget, fitToTarget } from "../../../lib/recipe/fit-target";
import type { Target } from "../../../lib/recipe/workbench";
import { TEXT, withUnit } from "./messages";
import { Select } from "./select";
import styles from "./recipe-editor.module.css";

export const fitTargetButtonId = "fit-target-button";

const ID = "fit-target";

const TARGET_OPTIONS = TARGETS.map((value) => ({ value, label: `${TARGET_LABEL[value].name} (${TARGET_LABEL[value].unit})` }));

type PreviewProps = {
  body: RecipeBody;
  equipment: EquipmentBody | null;
  target: Target;
  text: string;
  onTarget: (target: Target) => void;
  onText: (text: string) => void;
  onApply: (update: (body: RecipeBody) => RecipeBody) => void;
  onCancel: () => void;
};

export function FitTargetPreview({ body, equipment, target, text, onTarget, onText, onApply, onCancel }: PreviewProps) {
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => heading.current?.focus(), []);

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      onCancel();
    }
  }

  const outcome = fitToTarget(body, equipment, target, text);
  const { unit } = TARGET_LABEL[target];
  const ok = outcome.status === "ok" && outcome.lines.length > 0 ? outcome : null;
  const invalid = outcome.status === "error";
  const status =
    outcome.status === "ok"
      ? outcome.lines.length === 0
        ? TEXT.fitTargetNoChange
        : `${TARGET_LABEL[target].name} ${withUnit(outcome.targetNow, unit)} now, ${withUnit(outcome.targetAfter, unit)} after.`
      : outcome.status === "unreachable"
        ? outcome.message
        : "";
  const reasonId = invalid ? `${ID}-error` : `${ID}-status`;

  return (
    <div role="group" aria-labelledby={`${ID}-title`} className={styles.panel} onKeyDown={onKeyDown}>
      <h3 id={`${ID}-title`} ref={heading} tabIndex={-1} className={styles.previewTitle}>
        {TEXT.fitTarget}
      </h3>
      <Select id={`${ID}-kind`} label={TEXT.fitTargetKind} value={target} options={TARGET_OPTIONS} onChange={onTarget} />
      <div className={styles.field}>
        <label id={`${ID}-value-label`} htmlFor={`${ID}-value`} className={styles.label}>
          {TEXT.fitTargetValue}
        </label>
        <div className={styles.control}>
          <input
            id={`${ID}-value`}
            name={`${ID}-value`}
            inputMode="decimal"
            autoComplete="off"
            aria-invalid={invalid ? true : undefined}
            aria-describedby={invalid ? `${ID}-error` : undefined}
            className={invalid ? `${styles.input} ${styles.invalid}` : styles.input}
            value={text}
            onChange={(event) => onText(event.target.value)}
            onFocus={(event) => event.target.select()}
          />
          <span className={styles.unit}>{unit}</span>
        </div>
        {outcome.status === "error" && (
          <p id={`${ID}-error`} className={styles.fieldError}>
            {outcome.message}
          </p>
        )}
      </div>
      {ok && (
        <ul className={styles.fitLines} data-testid={`${ID}-lines`}>
          {ok.lines.map((line) => (
            <li key={line.id}>
              {line.name}: {line.now} to {line.after}
            </li>
          ))}
        </ul>
      )}
      <p id={`${ID}-status`} role="status" className={styles.help}>
        {status}
      </p>
      <div className={styles.lineActions}>
        <button
          type="button"
          className={styles.secondary}
          aria-disabled={ok ? undefined : true}
          aria-describedby={ok ? undefined : reasonId}
          onClick={() => {
            if (ok) onApply(ok.update);
          }}
        >
          {TEXT.fitTargetApply}
        </button>
        <button type="button" className={styles.secondary} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}

type Props = {
  body: RecipeBody;
  equipment: EquipmentBody | null;
  onApply: (update: (body: RecipeBody) => RecipeBody) => void;
  onCancel: () => void;
};

export function FitTargetPanel({ body, equipment, onApply, onCancel }: Props) {
  const [target, setTarget] = useState<Target>("ibu");
  const [text, setText] = useState(() => currentTarget(body, equipment, "ibu"));

  return (
    <FitTargetPreview
      body={body}
      equipment={equipment}
      target={target}
      text={text}
      onTarget={(next) => {
        setTarget(next);
        setText(currentTarget(body, equipment, next));
      }}
      onText={setText}
      onApply={onApply}
      onCancel={onCancel}
    />
  );
}
