"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  KINDS,
  KIND_FIELDS,
  isKind,
  type FieldErrors,
  type IngredientTexts,
  type Kind,
  type NumberField,
} from "../../lib/library/body";
import type { OwnIngredient } from "../../lib/library/repository";
import { createCustomIngredient } from "./actions";
import { saveIngredient } from "./save-ingredient";
import { Notice, NumberRow } from "./form-parts";
import {
  FIELD_COPY,
  KIND_LABEL,
  MESSAGES,
  createdIngredient,
  numberFieldError,
} from "./messages";
import styles from "./library.module.css";

type Props = {
  onCreated: (item: OwnIngredient) => void;
  fixedKind?: Kind;
  initialName?: string;
  onCancel?: () => void;
};
type NoticeState = { kind: "created"; name: string } | { kind: "failed" } | { kind: "fixFields" } | null;
type Focus = { target: "notice" } | { target: "field"; id: string };

export function IngredientForm({ onCreated, fixedKind, initialName = "", onCancel }: Props) {
  const [kind, setKind] = useState<Kind>(fixedKind ?? "fermentable");
  const [name, setName] = useState(initialName);
  const [texts, setTexts] = useState<IngredientTexts>({});
  const [fermentable, setFermentable] = useState(true);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [notice, setNotice] = useState<NoticeState>(null);
  const [busy, setBusy] = useState(false);
  const [focus, setFocus] = useState<Focus | null>(null);
  const fields = useRef<Record<string, HTMLInputElement | null>>({});
  const noticeRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (fixedKind) fields.current.name?.focus();
  }, [fixedKind]);

  useEffect(() => {
    if (focus === null) return;
    if (focus.target === "notice") noticeRef.current?.focus();
    else fields.current[focus.id]?.focus();
  }, [focus]);

  function showErrors(found: FieldErrors, order: string[]) {
    setErrors(found);
    setNotice({ kind: "fixFields" });
    const first = order.find((field) => found[field]);
    setFocus(first ? { target: "field", id: first } : { target: "notice" });
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setNotice(null);
    setErrors({});
    const outcome = await saveIngredient(createCustomIngredient, kind, name, texts, fermentable);
    setBusy(false);
    if (outcome.status === "fixFields") {
      showErrors(outcome.errors, outcome.order);
      return;
    }
    if (outcome.status === "created") {
      onCreated(outcome.item);
      if (fixedKind) return;
      setName("");
      setTexts({});
      setFermentable(true);
      setNotice({ kind: "created", name: outcome.item.name });
    } else {
      setNotice({ kind: "failed" });
    }
    setFocus({ target: "notice" });
  }

  function changeKind(value: string) {
    if (busy || !isKind(value)) return;
    setKind(value);
    setTexts({});
    setErrors({});
    setNotice(null);
  }

  function setText(field: NumberField, text: string) {
    setTexts((current) => ({ ...current, [field]: text }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  }

  return (
    <section
      aria-labelledby="new-ingredient-title"
      className={styles.card}
      onKeyDown={(event) => {
        if (event.key === "Escape" && onCancel) {
          event.preventDefault();
          onCancel();
        }
      }}
    >
      <h2 id="new-ingredient-title" className={styles.subtitle}>
        {MESSAGES.newIngredientTitle}
      </h2>
      {notice && (
        <Notice
          ref={noticeRef}
          role={notice.kind === "created" ? "status" : "alert"}
        >
          {notice.kind === "created"
            ? createdIngredient(notice.name)
            : notice.kind === "failed"
              ? MESSAGES.failed
              : MESSAGES.fixFields}
        </Notice>
      )}
      <form onSubmit={onSubmit} noValidate aria-busy={busy} className={styles.form}>
        {fixedKind ? (
          <p className={styles.help}>
            {MESSAGES.kindLabel}: {KIND_LABEL[fixedKind]}
          </p>
        ) : (
        <div>
          <label htmlFor="ingredient-kind" className={styles.label}>
            {MESSAGES.kindLabel}
          </label>
          <select
            id="ingredient-kind"
            name="kind"
            className={styles.input}
            value={kind}
            aria-disabled={busy}
            onChange={(event) => changeKind(event.target.value)}
          >
            {KINDS.map((option) => (
              <option key={option} value={option}>
                {KIND_LABEL[option]}
              </option>
            ))}
          </select>
        </div>
        )}
        <div>
          <label htmlFor="ingredient-name" className={styles.label}>
            {MESSAGES.nameLabel}
          </label>
          <input
            id="ingredient-name"
            ref={(node) => {
              fields.current.name = node;
            }}
            name="name"
            autoComplete="off"
            readOnly={busy}
            aria-invalid={errors.name ? true : undefined}
            aria-describedby={errors.name ? "ingredient-name-error" : undefined}
            className={errors.name ? `${styles.input} ${styles.invalid}` : styles.input}
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              setErrors((current) => ({ ...current, name: undefined }));
            }}
          />
          {errors.name && (
            <p id="ingredient-name-error" className={styles.fieldError}>
              {MESSAGES.nameError}
            </p>
          )}
        </div>
        {KIND_FIELDS[kind].map((field) => {
          const error = errors[field];
          return (
            <NumberRow
              key={`${kind}-${field}`}
              id={`ingredient-${field}`}
              label={FIELD_COPY[field].label}
              unit={FIELD_COPY[field].unit}
              help={FIELD_COPY[field].help}
              value={texts[field] ?? ""}
              error={error ? numberFieldError(field, error) : undefined}
              busy={busy}
              inputRef={(node) => {
                fields.current[field] = node;
              }}
              onChange={(text) => setText(field, text)}
            />
          );
        })}
        {kind === "fermentable" && (
          <div>
            <label className={styles.check}>
              <input
                type="checkbox"
                name="fermentable"
                checked={fermentable}
                aria-describedby="ingredient-fermentable-help"
                onChange={(event) => !busy && setFermentable(event.target.checked)}
              />
              {MESSAGES.fermentableLabel}
            </label>
            <p id="ingredient-fermentable-help" className={styles.help}>
              {MESSAGES.fermentableHelp}
            </p>
          </div>
        )}
        <div className={styles.actions}>
          <button type="submit" className={styles.primary} aria-disabled={busy}>
            {busy ? MESSAGES.adding : MESSAGES.addIngredient}
          </button>
          {onCancel && (
            <button type="button" className={styles.secondary} onClick={onCancel}>
              {MESSAGES.cancel}
            </button>
          )}
        </div>
      </form>
    </section>
  );
}
