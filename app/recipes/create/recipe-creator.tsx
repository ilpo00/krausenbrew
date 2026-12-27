"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type FormEvent, type Ref } from "react";
import { getOutbox } from "../../../lib/outbox/browser";
import { DRY_HOP_GUIDANCE, DRY_HOP_GUIDANCE_LABEL, defaultDryHopGPerL } from "../../../lib/recipe-gen/dry-hop";
import { isCloneRequest } from "../../../lib/recipe-gen/request";
import { SHORTCUTS, selectionsToSend, shownSelections, styleFamily, type SelectionChoices } from "../../../lib/recipe-gen/selections";
import { SCHEMA_VERSION, TABLE } from "../../../lib/recipe/body";
import recipes from "../recipes.module.css";
import { DraftPreview } from "./draft-preview";
import {
  CLONE_WARNING,
  DRY_HOP_UNUSED,
  NOT_SWITCHED_ON,
  PROMPT_NOTICE,
  REFERENCE_HINT,
  SAVE_FAILED,
  bodyToSave,
  generateErrorMessage,
  type Draft,
} from "./messages";
import styles from "./recipe-creator.module.css";

const UNUSED_ID = "creator-dry-hop-unused";

type DryHopFields = { family: string; rate: string };

export type FormValues = {
  prompt: string;
  text: string;
  boil: string;
  choices: SelectionChoices;
  dryHop: DryHopFields | null;
};

export const INITIAL_VALUES: FormValues = {
  prompt: "",
  text: "",
  boil: "60",
  choices: {},
  dryHop: null,
};

const defaultDryHop = (family: string): DryHopFields => ({ family, rate: String(defaultDryHopGPerL(family)) });

const dryHopFields = ({ prompt, dryHop }: FormValues): DryHopFields => dryHop ?? defaultDryHop(styleFamily(prompt).dryHopFamily);

export function requestBody(values: FormValues) {
  const selections = selectionsToSend(values.prompt, values.choices);
  const fields = dryHopFields(values);
  return {
    prompt: values.prompt,
    dryHopGPerL: Number(selections.dryHop === "out" ? defaultDryHop(fields.family).rate : fields.rate),
    boilTimeMin: Number(values.boil),
    ...(Object.keys(selections).length > 0 && { selections }),
    references: values.text === "" ? {} : { text: values.text },
  };
}

type FormProps = {
  values: FormValues;
  onChange: (values: FormValues) => void;
  onGenerate: () => void;
  busy: boolean;
  off: boolean;
  message: string | null;
  notice?: Ref<HTMLParagraphElement>;
  promptRef?: Ref<HTMLTextAreaElement>;
};

export function CreatorForm({ values, onChange, onGenerate, busy, off, message, notice, promptRef }: FormProps) {
  const set = (patch: Partial<FormValues>) => onChange({ ...values, ...patch });
  const shown = shownSelections(values.prompt, values.choices);
  const dryHopOut = shown.some(({ id, value }) => id === "dryHop" && value === "out");
  const { family, rate } = dryHopFields(values);
  const showShortcuts = values.prompt.trim() === "" || SHORTCUTS.some(({ text }) => text === values.prompt);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onGenerate();
  };
  return (
    <form className={off ? `${styles.form} ${styles.off}` : styles.form} onSubmit={submit}>
      <div className={styles.field}>
        <label htmlFor="creator-prompt" className={styles.label}>
          What do you want to brew?
        </label>
        <textarea
          id="creator-prompt"
          ref={promptRef}
          className={styles.input}
          rows={3}
          maxLength={1000}
          required
          disabled={off}
          value={values.prompt}
          onChange={(event) => set({ prompt: event.target.value })}
        />
        {isCloneRequest(values.prompt) && <p className={styles.clone}>{CLONE_WARNING}</p>}
      </div>
      {showShortcuts && (
        <div role="group" aria-labelledby="creator-shortcuts" className={styles.field}>
          <p id="creator-shortcuts" className={styles.help}>
            Or start from a style
          </p>
          <div className={styles.shortcuts}>
            {SHORTCUTS.map(({ label, text }) => (
              <button
                key={text}
                type="button"
                className={`${recipes.signOut} ${styles.shortcut}`}
                aria-pressed={values.prompt === text}
                disabled={off}
                onClick={() => set({ prompt: text })}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}
      {shown.map(({ id, label, help, options, value }) => (
        <fieldset key={id} className={styles.selection} aria-describedby={help && `creator-${id}-hint`}>
          <legend className={styles.label}>{label}</legend>
          {help && (
            <p id={`creator-${id}-hint`} className={styles.help}>
              {help}
            </p>
          )}
          <div className={styles.options}>
            {options.map((option) => (
              <label key={option.value} className={styles.choice}>
                <input
                  type="radio"
                  name={`creator-${id}`}
                  value={option.value}
                  checked={value === option.value}
                  disabled={off}
                  onChange={() => set({ choices: { ...values.choices, [id]: option.value } })}
                />
                {option.label}
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      <details
        className={styles.advanced}
        onInvalidCapture={(event) => {
          event.currentTarget.open = true;
        }}
      >
        <summary>Advanced</summary>
        <div className={styles.advancedFields}>
          <div className={styles.grid}>
            <div className={styles.field}>
              <label htmlFor="creator-boil" className={styles.label}>
                Boil time (min)
              </label>
              <input
                id="creator-boil"
                type="number"
                inputMode="numeric"
                className={styles.input}
                min={30}
                max={90}
                step={1}
                required
                disabled={off}
                value={values.boil}
                onChange={(event) => set({ boil: event.target.value })}
              />
            </div>
            <div className={styles.field}>
              <label htmlFor="creator-family" className={styles.label}>
                Dry-hop style
              </label>
              <select
                id="creator-family"
                className={styles.input}
                aria-describedby={dryHopOut ? UNUSED_ID : undefined}
                disabled={off || dryHopOut}
                value={family}
                onChange={(event) => set({ dryHop: defaultDryHop(event.target.value) })}
              >
                {DRY_HOP_GUIDANCE.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>
            <div className={styles.field}>
              <label htmlFor="creator-rate" className={styles.label}>
                Dry-hop rate (g/L)
              </label>
              <input
                id="creator-rate"
                type="number"
                inputMode="decimal"
                className={styles.input}
                min={0.5}
                max={20}
                step="any"
                required
                aria-describedby={dryHopOut ? `creator-rate-hint ${UNUSED_ID}` : "creator-rate-hint"}
                disabled={off || dryHopOut}
                value={rate}
                onChange={(event) => set({ dryHop: { family, rate: event.target.value } })}
              />
              <p id="creator-rate-hint" className={styles.help}>
                {DRY_HOP_GUIDANCE_LABEL}
              </p>
            </div>
          </div>
          {dryHopOut && (
            <p id={UNUSED_ID} className={styles.help}>
              {DRY_HOP_UNUSED}
            </p>
          )}
          <div className={styles.field}>
            <label htmlFor="creator-text" className={styles.label}>
              Reference text (optional)
            </label>
            <textarea
              id="creator-text"
              className={styles.input}
              rows={4}
              maxLength={4000}
              aria-describedby="creator-text-hint"
              disabled={off}
              value={values.text}
              onChange={(event) => set({ text: event.target.value })}
            />
            <p id="creator-text-hint" className={styles.help}>
              {REFERENCE_HINT}
            </p>
          </div>
        </div>
      </details>
      <p className={styles.help}>{PROMPT_NOTICE}</p>
      <div className={styles.actions}>
        <button type="submit" className={recipes.primary} aria-disabled={busy || off ? true : undefined}>
          {busy ? "Generating…" : "Generate"}
        </button>
      </div>
      {message && (
        <p ref={notice} tabIndex={-1} role="alert" className={off ? `${recipes.notice} ${styles.offNotice}` : recipes.notice}>
          {message}
        </p>
      )}
    </form>
  );
}

export function RecipeCreator({ userId, switchedOn }: { userId: string; switchedOn: boolean }) {
  const router = useRouter();
  const [values, setValues] = useState(INITIAL_VALUES);
  const [busy, setBusy] = useState(false);
  const [off, setOff] = useState(!switchedOn);
  const [message, setMessage] = useState<string | null>(switchedOn ? null : NOT_SWITCHED_ON);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const sending = useRef(false);
  const unsaved = useRef(false);
  const notice = useRef<HTMLParagraphElement>(null);
  const saveNotice = useRef<HTMLParagraphElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const prompt = useRef<HTMLTextAreaElement>(null);
  const focusPrompt = useRef(false);

  const discard = useCallback(
    (reason: "try_again" | "left") => {
      if (!unsaved.current) return;
      unsaved.current = false;
      void getOutbox(userId)?.recordEvent("generation_discarded", null, { reason });
    },
    [userId],
  );

  useEffect(() => {
    const left = () => discard("left");
    window.addEventListener("pagehide", left);
    return () => {
      window.removeEventListener("pagehide", left);
      left();
    };
  }, [discard]);

  useEffect(() => {
    if (draft) heading.current?.focus();
  }, [draft]);

  useEffect(() => {
    if (message && switchedOn) notice.current?.focus();
  }, [message, switchedOn]);

  useEffect(() => {
    if (saveFailed) saveNotice.current?.focus();
  }, [saveFailed]);

  useEffect(() => {
    if (!draft && focusPrompt.current) {
      focusPrompt.current = false;
      prompt.current?.focus();
    }
  }, [draft]);

  async function generate() {
    if (sending.current || off) return;
    sending.current = true;
    setBusy(true);
    setMessage(null);
    void getOutbox(userId)?.recordEvent("generation_requested", null, {});
    let status = 0;
    let json: unknown = null;
    try {
      const response = await fetch("/api/recipes/generate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(requestBody(values)),
      });
      status = response.status;
      json = await response.json();
    } catch {
      json = null;
    }
    sending.current = false;
    setBusy(false);
    if (status === 200 && json !== null) {
      unsaved.current = true;
      setSaveFailed(false);
      setDraft(json as Draft);
      return;
    }
    if (status === 503 && (json as { error?: unknown } | null)?.error === "not_configured") setOff(true);
    setMessage(generateErrorMessage(json));
  }

  async function save() {
    if (!draft || saving) return;
    setSaving(true);
    setSaveFailed(false);
    unsaved.current = false;
    try {
      const outbox = getOutbox(userId);
      if (!outbox) throw new Error("not connected");
      const id = crypto.randomUUID();
      await outbox.create(TABLE, id, SCHEMA_VERSION, bodyToSave(draft));
      void outbox.recordEvent("generation_saved", { table: TABLE, id }, {});
      router.push(`/recipes/${id}`);
    } catch {
      unsaved.current = true;
      setSaveFailed(true);
      setSaving(false);
    }
  }

  function tryAgain() {
    discard("try_again");
    focusPrompt.current = true;
    setSaveFailed(false);
    setDraft(null);
  }

  if (draft) {
    return (
      <div className={styles.preview}>
        <DraftPreview draft={draft} heading={heading} />
        <div className={styles.actions}>
          <button type="button" className={recipes.primary} aria-disabled={saving ? true : undefined} onClick={save}>
            {saving ? "Saving…" : "Save as recipe"}
          </button>
          <button type="button" className={recipes.signOut} onClick={tryAgain}>
            Try again
          </button>
        </div>
        {saveFailed && (
          <p ref={saveNotice} tabIndex={-1} role="alert" className={recipes.notice}>
            {SAVE_FAILED}
          </p>
        )}
      </div>
    );
  }

  return (
    <CreatorForm
      values={values}
      onChange={setValues}
      onGenerate={generate}
      busy={busy}
      off={off}
      message={message}
      notice={notice}
      promptRef={prompt}
    />
  );
}
