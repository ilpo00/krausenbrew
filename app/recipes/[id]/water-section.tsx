"use client";

import { WATER_PRESETS, waterPresetById } from "@krausenbrew/catalog";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { SaltGrams, WaterResult } from "@krausenbrew/brew-calc";
import { SALTS, SALT_LABEL, type RecipeBody } from "../../../lib/recipe/body";
import type { Numbers } from "../../../lib/recipe/calc";
import { LIMITS, parseLimited } from "../../../lib/recipe/fields";
import { computeWater, suggestAdditions, type WaterOutcome, type WaterProfileOption } from "../../../lib/recipe/water";
import { Field } from "./field";
import { TEXT } from "./messages";
import { Select } from "./select";
import type { EditMode } from "./recipe-view";
import styles from "./recipe-editor.module.css";

type Stage = "mash" | "sparge";
type Edit = (update: (body: RecipeBody) => RecipeBody, mode: EditMode) => void;

export const STAGES: { stage: Stage; title: string; salts: "mashSalts" | "spargeSalts" }[] = [
  { stage: "mash", title: "Mash", salts: "mashSalts" },
  { stage: "sparge", title: "Sparge", salts: "spargeSalts" },
];

type Row = { key: string; label: string; dp: number; value: (result: WaterResult) => number };

const ROWS: Row[] = [
  { key: "calcium", label: "Calcium (ppm)", dp: 0, value: (r) => r.calciumPpm },
  { key: "magnesium", label: "Magnesium (ppm)", dp: 0, value: (r) => r.magnesiumPpm },
  { key: "sodium", label: "Sodium (ppm)", dp: 0, value: (r) => r.sodiumPpm },
  { key: "chloride", label: "Chloride (ppm)", dp: 0, value: (r) => r.chloridePpm },
  { key: "sulfate", label: "Sulfate (ppm)", dp: 0, value: (r) => r.sulfatePpm },
  { key: "bicarbonate", label: "Bicarbonate (ppm)", dp: 0, value: (r) => r.bicarbonatePpm },
  { key: "ra", label: "Residual alkalinity (ppm as CaCO₃)", dp: 0, value: (r) => r.residualAlkalinityPpmAsCaCO3 },
  { key: "so4-cl", label: "Sulfate to chloride ratio", dp: 1, value: (r) => r.sulfateToChlorideRatio },
];

const MINUS = "−";

function scaled(value: number, dp: number): number | null {
  return Number.isFinite(value) ? Math.round(value * 10 ** dp) : null;
}

function show(units: number | null, dp: number): string {
  if (units === null) return "–";
  const text = (Math.abs(units) / 10 ** dp).toFixed(dp);
  return units < 0 ? `${MINUS}${text}` : text;
}

function signed(units: number, dp: number): string {
  if (units === 0) return show(0, dp);
  return `${units > 0 ? "+" : MINUS}${show(Math.abs(units), dp)}`;
}

function ResultTable({
  title,
  stage,
  result,
  target,
  unsetRows,
}: {
  title: string;
  stage: Stage;
  result: WaterResult;
  target: WaterResult | null;
  unsetRows: readonly string[];
}) {
  return (
    <div className={styles.tableWrap}>
      <table className={styles.table}>
        <caption>{title}</caption>
        <thead>
          <tr>
            <th scope="col">Ion</th>
            <th scope="col">Result</th>
            {target && <th scope="col">Target</th>}
            {target && <th scope="col">Difference</th>}
          </tr>
        </thead>
        <tbody>
          {ROWS.map((row) => {
            const got = scaled(row.value(result), row.dp);
            const want = target && !unsetRows.includes(row.key) ? scaled(row.value(target), row.dp) : null;
            const id = `water-${stage}-${row.key}`;
            return (
              <tr key={row.key}>
                <th scope="row">
                  {row.label}
                  {row.key === "ra" && result.raUnverified && (
                    <span
                      role="img"
                      aria-label="Unverified, ppm as CaCO₃"
                      className={`${styles.marker} ${styles.rowMarker}`}
                    >
                      unverified
                    </span>
                  )}
                </th>
                <td data-testid={id}>{show(got, row.dp)}</td>
                {target && <td data-testid={`${id}-target`}>{show(want, row.dp)}</td>}
                {target && (
                  <td data-testid={`${id}-diff`}>{got === null || want === null ? "–" : signed(got - want, row.dp)}</td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
      {result.raUnverified && <p className={styles.help}>{TEXT.waterUnverified}</p>}
    </div>
  );
}

export function ResultTables({ outcome }: { outcome: WaterOutcome }) {
  return STAGES.map(({ stage, title }) => (
    <ResultTable
      key={stage}
      title={title}
      stage={stage}
      result={outcome.result[stage]}
      target={outcome.target ? outcome.target[stage] : null}
      unsetRows={outcome.unsetRows}
    />
  ));
}

export function WaterCalculator({
  body,
  profiles,
  numbers,
  edit,
}: {
  body: RecipeBody;
  profiles: WaterProfileOption[];
  numbers: Numbers | null;
  edit: Edit;
}) {
  const { water } = body;
  const [round, setRound] = useState(0);
  const known = (id: string | null) => (profiles.some((profile) => profile.id === id) ? (id as string) : "");
  const options = [{ value: "", label: "None selected" }, ...profiles.map((profile) => ({ value: profile.id, label: profile.name }))];
  const knownTarget = (id: string | null) => (waterPresetById(id) ? (id as string) : known(id));
  const targetOptions = [
    { value: "", label: "None selected" },
    ...profiles.map((profile) => ({ value: profile.id, label: profile.name, group: "Your profiles" })),
    ...WATER_PRESETS.map((preset) => ({ value: preset.id, label: preset.name, group: "Built-in presets" })),
  ];
  const outcome = computeWater(body, profiles, numbers);
  const setWater = (patch: Partial<RecipeBody["water"]>) =>
    edit((current) => ({ ...current, water: { ...current.water, ...patch } }), "now");
  const setSalt = (salts: "mashSalts" | "spargeSalts", salt: keyof SaltGrams, grams: number, mode: EditMode) =>
    edit((current) => ({ ...current, water: { ...current.water, [salts]: { ...current.water[salts], [salt]: grams } } }), mode);

  const calculate = () => {
    const salts = suggestAdditions(body, profiles, numbers);
    if (!salts) return;
    setWater(salts);
    setRound((count) => count + 1);
  };

  return (
    <>
      <div className={styles.grid}>
        <Select
          id="recipe-water-source"
          label="Source water"
          value={known(water.sourceProfileId)}
          options={options}
          onChange={(id) => setWater({ sourceProfileId: id || null })}
        />
        <Select
          id="recipe-water-target"
          label="Target water"
          value={knownTarget(water.targetProfileId)}
          options={targetOptions}
          onChange={(id) => setWater({ targetProfileId: id || null })}
        />
      </div>
      {waterPresetById(water.targetProfileId) && <p className={styles.help}>{TEXT.waterPresetNote}</p>}
      <div>
        <Link href="/water" className={styles.waterLink}>
          {TEXT.waterManage}
        </Link>
      </div>
      {profiles.length === 0 && (
        <p className={styles.help}>
          {TEXT.waterNoProfiles} <Link href="/water" className={styles.waterLink}>
            {TEXT.waterNoProfilesLink}
          </Link>.
        </p>
      )}

      <div>
        <button
          type="button"
          className={styles.secondary}
          aria-disabled={suggestAdditions(body, profiles, numbers) ? undefined : true}
          onClick={calculate}
        >
          Calculate additions
        </button>
        <p className={styles.help}>{TEXT.waterCalculateHelp}</p>
      </div>

      <div className={styles.tableWrap} key={round}>
        <table className={styles.table}>
          <caption>Salt additions</caption>
          <thead>
            <tr>
              <th scope="col">Salt</th>
              <th scope="col">Mash (g)</th>
              <th scope="col">Sparge (g)</th>
            </tr>
          </thead>
          <tbody>
            {SALTS.map((salt) => (
              <tr key={salt}>
                <th scope="row">{SALT_LABEL[salt]}</th>
                {STAGES.map(({ stage, salts }) => (
                  <td key={stage}>
                    <Field
                      id={`water-${stage}-${salt}`}
                      label={`${SALT_LABEL[salt]} (${LIMITS.saltG.unit}), ${stage}`}
                      hideLabel
                      initial={String(water[salts][salt])}
                      parse={(text) => parseLimited(text, "saltG")}
                      onStage={(grams) => setSalt(salts, salt, grams, "stage")}
                      onCommit={(grams) => setSalt(salts, salt, grams, "now")}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {outcome ? (
        <ResultTables outcome={outcome} />
      ) : (
        <p className={styles.help}>{known(water.sourceProfileId) === "" ? TEXT.waterNoSource : TEXT.waterNeedMore}</p>
      )}
    </>
  );
}

const additions = (salts: SaltGrams) =>
  SALTS.filter((salt) => salts[salt] > 0)
    .map((salt) => `${SALT_LABEL[salt]} ${salts[salt]} ${LIMITS.saltG.unit}`)
    .join(", ");

type SectionProps = { body: RecipeBody; profiles: WaterProfileOption[]; numbers: Numbers | null; edit: Edit };

export function WaterDialog({ body, profiles, numbers, edit, onClose }: SectionProps & { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState(body);

  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-modal="true"
      aria-labelledby="water-dialog-title"
      className={`${styles.dialog} ${styles.waterDialog}`}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <h2 id="water-dialog-title" className={styles.subtitle}>
        Water calculator
      </h2>
      <WaterCalculator body={draft} profiles={profiles} numbers={numbers} edit={(update) => setDraft(update)} />
      <div className={styles.lineActions}>
        <button
          type="button"
          className={styles.secondary}
          onClick={() => {
            edit((current) => ({ ...current, water: draft.water }), "now");
            onClose();
          }}
        >
          Add to recipe
        </button>
        <button type="button" className={styles.secondary} onClick={onClose}>
          Cancel
        </button>
      </div>
    </dialog>
  );
}

export function WaterSection({ body, profiles, numbers, edit }: SectionProps) {
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const { water } = body;
  const name = (id: string | null) => waterPresetById(id ?? "")?.name ?? profiles.find((profile) => profile.id === id)?.name;
  const source = name(water.sourceProfileId);
  const target = name(water.targetProfileId);
  const added = STAGES.map(({ title, salts }) => ({ title, text: additions(water[salts]) })).filter(({ text }) => text !== "");

  return (
    <section aria-labelledby="water-title" className={styles.group}>
      <h2 id="water-title" className={styles.subtitle}>
        Water
      </h2>
      {(source || target) && (
        <p className={styles.help}>
          {source ?? "No source water"} to {target ?? "no target water"}
        </p>
      )}
      {added.length === 0 ? (
        <p className={styles.help}>{TEXT.waterNoAdditions}</p>
      ) : (
        <ul className={styles.lines}>
          {added.map(({ title, text }) => (
            <li key={title}>
              <strong>{title}:</strong> {text}
            </li>
          ))}
        </ul>
      )}
      <div>
        <button ref={opener} id="recipe-water-open" type="button" className={styles.secondary} onClick={() => setOpen(true)}>
          Water calculator
        </button>
      </div>
      {open && (
        <WaterDialog
          body={body}
          profiles={profiles}
          numbers={numbers}
          edit={edit}
          onClose={() => {
            setOpen(false);
            opener.current?.focus();
          }}
        />
      )}
    </section>
  );
}
