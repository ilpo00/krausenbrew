"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import type { FieldErrors } from "../../lib/library/body";
import type { OwnStyle } from "../../lib/library/repository";
import {
  STYLE_PARAMETERS,
  checkStyleTexts,
  parameterOf,
  type StyleField,
  type StyleParameter,
  type StyleTexts,
} from "../../lib/library/style";
import { createCustomStyle } from "./actions";
import { Notice, NumberRow } from "./form-parts";
import { MESSAGES, STYLE_COPY, createdStyle, styleFieldError } from "./messages";
import styles from "./library.module.css";

type Props = { onCreated: (item: OwnStyle) => void };
type NoticeState = { kind: "created"; name: string } | { kind: "failed" } | { kind: "fixFields" } | null;

export function StyleForm({ onCreated }: Props) {
  const [name, setName] = useState("");
  const [texts, setTexts] = useState<StyleTexts>({});
  const [errors, setErrors] = useState<FieldErrors>({});
  const [notice, setNotice] = useState<NoticeState>(null);
  const [busy, setBusy] = useState(false);
  const [focus, setFocus] = useState<{ target: string } | null>(null);
  const fields = useRef<Record<string, HTMLInputElement | null>>({});
  const noticeRef = useRef<HTMLDivElement>(null);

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
    setNotice(null);
    setErrors({});
    let result: Awaited<ReturnType<typeof createCustomStyle>>;
    try {
      result = await createCustomStyle({ name, body: checked.body });
    } catch {
      result = { status: "failed" };
    }
    setBusy(false);
    if (result.status === "invalid") {
      showErrors(result.errors, checked.order);
      return;
    }
    if (result.status === "created") {
      onCreated(result.item);
      setName("");
      setTexts({});
      setNotice({ kind: "created", name: result.item.name });
    } else {
      setNotice({ kind: "failed" });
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
        id={`style-${field}`}
        label={side === "Min" ? MESSAGES.minLabel : MESSAGES.maxLabel}
        ariaLabel={`${STYLE_COPY[parameter].label} ${side === "Min" ? "minimum" : "maximum"}`}
        unit={STYLE_COPY[parameter].unit}
        value={texts[field] ?? ""}
        invalid={Boolean(errors[field])}
        describedBy={errors[`${parameter}Min`] || errors[`${parameter}Max`] ? `style-${parameter}-error` : undefined}
        busy={busy}
        inputRef={(node) => {
          fields.current[field] = node;
        }}
        onChange={(text) => setText(field, text)}
      />
    );
  }

  return (
    <section aria-labelledby="new-style-title" className={styles.card}>
      <h2 id="new-style-title" className={styles.subtitle}>
        {MESSAGES.newStyleTitle}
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
              : MESSAGES.fixFields}
        </Notice>
      )}
      <form onSubmit={onSubmit} noValidate aria-busy={busy} className={styles.form}>
        <div>
          <label htmlFor="style-name" className={styles.label}>
            {MESSAGES.nameLabel}
          </label>
          <input
            id="style-name"
            ref={(node) => {
              fields.current.name = node;
            }}
            name="name"
            autoComplete="off"
            readOnly={busy}
            aria-invalid={errors.name ? true : undefined}
            aria-describedby={errors.name ? "style-name-error" : undefined}
            className={errors.name ? `${styles.input} ${styles.invalid}` : styles.input}
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              setErrors((current) => ({ ...current, name: undefined }));
            }}
          />
          {errors.name && (
            <p id="style-name-error" className={styles.fieldError}>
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
              <p id={`style-${parameter}-error`} className={styles.fieldError}>
                {styleFieldError(parameter, pairError)}
              </p>
            )}
          </fieldset>
          );
        })}
        <div className={styles.actions}>
          <button type="submit" className={styles.primary} aria-disabled={busy}>
            {busy ? MESSAGES.adding : MESSAGES.addStyle}
          </button>
        </div>
      </form>
    </section>
  );
}
