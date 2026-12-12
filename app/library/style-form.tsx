"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import type { FieldErrors } from "../../lib/library/body";
import type { OwnStyle } from "../../lib/library/repository";
import {
  STYLE_PARAMETERS,
  checkStyleTexts,
  parameterOf,
  toDisplay,
  STYLE_FIELDS,
  type StyleField,
  type StyleParameter,
  type StyleTexts,
} from "../../lib/library/style";
import { createCustomStyle, updateCustomStyle } from "./actions";
import { Notice, NumberRow } from "./form-parts";
import { MESSAGES, STYLE_COPY, createdStyle, inputText, styleFieldError } from "./messages";
import styles from "./library.module.css";

export type EditStyle = {
  item: OwnStyle;
  onSaved: (item: OwnStyle) => void;
  onBusy: (busy: boolean) => void;
};

type Props = { onCreated?: (item: OwnStyle) => void; edit?: EditStyle; onCancel?: () => void };
type NoticeState = { kind: "created"; name: string } | { kind: "failed" } | { kind: "stale" } | { kind: "fixFields" } | null;

function itemTexts(item: OwnStyle): StyleTexts {
  return Object.fromEntries(STYLE_FIELDS.map((field) => [field, inputText(toDisplay(field, item.body[field]))]));
}

export function StyleForm({ onCreated, edit, onCancel }: Props) {
  const prefix = edit ? "edit-style" : "style";
  const titleId = edit ? "edit-style-title" : "new-style-title";
  const [name, setName] = useState(edit?.item.name ?? "");
  const [texts, setTexts] = useState<StyleTexts>(() => (edit ? itemTexts(edit.item) : {}));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [notice, setNotice] = useState<NoticeState>(null);
  const [busy, setBusy] = useState(false);
  const [focus, setFocus] = useState<{ target: string } | null>(null);
  const fields = useRef<Record<string, HTMLInputElement | null>>({});
  const noticeRef = useRef<HTMLDivElement>(null);
  const editing = Boolean(edit);

  useEffect(() => {
    if (editing) fields.current.name?.focus();
  }, [editing]);

  useEffect(() => {
    if (focus === null) return;
    if (focus.target === "notice") noticeRef.current?.focus();
    else fields.current[focus.target]?.focus();
  }, [focus]);

  function showErrors(found: FieldErrors, order: string[]) {
    setErrors(found);
    setNotice({ kind: "fixFields" });
    setFocus({ target: order.find((field) => found[field]) ?? "notice" });
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const checked = checkStyleTexts(name, texts);
    if (Object.keys(checked.errors).length > 0) {
      showErrors(checked.errors, checked.order);
      return;
    }
    setBusy(true);
    edit?.onBusy(true);
    setNotice(null);
    setErrors({});
    let result: Awaited<ReturnType<typeof createCustomStyle | typeof updateCustomStyle>>;
    try {
      result = edit
        ? await updateCustomStyle({ id: edit.item.id, version: edit.item.version, name, body: checked.body })
        : await createCustomStyle({ name, body: checked.body });
    } catch {
      result = { status: "failed" };
    }
    setBusy(false);
    edit?.onBusy(false);
    if (result.status === "invalid") {
      showErrors(result.errors, checked.order);
      return;
    }
    if (result.status === "saved") {
      edit?.onSaved(result.item);
      return;
    }
    if (result.status === "created") {
      onCreated?.(result.item);
      setName("");
      setTexts({});
      setNotice({ kind: "created", name: result.item.name });
    } else {
      setNotice({ kind: result.status });
    }
    setFocus({ target: "notice" });
  }

  function setText(field: StyleField, text: string) {
    setTexts((current) => ({ ...current, [field]: text }));
    setErrors((current) => ({ ...current, [field]: undefined, [`${parameterOf(field)}Max`]: undefined }));
  }

  function row(parameter: StyleParameter, side: "Min" | "Max") {
    const field = `${parameter}${side}` as StyleField;
    return (
      <NumberRow
        id={`${prefix}-${field}`}
        label={side === "Min" ? MESSAGES.minLabel : MESSAGES.maxLabel}
        ariaLabel={`${STYLE_COPY[parameter].label} ${side === "Min" ? "minimum" : "maximum"}`}
        unit={STYLE_COPY[parameter].unit}
        value={texts[field] ?? ""}
        invalid={Boolean(errors[field])}
        describedBy={errors[`${parameter}Min`] || errors[`${parameter}Max`] ? `${prefix}-${parameter}-error` : undefined}
        busy={busy}
        inputRef={(node) => {
          fields.current[field] = node;
        }}
        onChange={(text) => setText(field, text)}
      />
    );
  }

  function cancel() {
    if (!busy) onCancel?.();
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
        {edit ? MESSAGES.editStyleTitle : MESSAGES.newStyleTitle}
      </h2>
      <p className={styles.help}>{MESSAGES.newStyleHelp}</p>
      {notice && (
        <Notice
          ref={noticeRef}
          role={notice.kind === "created" ? "status" : "alert"}
        >
          {notice.kind === "created"
            ? createdStyle(notice.name)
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
        {STYLE_PARAMETERS.map((parameter) => {
          const pairError = errors[`${parameter}Min`] ?? errors[`${parameter}Max`];
          return (
          <fieldset key={parameter} className={styles.fieldset}>
            <legend className={styles.legend}>{STYLE_COPY[parameter].label}</legend>
            <p className={styles.help}>{STYLE_COPY[parameter].help}</p>
            <div className={styles.pair}>
              {row(parameter, "Min")}
              {row(parameter, "Max")}
            </div>
            {pairError && (
              <p id={`${prefix}-${parameter}-error`} className={styles.fieldError}>
                {styleFieldError(parameter, pairError)}
              </p>
            )}
          </fieldset>
          );
        })}
        <div className={styles.actions}>
          <button type="submit" className={styles.primary} aria-disabled={busy}>
            {edit ? (busy ? MESSAGES.saving : MESSAGES.save) : busy ? MESSAGES.adding : MESSAGES.addStyle}
          </button>
          {onCancel && (
            <button type="button" className={styles.secondary} aria-disabled={busy ? true : undefined} onClick={cancel}>
              {MESSAGES.cancel}
            </button>
          )}
        </div>
      </form>
    </section>
  );
}
