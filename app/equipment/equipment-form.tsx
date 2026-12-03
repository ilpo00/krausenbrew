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
import { PRESET } from "../../lib/equipment/preset";
import { SAMPLE_BOIL_TIME_MIN, SAMPLE_GRAIN_KG } from "../../lib/equipment/sample";
import { saveEquipment } from "./actions";
import { FIELD_COPY, MESSAGES, fieldError, type SaveNotice } from "./messages";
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

function isPreset(field: EquipmentField, text: string): boolean {
  return parseInput(field, text) === PRESET[field];
}

export function EquipmentForm({ id, initialVersion, initialBody, initialVolumes }: Props) {
  const [values, setValues] = useState<Values>(() => toValues(initialBody));
  const [errors, setErrors] = useState<Partial<Record<EquipmentField, string>>>({});
  const [version, setVersion] = useState(initialVersion);
  const [savedBatchSize, setSavedBatchSize] = useState(initialBody.batchSizeL);
  const [volumes, setVolumes] = useState(initialVolumes);
  const [notice, setNotice] = useState<SaveNotice | "fixFields" | null>(null);
  const [busy, setBusy] = useState(false);
  const [focus, setFocus] = useState<Focus | null>(null);
  const fields = useRef<Partial<Record<EquipmentField, HTMLInputElement | null>>>({});
  const noticeRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (focus === null) return;
    if (focus.kind === "notice") noticeRef.current?.focus();
    else fields.current[focus.field]?.focus();
  }, [focus]);

  function invalidFields(): Partial<Record<EquipmentField, string>> {
    const found: Partial<Record<EquipmentField, string>> = {};
    for (const field of FIELDS) {
      const parsed = parseInput(field, values[field]);
      if (!inRange(field, parsed)) found[field] = fieldError(field, parsed !== null);
    }
    return found;
  }

  function showErrors(found: Partial<Record<EquipmentField, string>>) {
    setErrors(found);
    setNotice("fixFields");
    const first = FIELDS.find((f) => found[f]);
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
      for (const field of FIELDS) {
        if (result.errors[field]) found[field] = fieldError(field, parseInput(field, values[field]) !== null);
      }
      showErrors(found);
      return;
    }
    if (result.status === "saved") {
      setValues(toValues(result.body));
      setVersion(result.version);
      setSavedBatchSize(result.body.batchSizeL);
      setVolumes(result.volumes);
    }
    setNotice(result.status === "saved" ? "saved" : result.status);
    setFocus({ kind: "notice" });
  }

  function setValue(field: EquipmentField, text: string) {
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
  }

  return (
    <>
      {notice && (
        <p
          ref={noticeRef}
          tabIndex={-1}
          role="status"
          className={notice === "fixFields" ? styles.warnNotice : styles.notice}
        >
          {MESSAGES[notice]}
        </p>
      )}
      <form onSubmit={onSave} noValidate aria-busy={busy} className={styles.form}>
        <div className={styles.grid}>
          {FIELDS.map((field) => {
            const copy = FIELD_COPY[field];
            const preset = isPreset(field, values[field]);
            const error = errors[field];
            return (
              <div key={field} data-field={field} className={styles.field}>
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
        </div>
        <div className={styles.actions}>
          <button type="submit" className={styles.primary} aria-disabled={busy}>
            {busy ? "Saving…" : "Save"}
          </button>
          <button type="button" className={styles.secondary} aria-disabled={busy} onClick={resetAll}>
            Reset all to preset
          </button>
        </div>
      </form>
      <section aria-labelledby="preview-title" className={styles.preview}>
        <h2 id="preview-title" className={styles.subtitle}>
          Volumes preview
        </h2>
        <p className={styles.help}>
          A sample brew: {SAMPLE_GRAIN_KG} kg of grain, a {SAMPLE_BOIL_TIME_MIN} min boil and {savedBatchSize} L in
          the fermenter, on your saved equipment.
        </p>
        <dl className={styles.volumes}>
          <div>
            <dt>Pre-boil</dt>
            <dd data-testid="preview-preboil">{volumes.preBoilL.toFixed(2)} L</dd>
          </div>
          <div>
            <dt>Mash</dt>
            <dd data-testid="preview-mash">{volumes.mashL.toFixed(2)} L</dd>
          </div>
          <div>
            <dt>Sparge</dt>
            <dd data-testid="preview-sparge">{volumes.spargeL.toFixed(2)} L</dd>
          </div>
        </dl>
      </section>
    </>
  );
}
