import Link from "next/link";
import { abv } from "@krausenbrew/brew-calc";
import { OPEN_STATUSES, STATUS_LABELS, type BatchBody, type OpenStatus } from "../../../lib/batch/body";
import { openPicker } from "../../../lib/batch/date-fields";
import { latestByRole, measuredGravities, type Reading, type ReadingRole } from "../../../lib/batch/reading";
import type { DocStatus } from "../../../lib/outbox/types";
import { format } from "../../../lib/recipe/style-fit";
import { NBSP } from "../../../lib/recipe/fields";
import type { TapSlot } from "../../../lib/tap/repository";
import { BatchChanges } from "./batch-changes";
import { ReadingCharts } from "./reading-chart";
import { ReadingForm, type AddReading } from "./reading-form";
import { TEXT, rowNote } from "./messages";
import type { StatusActions } from "./status-actions";
import { TapSection, type TapActions } from "./tap-section";
import { CLONE_WARNING } from "../../recipes/create/messages";
import styles from "./batch.module.css";

export type ReadingEntry = { reading: Reading; status: DocStatus };

export type Actions = StatusActions & {
  setBrewDate: (value: string | null) => void;
  stageNotes: (text: string) => void;
  flushNotes: () => void;
  addReading: AddReading;
  dismiss: (id: string) => void;
  tap: TapActions;
};

export type BatchViewProps = {
  body: BatchBody;
  batchId: string;
  recipeId: string | null;
  tapSlot: TapSlot | null;
  readings: ReadingEntry[];
  actions: Actions;
};

export const KIND_LABEL: Record<ReadingRole, string> = { og: "OG", fg: "FG" };

const formatWhen = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" });

export const sg = (value: number) => `${value.toFixed(3)}${NBSP}SG`;

export const acceptedReadings = (entries: ReadingEntry[]) =>
  entries.filter((entry) => entry.status.status !== "rejected").map((entry) => entry.reading);

export function measuredFigures(readings: Reading[]) {
  const latest = latestByRole(readings);
  const pair = measuredGravities(readings);
  const og = latest.og?.gravitySg ?? null;
  const fg = latest.fg?.gravitySg ?? null;
  return {
    og,
    fg,
    abv: pair ? `${format("abv", abv(pair.og, pair.fg))}${NBSP}%` : null,
    fgAboveOg: og !== null && fg !== null && fg > og,
  };
}

export function StatusSection({ body, actions, inRow }: { body: BatchBody; actions: StatusActions; inRow?: boolean }) {
  const finished = body.status === "done";
  const archived = body.archived === true;
  return (
    <section aria-labelledby="status-title" className={styles.group}>
      {!inRow && (
        <>
          <h2 id="status-title" className={styles.subtitle}>
            {TEXT.statusTitle}
          </h2>
          <p className={styles.statusLabel} id="batch-status-label">
            {STATUS_LABELS[body.status]}
          </p>
        </>
      )}
      {!finished && (
        <div className={styles.field}>
          <label htmlFor="batch-status" className={styles.label}>
            {TEXT.statusLabel}
          </label>
          <select
            id="batch-status"
            className={styles.select}
            value={body.status}
            onChange={(event) => actions.setStatus(event.target.value as OpenStatus)}
          >
            {OPEN_STATUSES.map((status) => (
              <option key={status} value={status}>
                {STATUS_LABELS[status]}
              </option>
            ))}
          </select>
        </div>
      )}
      {!inRow && archived && <p className={styles.help}>{TEXT.archivedNote}</p>}
      <div className={styles.buttons}>
        {finished ? (
          <button type="button" className={`${styles.button} ${styles.quiet}`} onClick={actions.reopen}>
            {TEXT.reopen}
          </button>
        ) : (
          !inRow && (
            <button type="button" className={styles.button} onClick={actions.finish}>
              {TEXT.finish}
            </button>
          )
        )}
        {archived ? (
          <button type="button" className={`${styles.button} ${styles.quiet}`} onClick={actions.restore}>
            {TEXT.restore}
          </button>
        ) : (
          <button type="button" className={`${styles.button} ${styles.quiet}`} onClick={actions.archive}>
            {TEXT.archive}
          </button>
        )}
      </div>
    </section>
  );
}

function Missing() {
  return (
    <>
      <span aria-hidden="true">—</span>
      <span className={styles.srOnly}>{TEXT.notMeasuredHere}</span>
    </>
  );
}

export function NumbersTable({ body, readings, inRow }: { body: BatchBody; readings: Reading[]; inRow?: boolean }) {
  const { numbers } = body.calc_snapshot;
  const figures = measuredFigures(readings);
  const measured = (role: ReadingRole) => (figures[role] !== null ? sg(figures[role]) : TEXT.notMeasured);
  return (
    <section aria-labelledby="numbers-title" className={styles.group}>
      {!inRow && (
        <h2 id="numbers-title" className={styles.subtitle}>
          {TEXT.numbersTitle}
        </h2>
      )}
      <p className={styles.help}>{TEXT.numbersNote}</p>
      <p className={styles.help}>{TEXT.fgNote}</p>
      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">Measure</th>
              <th scope="col">Calculated</th>
              <th scope="col">Measured</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">Original gravity</th>
              <td>{sg(numbers.og)}</td>
              <td>{measured("og")}</td>
            </tr>
            <tr>
              <th scope="row">{TEXT.fgLabel}</th>
              <td>{sg(numbers.fg)}</td>
              <td>{measured("fg")}</td>
            </tr>
            <tr>
              <th scope="row">Alcohol by volume</th>
              <td>{`${format("abv", numbers.abv)}${NBSP}%`}</td>
              <td>{figures.abv ?? <Missing />}</td>
            </tr>
            <tr>
              <th scope="row">Bitterness</th>
              <td>{`${format("ibu", numbers.ibu)}${NBSP}IBU`}</td>
              <td><Missing /></td>
            </tr>
            <tr>
              <th scope="row">Colour</th>
              <td>{`${format("ebc", numbers.ebc)}${NBSP}EBC`}</td>
              <td><Missing /></td>
            </tr>
          </tbody>
        </table>
      </div>
      {!inRow && figures.fgAboveOg && (
        <p role="alert" className={styles.alert}>
          {TEXT.fgAboveOg}
        </p>
      )}
    </section>
  );
}

export function FermentationList({ body, inRow }: { body: BatchBody; inRow?: boolean }) {
  const steps = body.recipe_snapshot.recipe.fermentationSteps ?? [];
  return (
    <section aria-labelledby="fermentation-title" className={styles.group}>
      {!inRow && (
        <h2 id="fermentation-title" className={styles.subtitle}>
          {TEXT.fermentationTitle}
        </h2>
      )}
      <p className={styles.help}>{TEXT.fermentationNote}</p>
      {steps.length === 0 ? (
        <p className={styles.help}>{TEXT.noFermentation}</p>
      ) : (
        <ol className={styles.readings}>
          {steps.map((step) => (
            <li key={step.id} className={styles.reading}>
              <span className={styles.kind}>{step.name}</span>
              <span className={styles.value}>{`${step.temperatureC}${NBSP}°C`}</span>
              <span className={styles.value}>{`${step.days}${NBSP}${step.days === 1 ? "day" : "days"}`}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

const AUTOMATIC_SHOWN = 5;

function ReadingItem({ entry, dismiss }: { entry: ReadingEntry; dismiss: (id: string) => void }) {
  const { reading, status } = entry;
  const note = rowNote(status);
  return (
    <li id={`reading-${reading.id}`} tabIndex={-1} className={styles.reading}>
      <span className={styles.kind}>{reading.role ? KIND_LABEL[reading.role] : "Reading"}</span>
      {reading.gravitySg !== null && <span className={styles.value}>{sg(reading.gravitySg)}</span>}
      {typeof reading.temperatureC === "number" && <span className={styles.value}>{`${reading.temperatureC}${NBSP}°C`}</span>}
      <time dateTime={reading.measuredAt} className={styles.when}>
        {formatWhen.format(new Date(reading.measuredAt))}
      </time>
      {note && <span className={styles.rowNote}>{note}</span>}
      {status.status === "rejected" && (
        <button
          type="button"
          className={`${styles.button} ${styles.quiet}`}
          aria-label={`${TEXT.dismiss} rejected ${reading.role ? KIND_LABEL[reading.role] : ""} reading${reading.gravitySg !== null ? ` ${sg(reading.gravitySg)}` : ""}`}
          onClick={() => dismiss(reading.id)}
        >
          {TEXT.dismiss}
        </button>
      )}
    </li>
  );
}

export function ReadingsSection({ entries, actions, inRow }: { entries: ReadingEntry[]; actions: Actions; inRow?: boolean }) {
  const sorted = [...entries].sort((a, b) => Date.parse(b.reading.measuredAt) - Date.parse(a.reading.measuredAt));
  const older = new Set(sorted.filter((entry) => !entry.reading.role).slice(AUTOMATIC_SHOWN));
  const item = (entry: ReadingEntry) => <ReadingItem key={entry.reading.id} entry={entry} dismiss={actions.dismiss} />;
  return (
    <section aria-labelledby="readings-title" className={styles.group}>
      {!inRow && (
        <h2 id="readings-title" tabIndex={-1} className={styles.subtitle}>
          {TEXT.readingsTitle}
        </h2>
      )}
      <p className={styles.help}>{TEXT.latestNote}</p>
      <ReadingCharts readings={acceptedReadings(entries)} />
      {sorted.length === 0 ? (
        <p className={styles.help}>{TEXT.noReadings}</p>
      ) : (
        <>
          <ul className={styles.readings}>
            {sorted.filter((entry) => !older.has(entry)).map(item)}
          </ul>
          {older.size > 0 && (
            <details>
              <summary className={styles.older}>{`${older.size} older automatic readings`}</summary>
              <ul className={styles.readings}>{sorted.filter((entry) => older.has(entry)).map(item)}</ul>
            </details>
          )}
        </>
      )}
      <ReadingForm add={actions.addReading} />
    </section>
  );
}

export function batchLinks(batchId: string, recipeId: string | null) {
  return (
    <p className={styles.meta}>
      {recipeId ? <Link href={`/recipes/${recipeId}`}>{TEXT.recipeLink}</Link> : <span>{TEXT.recipeDeleted}</span>}
      <Link href={`/batches/${batchId}/brew-day`}>{TEXT.brewDayLink}</Link>
      <Link href={`/batches/${batchId}/shopping-list`}>{TEXT.shoppingListLink}</Link>
    </p>
  );
}

export function cloneNote({ recipe }: BatchBody["recipe_snapshot"]) {
  return (
    recipe.clone === true && (
      <div className={styles.clone}>
        <p>{CLONE_WARNING}</p>
        {recipe.cloneOf && <p>{`Clone of ${recipe.cloneOf}`}</p>}
      </div>
    )
  );
}

export function brewDateField(body: BatchBody, actions: Actions) {
  return (
    <div className={styles.field}>
      <label htmlFor="brew-date" className={styles.label}>
        {TEXT.brewDate}
      </label>
      <input
        id="brew-date"
        type="date"
        className={styles.input}
        value={body.brewDate ?? ""}
        onClick={openPicker}
        onChange={(event) => actions.setBrewDate(event.target.value === "" ? null : event.target.value)}
      />
    </div>
  );
}

export function notesField(body: BatchBody, actions: Actions, labelClass = styles.label) {
  return (
    <div className={styles.field}>
      <label htmlFor="batch-notes" className={labelClass}>
        {TEXT.notes}
      </label>
      <textarea
        id="batch-notes"
        className={styles.textarea}
        defaultValue={body.notes}
        maxLength={10000}
        onChange={(event) => actions.stageNotes(event.target.value)}
        onBlur={actions.flushNotes}
      />
    </div>
  );
}

export function BatchView({ body, batchId, recipeId, tapSlot, readings, actions }: BatchViewProps) {
  return (
    <>
      {batchLinks(batchId, recipeId)}
      {cloneNote(body.recipe_snapshot)}
      <StatusSection body={body} actions={actions} />
      {body.status === "done" && <TapSection initialSlot={tapSlot} actions={actions.tap} />}
      <section aria-labelledby="details-title" className={styles.group}>
        <h2 id="details-title" className={styles.subtitle}>
          Details
        </h2>
        {brewDateField(body, actions)}
        {notesField(body, actions)}
      </section>
      <BatchChanges body={body} />
      <NumbersTable body={body} readings={acceptedReadings(readings)} />
      <FermentationList body={body} />
      <ReadingsSection entries={readings} actions={actions} />
    </>
  );
}
