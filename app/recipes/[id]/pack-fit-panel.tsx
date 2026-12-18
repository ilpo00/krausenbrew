"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { hopAmount } from "../../../lib/batch/format";
import type { EquipmentBody } from "../../../lib/equipment/body";
import type { HopLine, RecipeBody } from "../../../lib/recipe/body";
import { PACK_DEFAULT_G, fitToPacks, parsePackG } from "../../../lib/recipe/pack-fit";
import { TEXT, withUnit } from "./messages";
import styles from "./recipe-editor.module.css";

export const packFitButtonId = (id: string) => `${id}-pack-fit`;

type PreviewProps = {
  line: HopLine;
  body: RecipeBody;
  equipment: EquipmentBody | null;
  packText: string;
  picked: number | null;
  onPackText: (text: string) => void;
  onPick: (massG: number) => void;
  onAccept: (massG: number) => void;
  onCancel: () => void;
};

export function PackFitPreview({ line, body, equipment, packText, picked, onPackText, onPick, onAccept, onCancel }: PreviewProps) {
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => heading.current?.focus(), []);

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      onCancel();
    }
  }

  const id = `${line.id}-fit`;
  const pack = parsePackG(packText);
  const fit = pack.ok ? fitToPacks(body, equipment, line.id, pack.value) : null;
  const options = fit?.options ?? [];
  const dry = line.use === "dryHop";
  const fits = options.length === 1 && options[0].massG === line.massG ? options[0] : null;
  const chosen = options.find((option) => option.massG === picked) ?? null;

  return (
    <div role="group" aria-labelledby={`${id}-title`} className={styles.panel} onKeyDown={onKeyDown}>
      <h3 id={`${id}-title`} ref={heading} tabIndex={-1} className={styles.previewTitle}>
        Fit {line.name} to packs
      </h3>
      <div className={styles.field}>
        <label id={`${id}-pack-label`} htmlFor={`${id}-pack`} className={styles.label}>
          {TEXT.packFitSize}
        </label>
        <div className={styles.control}>
          <input
            id={`${id}-pack`}
            name={`${id}-pack`}
            inputMode="numeric"
            autoComplete="off"
            aria-invalid={pack.ok ? undefined : true}
            aria-describedby={pack.ok ? undefined : `${id}-pack-error`}
            className={pack.ok ? styles.input : `${styles.input} ${styles.invalid}`}
            value={packText}
            onChange={(event) => onPackText(event.target.value)}
            onFocus={(event) => event.target.select()}
          />
          <span className={styles.unit}>g</span>
        </div>
        {!pack.ok && (
          <p id={`${id}-pack-error`} className={styles.fieldError}>
            {pack.error}
          </p>
        )}
      </div>
      <p className={styles.help} data-testid={`${id}-now`}>
        {TEXT.packFitAmountNow} {hopAmount(line.massG)}
        {!dry && fit?.ibuNow != null && (
          <>
            {" · "}
            {TEXT.packFitIbuNow} {withUnit(fit.ibuNow, "IBU")}
          </>
        )}
      </p>
      {dry ? (
        <p className={styles.help}>{TEXT.packFitDry}</p>
      ) : (
        fit && fit.ibuNow === null && <p className={styles.notice}>{TEXT.substituteNoNumbers}</p>
      )}
      {fits ? (
        <p className={styles.help} data-testid={`${id}-fits`}>
          {hopAmount(line.massG)} already fits {fits.label}
        </p>
      ) : (
        options.length > 0 && (
          <fieldset className={styles.amounts}>
            <legend className={styles.label}>{TEXT.packFitOptions}</legend>
            {options.map((option) => (
              <label key={option.quarters} className={styles.option}>
                <input
                  type="radio"
                  name={`${id}-amount`}
                  value={option.massG}
                  checked={picked === option.massG}
                  onChange={() => onPick(option.massG)}
                />
                <span>
                  {hopAmount(option.massG)} ({option.label})
                  {!dry && option.ibu !== null && (
                    <span data-testid={`${id}-ibu-${option.quarters}`}>
                      {", "}
                      {withUnit(option.ibu, "IBU")}
                      {option.change !== null && ` (${option.change})`}
                    </span>
                  )}
                </span>
              </label>
            ))}
          </fieldset>
        )
      )}
      <div className={styles.lineActions}>
        {!fits && (
          <button
            type="button"
            className={styles.secondary}
            aria-disabled={chosen ? undefined : true}
            aria-describedby={chosen ? undefined : `${id}-accept-reason`}
            onClick={() => {
              if (chosen) onAccept(chosen.massG);
            }}
          >
            Accept
          </button>
        )}
        <button type="button" className={styles.secondary} onClick={onCancel}>
          Cancel
        </button>
      </div>
      {!fits && !chosen && (
        <p id={`${id}-accept-reason`} className={styles.help}>
          {TEXT.packFitPickFirst}
        </p>
      )}
    </div>
  );
}

type Props = {
  line: HopLine;
  body: RecipeBody;
  equipment: EquipmentBody | null;
  onAccept: (massG: number) => void;
  onCancel: () => void;
};

export function PackFitPanel({ line, body, equipment, onAccept, onCancel }: Props) {
  const [packText, setPackText] = useState(String(PACK_DEFAULT_G));
  const [picked, setPicked] = useState<number | null>(null);

  return (
    <PackFitPreview
      line={line}
      body={body}
      equipment={equipment}
      packText={packText}
      picked={picked}
      onPackText={(text) => {
        setPackText(text);
        setPicked(null);
      }}
      onPick={setPicked}
      onAccept={onAccept}
      onCancel={onCancel}
    />
  );
}
