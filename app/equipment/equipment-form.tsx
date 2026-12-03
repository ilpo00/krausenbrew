"use client";

import type { VolumeResult } from "@krausenbrew/brew-calc";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  FIELDS,
  inRange,
  parseInput,
  toDisplay,
  type EquipmentBody,
  type EquipmentField,
} from "../../lib/equipment/body";
import { PRESET, PRESET_NAME } from "../../lib/equipment/preset";
import { SAMPLE_BOIL_TIME_MIN, SAMPLE_GRAIN_KG } from "../../lib/equipment/sample";
import { saveEquipment } from "./actions";
import { FIELD_COPY, MESSAGES, fieldError, withUnit, type SaveNotice } from "./messages";
import styles from "./equipment.module.css";

type Props = {
  id: string;
  initialVersion: number;
  initialBody: EquipmentBody;
  initialVolumes: VolumeResult;
};

type Values = Record<EquipmentField, string>;
type Focus = { kind: "notice" } | { kind: "field"; field: EquipmentField };

function toValues(body: EquipmentBody): Values {
  return Object.fromEntries(FIELDS.map((f) => [f, String(toDisplay(f, body[f]))])) as Values;
}

const PRESET_VALUES = toValues(PRESET);

const GROUPS: { id: string; title: string; fields: EquipmentField[] }[] = [
  { id: "group-mash", title: "Mash", fields: ["mashDeadSpaceL", "mashRatioLPerKg", "grainAbsorptionLPerKg", "efficiency"] },
  { id: "group-boil-and-transfer", title: "Boil and transfer", fields: ["batchSizeL", "lossesL", "boilOffLPerHour"] },
];

const FIELD_ORDER = GROUPS.flatMap((group) => group.fields);

function isPreset(field: EquipmentField, text: string): boolean {
  return parseInput(field, text) === PRESET[field];
}

export function EquipmentForm({ id, initialVersion, initialBody, initialVolumes }: Props) {
  const [values, setValues] = useState<Values>(() => toValues(initialBody));
  const [errors, setErrors] = useState<Partial<Record<EquipmentField, string>>>({});
  const [version, setVersion] = useState(initialVersion);
  const [saved, setSaved] = useState(initialBody);
  const [volumes, setVolumes] = useState(initialVolumes);
  const [notice, setNotice] = useState<SaveNotice | "fixFields" | null>(null);
  const [busy, setBusy] = useState(false);
  const [focus, setFocus] = useState<Focus | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const reloading = useRef(false);
  const fields = useRef<Partial<Record<EquipmentField, HTMLInputElement | null>>>({});
  const noticeRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (focus === null) return;
    if (focus.kind === "notice") noticeRef.current?.focus();
    else fields.current[focus.field]?.focus();
  }, [focus]);

  const changedCount = FIELDS.filter((f) => !isPreset(f, values[f])).length;
  const dirty = FIELDS.some((f) => parseInput(f, values[f]) !== saved[f]);

  useEffect(() => {
    if (!dirty) return;
    const guard = (event: BeforeUnloadEvent) => {
      if (reloading.current) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [dirty]);

  function invalidFields(): Partial<Record<EquipmentField, string>> {
    const found: Partial<Record<EquipmentField, string>> = {};
    for (const field of FIELD_ORDER) {
      const parsed = parseInput(field, values[field]);
      if (!inRange(field, parsed)) found[field] = fieldError(field, parsed !== null);
    }
    return found;
  }

  function showErrors(found: Partial<Record<EquipmentField, string>>) {
    setErrors(found);
    setNotice("fixFields");
    const first = FIELD_ORDER.find((f) => found[f]);
    if (first) setFocus({ kind: "field", field: first });
  }

  async function onSave(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const found = invalidFields();
    if (Object.keys(found).length > 0) {
      showErrors(found);
      return;
    }
    const body = Object.fromEntries(FIELDS.map((f) => [f, parseInput(f, values[f])]));
    setBusy(true);
    setNotice(null);
    setErrors({});
    let result: Awaited<ReturnType<typeof saveEquipment>>;
    try {
      result = await saveEquipment(id, version, body);
    } catch {
      result = { status: "failed" };
    }
    setBusy(false);
    if (result.status === "invalid") {
      const found: Partial<Record<EquipmentField, string>> = {};
      for (const field of FIELD_ORDER) {
        if (result.errors[field]) found[field] = fieldError(field, parseInput(field, values[field]) !== null);
      }
      showErrors(found);
      return;
    }
    if (result.status === "saved") {
      const stored = result.body;
      setValues((current) =>
        Object.fromEntries(
          FIELDS.map((f) => [f, parseInput(f, current[f]) === stored[f] ? current[f] : String(toDisplay(f, stored[f]))]),
        ) as Values,
      );
      setVersion(result.version);
      setSaved(result.body);
      setVolumes(result.volumes);
    }
    setNotice(result.status === "saved" ? "saved" : result.status);
    setFocus({ kind: "notice" });
  }

  function setValue(field: EquipmentField, text: string) {
    setAnnouncement("");
    setValues((current) => ({ ...current, [field]: text }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  }

  function resetField(field: EquipmentField) {
    setValue(field, PRESET_VALUES[field]);
    setFocus({ kind: "field", field });
  }

  function resetAll() {
    if (busy) return;
    setValues(PRESET_VALUES);
    setErrors({});
    setNotice(null);
    setAnnouncement(MESSAGES.resetAnnouncement);
  }

  function reload() {
    reloading.current = true;
    window.location.reload();
  }

  return (
    <>
      <div className={styles.srOnly} aria-live="polite">
        {announcement}
      </div>
      {notice && (
        <div
          ref={noticeRef}
          tabIndex={-1}
          role="status"
          className={notice === "fixFields" ? styles.warnNotice : styles.notice}
        >
          {MESSAGES[notice]}
          {notice === "conflict" && (
            <button type="button" className={styles.link} onClick={reload}>
              {MESSAGES.reloadAction}
            </button>
          )}
        </div>
      )}
      <p className={styles.summary}>
        Based on the {PRESET_NAME} preset ·{" "}
        {changedCount === 0 ? "no values changed" : `${changedCount} ${changedCount === 1 ? "value" : "values"} changed`}
      </p>
      <form onSubmit={onSave} noValidate aria-busy={busy}>
        <div className={styles.grid}>
          {GROUPS.map((group) => (
            <section key={group.title} aria-labelledby={group.id} className={styles.group}>
              <h2 id={group.id} className={styles.subtitle}>
                {group.title}
              </h2>
              {group.fields.map((field) => {
            const copy = FIELD_COPY[field];
            const preset = isPreset(field, values[field]);
            const error = errors[field];
            return (
              <div key={field} data-field={field}>
                <div className={styles.labelRow}>
                  <label htmlFor={field} className={styles.label}>
                    {copy.label}
                  </label>
                  <span className={preset ? styles.markerPreset : styles.markerChanged}>
                    {preset ? "preset" : "changed"}
                  </span>
                </div>
                <div className={styles.control}>
                  <input
                    id={field}
                    ref={(node) => {
                      fields.current[field] = node;
                    }}
                    name={field}
                    inputMode="decimal"
                    autoComplete="off"
                    readOnly={busy}
                    aria-invalid={error ? true : undefined}
                    aria-describedby={`${field}-help${error ? ` ${field}-error` : ""}`}
                    className={error ? `${styles.input} ${styles.invalid}` : styles.input}
                    value={values[field]}
                    onChange={(event) => setValue(field, event.target.value)}
                  />
                  <span className={styles.unit}>{copy.unit}</span>
                  <span className={styles.resetSlot}>
                    {!preset && (
                      <button
                        type="button"
                        className={styles.link}
                        aria-label={`Reset ${copy.label} to preset`}
                        aria-disabled={busy}
                        onClick={() => !busy && resetField(field)}
                      >
                        Reset
                      </button>
                    )}
                  </span>
                </div>
                <p id={`${field}-help`} className={styles.help}>
                  {copy.help}
                </p>
                {error && (
                  <p id={`${field}-error`} className={styles.fieldError}>
                    {error}
                  </p>
                )}
              </div>
            );
          })}
            </section>
          ))}
        </div>
        <div className={styles.actions}>
          <button type="submit" className={styles.primary} aria-disabled={busy}>
            {busy ? "Saving…" : "Save"}
          </button>
          <button
            type="button"
            className={styles.secondary}
            aria-disabled={busy}
            aria-describedby="reset-help"
            onClick={resetAll}
          >
            Reset all to preset
          </button>
          {dirty && <span className={styles.unsaved}>{MESSAGES.unsaved}</span>}
        </div>
        <p id="reset-help" className={styles.help}>
          {MESSAGES.resetHelp}
        </p>
      </form>
      <section aria-labelledby="preview-title" className={styles.preview}>
        <h2 id="preview-title" className={styles.subtitle}>
          Volumes preview
        </h2>
        <p className={styles.help}>
          A sample brew: {withUnit(SAMPLE_GRAIN_KG, "kg")} of grain, a {withUnit(SAMPLE_BOIL_TIME_MIN, "min")} boil and {withUnit(saved.batchSizeL, "L")} in
          the fermenter, on your saved equipment.
        </p>
        <dl className={styles.volumes}>
          <div>
            <dt>Pre-boil</dt>
            <dd data-testid="preview-preboil">{withUnit(volumes.preBoilL.toFixed(2), "L")}</dd>
          </div>
          <div>
            <dt>Mash</dt>
            <dd data-testid="preview-mash">{withUnit(volumes.mashL.toFixed(2), "L")}</dd>
          </div>
          <div>
            <dt>Sparge</dt>
            <dd data-testid="preview-sparge">{withUnit(volumes.spargeL.toFixed(2), "L")}</dd>
          </div>
        </dl>
      </section>
    </>
  );
}
