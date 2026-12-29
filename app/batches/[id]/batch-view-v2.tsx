import Link from "next/link";
import type { ReactNode } from "react";
import { STATUS_LABELS } from "../../../lib/batch/body";
import {
  FermentationList,
  KIND_LABEL,
  NumbersTable,
  ReadingsSection,
  StatusSection,
  acceptedReadings,
  brewDateField,
  cloneNote,
  measuredFigures,
  notesField,
  sg,
  type BatchViewProps,
} from "./batch-view";
import { BatchChanges } from "./batch-changes";
import { TEXT } from "./messages";
import { TAP_TITLE_ID, TapSection } from "./tap-section";
import shared from "./batch.module.css";
import styles from "./batch-v2.module.css";

function Row({ title, titleId, open, children }: { title: string; titleId?: string; open?: boolean; children: ReactNode }) {
  return (
    <details className={styles.row} open={open || undefined}>
      <summary id={titleId}>
        {title}
        <svg className={styles.chevron} viewBox="0 0 14 14" aria-hidden="true">
          <path d="M2 5l5 5 5-5" />
        </svg>
      </summary>
      <div className={styles.opened}>{children}</div>
    </details>
  );
}

export function BatchViewV2({ body, batchId, recipeId, tapSlot, readings, actions }: BatchViewProps) {
  const accepted = acceptedReadings(readings);
  const figures = measuredFigures(accepted);
  const measured = [
    { label: KIND_LABEL.og, value: figures.og === null ? null : sg(figures.og) },
    { label: KIND_LABEL.fg, value: figures.fg === null ? null : sg(figures.fg) },
    { label: "ABV", value: figures.abv },
  ];
  const brewDayNext = body.status === "planned" || body.status === "brewing";
  const brewDayHref = `/batches/${batchId}/brew-day`;
  return (
    <>
      <p className={styles.status} id="batch-status-label">
        {STATUS_LABELS[body.status]}
      </p>
      {body.archived === true && <p className={shared.help}>{TEXT.archivedNote}</p>}
      <dl className={styles.figures}>
        {measured.map(({ label, value }) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd className={value === null ? styles.missing : undefined}>{value ?? TEXT.notMeasuredHere}</dd>
          </div>
        ))}
      </dl>
      {figures.fgAboveOg && (
        <p role="alert" className={shared.alert}>
          {TEXT.fgAboveOg}
        </p>
      )}
      {brewDateField(body, actions)}
      {brewDayNext && (
        <Link href={brewDayHref} className={styles.primary}>
          {TEXT.brewDayLink}
        </Link>
      )}
      <Link href={`/batches/${batchId}/shopping-list`} className={styles.listLink}>
        {TEXT.shoppingListLink}
      </Link>
      {body.status !== "done" && (
        <button type="button" className={styles.secondary} onClick={actions.finish}>
          {TEXT.finish}
        </button>
      )}
      {cloneNote(body.recipe_snapshot)}
      <BatchChanges body={body} />
      <div>
        <Row title={TEXT.linksTitle}>
          <p className={shared.meta}>
            {recipeId ? <Link href={`/recipes/${recipeId}`}>{TEXT.recipeLink}</Link> : <span>{TEXT.recipeDeleted}</span>}
            {!brewDayNext && <Link href={brewDayHref}>{TEXT.brewDayLink}</Link>}
          </p>
        </Row>
        <Row title={TEXT.statusTitle} titleId="status-title">
          <StatusSection body={body} actions={actions} inRow />
        </Row>
        {body.status === "done" && (
          <Row title={TEXT.tapTitle} titleId={TAP_TITLE_ID}>
            <TapSection initialSlot={tapSlot} actions={actions.tap} inRow />
          </Row>
        )}
        <Row title={TEXT.numbersRow} titleId="numbers-title">
          <NumbersTable body={body} readings={accepted} inRow />
        </Row>
        <Row title={TEXT.fermentationTitle} titleId="fermentation-title">
          <FermentationList body={body} inRow />
        </Row>
        <Row title={TEXT.readingsTitle} titleId="readings-title" open={accepted.length < readings.length}>
          <ReadingsSection entries={readings} actions={actions} inRow />
        </Row>
        <Row title={TEXT.notes}>{notesField(body, actions, shared.srOnly)}</Row>
      </div>
    </>
  );
}
