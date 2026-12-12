"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  KINDS,
  KIND_FIELDS,
  isKind,
  type FermentableBody,
  type FieldErrors,
  type IngredientTexts,
  type Kind,
  type NumberField,
  toDisplay,
} from "../../lib/library/body";
import type { OwnIngredient } from "../../lib/library/repository";
import { createCustomIngredient, updateCustomIngredient, type CreateResult, type UpdateResult } from "./actions";
import { saveIngredient } from "./save-ingredient";
import { Notice, NumberRow } from "./form-parts";
import {
  FIELD_COPY,
  KIND_LABEL,
  MESSAGES,
  createdIngredient,
  inputText,
  numberFieldError,
} from "./messages";
import styles from "./library.module.css";

export type EditIngredient = {
  item: OwnIngredient;
  onSaved: (item: OwnIngredient) => void;
  onBusy: (busy: boolean) => void;
};

type Props = {
  onCreated?: (item: OwnIngredient) => void;
  edit?: EditIngredient;
  fixedKind?: Kind;
  initialName?: string;
  onCancel?: () => void;
};
type NoticeState = { kind: "created"; name: string } | { kind: "failed" } | { kind: "stale" } | { kind: "fixFields" } | null;

function itemTexts(item: OwnIngredient): IngredientTexts {
  const body = item.body as unknown as Record<NumberField, number>;
  return Object.fromEntries(KIND_FIELDS[item.kind].map((field) => [field, inputText(toDisplay(field, body[field]))]));
}
type Focus = { target: "notice" } | { target: "field"; id: string };

export function IngredientForm({ onCreated, edit, fixedKind: pickedKind, initialName = "", onCancel }: Props) {
  const fixedKind = edit?.item.kind ?? pickedKind;
  const prefix = edit ? "edit-ingredient" : "ingredient";
  const titleId = edit ? "edit-ingredient-title" : "new-ingredient-title";
  const [kind, setKind] = useState<Kind>(fixedKind ?? "fermentable");
  const [name, setName] = useState(edit?.item.name ?? initialName);
  const [texts, setTexts] = useState<IngredientTexts>(() => (edit ? itemTexts(edit.item) : {}));
  const [fermentable, setFermentable] = useState(
    edit?.item.kind === "fermentable" ? (edit.item.body as FermentableBody).fermentable : true,
  );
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
    edit?.onBusy(true);
    setNotice(null);
    setErrors({});
    const outcome = await saveIngredient<CreateResult<OwnIngredient> | UpdateResult<OwnIngredient>>(
      edit
        ? (input) => updateCustomIngredient({ ...input, id: edit.item.id, version: edit.item.version })
        : createCustomIngredient,
      kind,
      name,
      texts,
      fermentable,
    );
    setBusy(false);
    edit?.onBusy(false);
    if (outcome.status === "fixFields") {
      showErrors(outcome.errors, outcome.order);
      return;
    }
    if (outcome.status === "saved") {
      edit?.onSaved(outcome.item);
      return;
    }
    if (outcome.status === "created") {
      onCreated?.(outcome.item);
      if (fixedKind) return;
      setName("");
      setTexts({});
      setFermentable(true);
      setNotice({ kind: "created", name: outcome.item.name });
    } else {
      setNotice({ kind: outcome.status });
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

  function cancel() {
    if (!(edit && busy)) onCancel?.();
  }

  return (
    <section
      aria-labelledby={titleId}
      className={styles.card}
      onKeyDown={(event) => {
        if (event.key === "Escape" && onCancel) {
          event.preventDefault();
          cancel();
        }
      }}
    >
      <h2 id={titleId} className={styles.subtitle}>
        {edit ? MESSAGES.editIngredientTitle : MESSAGES.newIngredientTitle}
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
              : notice.kind === "stale"
                ? MESSAGES.stale
                : edit
                  ? MESSAGES.fixFieldsEdit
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
          <label htmlFor={`${prefix}-kind`} className={styles.label}>
            {MESSAGES.kindLabel}
          </label>
          <select
            id={`${prefix}-kind`}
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
          <label htmlFor={`${prefix}-name`} className={styles.label}>
            {MESSAGES.nameLabel}
          </label>
          <input
            id={`${prefix}-name`}
            ref={(node) => {
              fields.current.name = node;
            }}
            name="name"
            autoComplete="off"
            readOnly={busy}
            aria-invalid={errors.name ? true : undefined}
            aria-describedby={errors.name ? `${prefix}-name-error` : undefined}
            className={errors.name ? `${styles.input} ${styles.invalid}` : styles.input}
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              setErrors((current) => ({ ...current, name: undefined }));
            }}
          />
          {errors.name && (
            <p id={`${prefix}-name-error`} className={styles.fieldError}>
              {MESSAGES.nameError}
            </p>
          )}
        </div>
        {KIND_FIELDS[kind].map((field) => {
          const error = errors[field];
          return (
            <NumberRow
              key={`${kind}-${field}`}
              id={`${prefix}-${field}`}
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
                aria-describedby={`${prefix}-fermentable-help`}
                onChange={(event) => !busy && setFermentable(event.target.checked)}
              />
              {MESSAGES.fermentableLabel}
            </label>
            <p id={`${prefix}-fermentable-help`} className={styles.help}>
              {MESSAGES.fermentableHelp}
            </p>
          </div>
        )}
        <div className={styles.actions}>
          <button type="submit" className={styles.primary} aria-disabled={busy}>
            {edit ? (busy ? MESSAGES.saving : MESSAGES.save) : busy ? MESSAGES.adding : MESSAGES.addIngredient}
          </button>
          {onCancel && (
            <button type="button" className={styles.secondary} aria-disabled={edit && busy ? true : undefined} onClick={cancel}>
              {MESSAGES.cancel}
            </button>
          )}
        </div>
      </form>
    </section>
  );
}
