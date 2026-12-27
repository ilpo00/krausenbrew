"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { FIELDS, inRange, parseInput, validName, type WaterField, type WaterProfileBody } from "../../lib/water/body";
import type { WaterProfile } from "../../lib/water/repository";
import { deleteWaterProfile, saveWaterProfile } from "./actions";
import { FIELD_LABEL, MESSAGES, fieldError, invalidNotice, type CardNotice } from "./messages";
import styles from "./water.module.css";
import v2Styles from "./water-v2.module.css";

type Props = {
  id: string;
  initial: WaterProfile | null;
  v2?: boolean;
  onSaved: (profile: WaterProfile) => void;
  onDeleted: (name: string) => void;
  onCancel: () => void;
};

type Values = Record<WaterField, string>;
type Errors = { name?: string; fields: Partial<Record<WaterField, string>> };
type Target = "notice" | "name" | "delete" | "keep" | { field: WaterField };
type Focus = { to: Target };

function toValues(body: WaterProfileBody | null): Values {
  return Object.fromEntries(FIELDS.map((f) => [f, body ? String(body[f]) : ""])) as Values;
}

export function ProfileForm({ id, initial, v2, onSaved, onDeleted, onCancel }: Props) {
  const [name, setName] = useState(initial?.name ?? "");
  const [values, setValues] = useState<Values>(() => toValues(initial?.body ?? null));
  const [saved, setSaved] = useState<WaterProfile | null>(initial);
  const [errors, setErrors] = useState<Errors>({ fields: {} });
  const [notice, setNotice] = useState<CardNotice | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [open, setOpen] = useState(initial === null);
  const [focus, setFocus] = useState<Focus | null>(initial ? null : { to: "name" });
  const noticeRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const deleteRef = useRef<HTMLButtonElement>(null);
  const keepRef = useRef<HTMLButtonElement>(null);
  const fields = useRef<Partial<Record<WaterField, HTMLInputElement | null>>>({});

  useEffect(() => {
    if (focus === null) return;
    const { to } = focus;
    if (to === "notice") noticeRef.current?.focus();
    else if (to === "name") nameRef.current?.focus();
    else if (to === "delete") deleteRef.current?.focus();
    else if (to === "keep") keepRef.current?.focus();
    else fields.current[to.field]?.focus();
  }, [focus]);

  function validate(): Errors {
    const found: Errors = { fields: {} };
    if (!validName(name)) found.name = MESSAGES.nameError;
    for (const field of FIELDS) {
      const parsed = parseInput(values[field]);
      if (!inRange(parsed)) found.fields[field] = fieldError(field, values[field], parsed !== null);
    }
    return found;
  }

  function showErrors(found: Errors) {
    setErrors(found);
    setNotice(invalidNotice(FIELDS.filter((f) => found.fields[f]).map((f) => values[f])));
    const first = FIELDS.find((f) => found.fields[f]);
    if (found.name || first) setOpen(true);
    setFocus({ to: found.name ? "name" : first ? { field: first } : "notice" });
  }

  async function onSave(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const found = validate();
    if (found.name || FIELDS.some((f) => found.fields[f])) {
      showErrors(found);
      return;
    }
    const body = Object.fromEntries(FIELDS.map((f) => [f, parseInput(values[f])]));
    setBusy(true);
    setNotice(null);
    setErrors({ fields: {} });
    let result: Awaited<ReturnType<typeof saveWaterProfile>>;
    try {
      result = await saveWaterProfile(id, saved ? saved.version : null, { name, body });
    } catch {
      result = { status: "failed" };
    }
    setBusy(false);
    if (result.status === "invalid") {
      const next: Errors = { name: result.nameInvalid ? MESSAGES.nameError : undefined, fields: {} };
      for (const field of FIELDS) {
        if (result.errors[field]) next.fields[field] = fieldError(field, values[field], parseInput(values[field]) !== null);
      }
      showErrors(next);
      return;
    }
    if (result.status === "saved") {
      setSaved(result.profile);
      onSaved(result.profile);
      setName(result.profile.name);
      setValues(toValues(result.profile.body));
    }
    setNotice(result.status);
    setFocus({ to: "notice" });
  }

  async function onDelete() {
    if (busy || !saved) return;
    setBusy(true);
    setNotice(null);
    let result: Awaited<ReturnType<typeof deleteWaterProfile>>;
    try {
      result = await deleteWaterProfile(id, saved.version);
    } catch {
      result = { status: "failed" };
    }
    setBusy(false);
    if (result.status === "deleted") {
      onDeleted(saved.name);
      return;
    }
    setConfirming(false);
    setNotice(result.status === "conflict" ? "deleteConflict" : "deleteFailed");
    setFocus({ to: "notice" });
  }

  function clearSaved() {
    if (v2) setNotice((current) => (current === "saved" ? null : current));
  }

  function setValue(field: WaterField, text: string) {
    clearSaved();
    setValues((current) => ({ ...current, [field]: text }));
    setErrors((current) => ({ ...current, fields: { ...current.fields, [field]: undefined } }));
  }

  const heading = saved ? saved.name : "New profile";
  const nameId = `${id}-name`;
  const editorId = `${id}-editor`;
  const unsaved =
    saved !== null && (name !== saved.name || FIELDS.some((f) => parseInput(values[f]) !== saved.body[f]));

  const title = (
    <h2 id={`${id}-title`} className={styles.subtitle}>
      {heading}
    </h2>
  );
  const editor = (
    <>
      <form onSubmit={onSave} noValidate aria-busy={busy}>
        <div className={styles.grid}>
          <div className={styles.nameField}>
            <label htmlFor={nameId} className={styles.label}>
              Name
            </label>
            <input
              id={nameId}
              ref={nameRef}
              name="name"
              maxLength={100}
              autoComplete="off"
              readOnly={busy}
              aria-invalid={errors.name ? true : undefined}
              aria-describedby={errors.name ? `${nameId}-error` : undefined}
              className={errors.name ? `${styles.input} ${styles.invalid}` : styles.input}
              value={name}
              onChange={(event) => {
                clearSaved();
                setName(event.target.value);
                setErrors((current) => ({ ...current, name: undefined }));
              }}
            />
            {errors.name && (
              <p id={`${nameId}-error`} className={styles.fieldError}>
                {errors.name}
              </p>
            )}
          </div>
          {FIELDS.map((field) => {
            const error = errors.fields[field];
            const fieldId = `${id}-${field}`;
            return (
              <div key={field} data-field={field}>
                <label htmlFor={fieldId} className={styles.label}>
                  {v2 ? FIELD_LABEL[field] : `${FIELD_LABEL[field]} (ppm)`}
                </label>
                <input
                  id={fieldId}
                  ref={(node) => {
                    fields.current[field] = node;
                  }}
                  name={field}
                  inputMode="decimal"
                  autoComplete="off"
                  readOnly={busy}
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? `${fieldId}-error` : undefined}
                  className={error ? `${styles.input} ${styles.invalid}` : styles.input}
                  value={values[field]}
                  onChange={(event) => setValue(field, event.target.value)}
                />
                {error && (
                  <p id={`${fieldId}-error`} className={styles.fieldError}>
                    {error}
                  </p>
                )}
              </div>
            );
          })}
        </div>
        <div className={styles.actions}>
          <button
            type="submit"
            className={styles.primary}
            aria-disabled={busy}
            aria-label={!busy && saved ? `Save ${saved.name}` : undefined}
          >
            {busy ? "Saving…" : saved ? "Save" : "Create"}
          </button>
          {saved ? (
            <button
              ref={deleteRef}
              type="button"
              className={styles.secondary}
              aria-disabled={busy}
              aria-label={`Delete ${saved.name}`}
              onClick={() => {
                if (busy) return;
                setConfirming(true);
                setFocus({ to: "keep" });
              }}
            >
              Delete
            </button>
          ) : (
            <button type="button" className={styles.secondary} aria-disabled={busy} onClick={() => !busy && onCancel()}>
              Cancel
            </button>
          )}
        </div>
      </form>
      {confirming && saved && (
        <div className={styles.confirm} role="group" aria-label={`Confirm deleting ${saved.name}`}>
          <p className={styles.help}>
            Delete “{saved.name}”? {MESSAGES.deleteWarning}
          </p>
          <div className={styles.actions}>
            <button
              type="button"
              className={styles.primary}
              aria-disabled={busy}
              onClick={() => void onDelete()}
            >
              {busy ? "Deleting…" : "Delete profile"}
            </button>
            <button
              ref={keepRef}
              type="button"
              className={styles.secondary}
              aria-disabled={busy}
              onClick={() => {
                if (busy) return;
                setConfirming(false);
                setFocus({ to: "delete" });
              }}
            >
              Keep it
            </button>
          </div>
        </div>
      )}
    </>
  );

  return (
    <section aria-labelledby={`${id}-title`} className={styles.card}>
      {v2 ? (
        <>
          <div className={v2Styles.head}>
            {title}
            {saved && (
              <button
                type="button"
                className={`${styles.secondary} ${v2Styles.toggle}`}
                aria-expanded={open}
                aria-controls={editorId}
                aria-label={`Edit ${saved.name}`}
                onClick={() => setOpen((current) => !current)}
              >
                Edit
                <svg className={v2Styles.chevron} viewBox="0 0 14 14" aria-hidden="true">
                  <path d="M2 5l5 5 5-5" />
                </svg>
              </button>
            )}
          </div>
          {saved && (
            <>
              <div className={v2Styles.caption}>
                <span>ppm</span>
                {unsaved && !open && <strong>Not saved</strong>}
              </div>
              <dl className={v2Styles.ions}>
                {FIELDS.map((field) => (
                  <div key={field}>
                    <dt>{FIELD_LABEL[field]}</dt>
                    <dd>{saved.body[field]}</dd>
                  </div>
                ))}
              </dl>
            </>
          )}
        </>
      ) : (
        title
      )}
      {notice && (
        <div ref={noticeRef} tabIndex={-1} role="status" className={styles.notice}>
          {MESSAGES[notice]}
          {(notice === "conflict" || notice === "deleteConflict") && (
            <button type="button" className={styles.link} onClick={() => window.location.reload()}>
              {MESSAGES.reloadAction}
            </button>
          )}
        </div>
      )}
      {v2 ? (
        <div id={editorId} className={v2Styles.editor} hidden={!open}>
          {editor}
        </div>
      ) : (
        editor
      )}
    </section>
  );
}
