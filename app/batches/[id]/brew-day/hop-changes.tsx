"use client";

import { useState } from "react";
import { hops as catalogHops } from "@krausenbrew/catalog";
import type { BatchBody } from "../../../../lib/batch/body";
import { validBrewedHop } from "../../../../lib/batch/body";
import {
  bitterness,
  brewedHops,
  gramsToPlan,
  hopChanges,
  plannedHops,
  resetHop,
  setHop,
  suggestions,
  type Suggestion,
} from "../../../../lib/batch/changes";
import { hopAmount } from "../../../../lib/batch/format";
import { boilMinutesLeft } from "../../../../lib/batch/timers";
import { parseNumber } from "../../../../lib/library/body";
import type { HopLine } from "../../../../lib/recipe/body";
import { format } from "../../../../lib/recipe/style-fit";
import { TEXT } from "./messages";
import { useNow } from "./timers";
import styles from "./hop-changes.module.css";

export type ChangeBody = (change: (body: BatchBody) => BatchBody) => void;

const NEW_HOP_TIME_MIN = 15;

type Choice = Pick<HopLine, "name" | "alphaAcidPercent" | "form" | "ref" | "verified">;

function choices(body: BatchBody): Choice[] {
  const found = new Map<string, Choice>();
  for (const { name, alphaAcidPercent, form, ref, verified } of [...plannedHops(body), ...brewedHops(body)]) {
    if (!found.has(name)) found.set(name, { name, alphaAcidPercent, form, ref, verified });
  }
  for (const hop of catalogHops) {
    if (!found.has(hop.name)) {
      found.set(hop.name, { name: hop.name, alphaAcidPercent: hop.alphaAcidPercent, form: "pellet", ref: { kind: "catalog", id: hop.id }, verified: hop.verified });
    }
  }
  return [...found.values()];
}

const timed = (line: HopLine) => line.use === "boil" || line.use === "hopStand";

type EditorProps = { body: BatchBody; line: HopLine; isNew?: boolean; onChange: ChangeBody; onSaved?: () => void };

function HopFields({ body, line, isNew, onChange, onSaved }: EditorProps) {
  const options = choices(body);
  const [name, setName] = useState(line.name);
  const [mass, setMass] = useState(isNew ? "" : String(line.massG));
  const [alpha, setAlpha] = useState(String(line.alphaAcidPercent));
  const [time, setTime] = useState(String(line.timeMin));
  const [message, setMessage] = useState<string | null>(null);

  const draft = (massText: string): HopLine => {
    const choice = options.find((option) => option.name === name);
    return {
      ...line,
      ...(choice && name !== line.name ? choice : {}),
      name,
      massG: parseNumber(massText) ?? Number.NaN,
      alphaAcidPercent: parseNumber(alpha) ?? Number.NaN,
      timeMin: parseNumber(time) ?? Number.NaN,
    };
  };

  const save = () => {
    const next = draft(mass);
    if (!validBrewedHop(next) || (isNew && !(next.massG > 0))) return setMessage(TEXT.hopInvalid);
    setMessage(null);
    onChange((current) => setHop(current, next));
    onSaved?.();
  };

  const workOut = () => {
    const next = draft("0");
    const massG = validBrewedHop(next) ? gramsToPlan(body, next) : null;
    if (massG === null) return setMessage(TEXT.hopNoGrams);
    setMessage(null);
    setMass(String(massG));
  };

  return (
    <div className={styles.fields}>
      <label>
        {TEXT.hopName}
        <select
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            const choice = options.find((option) => option.name === event.target.value);
            if (choice) setAlpha(String(choice.alphaAcidPercent));
          }}
        >
          {options.map((option) => (
            <option key={option.name}>{option.name}</option>
          ))}
        </select>
      </label>
      <label>
        {TEXT.hopGrams}
        <input type="text" inputMode="decimal" value={mass} onChange={(event) => setMass(event.target.value)} />
      </label>
      <label>
        {TEXT.hopAlpha}
        <input type="text" inputMode="decimal" value={alpha} onChange={(event) => setAlpha(event.target.value)} />
      </label>
      {timed(line) && (
        <label>
          {TEXT.hopMinutes}
          <input type="text" inputMode="numeric" value={time} onChange={(event) => setTime(event.target.value)} />
        </label>
      )}
      {message && <p role="alert">{message}</p>}
      <div className={styles.buttons}>
        <button type="button" onClick={save}>
          {isNew ? TEXT.hopAddSave : TEXT.hopSave}
        </button>
        {line.use !== "dryHop" && (
          <button type="button" onClick={workOut}>
            {TEXT.hopWorkOut}
          </button>
        )}
        {!isNew && hopChanges(body).some((change) => change.id === line.id) && (
          <button type="button" onClick={() => onChange((current) => resetHop(current, line.id))}>
            {TEXT.hopReset}
          </button>
        )}
      </div>
    </div>
  );
}

export function ChangeHop({ body, stepId, onChange }: { body: BatchBody; stepId: string; onChange: ChangeBody }) {
  const line = brewedHops(body).find((hop) => `hop-${hop.id}` === stepId);
  if (!line) return null;
  return (
    <details className={styles.panel}>
      <summary>{TEXT.hopChange}</summary>
      <HopFields key={JSON.stringify(line)} body={body} line={line} onChange={onChange} />
    </details>
  );
}

export function AddHop({ body, onChange }: { body: BatchBody; onChange: ChangeBody }) {
  const [added, setAdded] = useState(0);
  const first = choices(body)[0];
  if (!first) return null;
  const boilTimeMin = body.recipe_snapshot.recipe.boilTimeMin;
  const line: HopLine = {
    ...first,
    id: `added-${brewedHops(body).length}-${added}`,
    massG: 0,
    use: "boil",
    timeMin: Math.min(NEW_HOP_TIME_MIN, boilTimeMin),
    temperatureC: null,
  };
  return (
    <details className={styles.panel}>
      <summary>{TEXT.hopAdd}</summary>
      <HopFields key={line.id} body={body} line={line} isNew onChange={onChange} onSaved={() => setAdded((count) => count + 1)} />
    </details>
  );
}

function suggestionText({ kind, line, from, to }: Suggestion) {
  return kind === "mass" ? TEXT.suggestGrams(line.name, line.timeMin, hopAmount(from), hopAmount(to)) : TEXT.suggestMinutes(line.name, from, to);
}

export function BitternessCheck({ body, onChange }: { body: BatchBody; onChange: ChangeBody }) {
  const boilTimeMin = body.recipe_snapshot.recipe.boilTimeMin;
  const [typed, setTyped] = useState<string | null>(null);
  const now = useNow(body.timers?.boil !== undefined);
  const timed = boilMinutesLeft(body, now);
  const left = typed ?? String(timed ?? boilTimeMin);
  const numbers = bitterness(body);
  if (!numbers || hopChanges(body).length === 0) return null;
  const parsed = parseNumber(left);
  const found = suggestions(body, parsed === null ? boilTimeMin : parsed);
  return (
    <section className={styles.check} aria-label={TEXT.bitternessLabel}>
      <p role="status">{TEXT.bitterness(format("ibu", numbers.brewed), format("ibu", numbers.planned))}</p>
      {numbers.planned !== numbers.brewed && (
        <label>
          {TEXT.minutesLeft}
          <input type="text" inputMode="numeric" value={left} onChange={(event) => setTyped(event.target.value)} />
        </label>
      )}
      {found.length > 0 && (
        <ul>
          {found.map((suggestion) => (
            <li key={`${suggestion.kind}-${suggestion.line.id}`}>
              <span>{suggestionText(suggestion)}</span>
              <button type="button" onClick={() => onChange((current) => setHop(current, suggestion.line))}>
                {TEXT.useThis}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
