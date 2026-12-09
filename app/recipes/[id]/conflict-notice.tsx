import { SECTIONS, compareBodies, hasDifferences, normalise, type Comparison, type Names } from "../../../lib/recipe/compare";
import type { RecipeBody } from "../../../lib/recipe/body";
import { TEXT } from "./messages";
import type { EditMode } from "./recipe-view";
import styles from "./recipe-editor.module.css";

export const CONFLICT_COMPARE_ID = "conflict-compare";
export const CONFLICT_REGION_ID = "conflict-comparison";
export const CONFLICT_TITLE_ID = `${CONFLICT_REGION_ID}-title`;
export const CONFLICT_ERROR_ID = "conflict-error";

export type RestoreState = "idle" | "busy" | "failed";

type Edit = (update: (body: RecipeBody) => RecipeBody, mode: EditMode) => boolean;

export type ConflictActions = {
  toggle: () => void;
  close: () => void;
  keyDown: (key: string) => boolean;
  restore: () => Promise<void>;
  dismiss: () => void;
};

export type ConflictDeps = {
  edit: Edit;
  other: RecipeBody | null;
  open: boolean;
  restoreState: RestoreState;
  setRestoreState: (state: RestoreState) => void;
  keep: () => Promise<boolean>;
  setOpen: (open: boolean) => void;
  focus: (id: string) => void;
  settle: () => void;
};

export function createConflictActions({ edit, other, open, restoreState, setRestoreState, keep, setOpen, focus, settle }: ConflictDeps): ConflictActions {
  const close = () => {
    setOpen(false);
    focus(CONFLICT_COMPARE_ID);
  };
  return {
    toggle: () => {
      if (open) return close();
      setOpen(true);
      focus(CONFLICT_TITLE_ID);
    },
    close,
    keyDown: (key) => {
      if (key !== "Escape" || !open) return false;
      close();
      return true;
    },
    restore: async () => {
      if (!other || restoreState === "busy") return;
      setRestoreState("busy");
      let restored = false;
      try {
        restored = (await keep()) && edit(() => normalise(other), "now");
      } catch {
        restored = false;
      }
      if (restored) {
        setRestoreState("idle");
        settle();
        return;
      }
      setRestoreState("failed");
      focus(CONFLICT_ERROR_ID);
    },
    dismiss: settle,
  };
}

type Row = { key: string; item: string; yours: string; other: string; marker: string };

function rowsOf(comparison: Comparison): Row[] {
  const rows: Row[] = comparison.settings.map((setting) => ({
    key: `setting-${setting.field}`,
    item: setting.field,
    yours: setting.yours,
    other: setting.other,
    marker: TEXT.conflictChanged,
  }));
  for (const change of comparison.water) {
    rows.push({
      key: `water-${change.field}`,
      item: `Water: ${change.field}`,
      yours: change.yours,
      other: change.other,
      marker: TEXT.conflictChanged,
    });
  }
  for (const { kind, label } of SECTIONS) {
    for (const line of comparison.lines[kind]) {
      const item = `${label}: ${line.label}`;
      if (line.kind === "only-yours") {
        rows.push({ key: `${kind}-${line.id}`, item, yours: line.label, other: TEXT.conflictAbsent, marker: TEXT.conflictOnlyYours });
      } else if (line.kind === "only-other") {
        rows.push({ key: `${kind}-${line.id}`, item, yours: TEXT.conflictAbsent, other: line.label, marker: TEXT.conflictOnlyOther });
      } else {
        for (const change of line.changes) {
          rows.push({
            key: `${kind}-${line.id}-${change.field}`,
            item: `${item}, ${change.field}`,
            yours: change.yours,
            other: change.other,
            marker: TEXT.conflictChanged,
          });
        }
      }
    }
  }
  return rows;
}

type Props = { yours: RecipeBody; other: RecipeBody; names: Names; deps: ConflictDeps };

export function ConflictNotice({ yours, other, names, deps }: Props) {
  const { open } = deps;
  const actions = () => createConflictActions(deps);
  const comparison = open ? compareBodies(yours, other, names) : null;
  const rows = comparison ? rowsOf(comparison) : [];
  return (
    <div
      className={styles.conflictGroup}
      onKeyDown={(event) => {
        if (actions().keyDown(event.key)) event.preventDefault();
      }}
    >
      <div role="status" className={`${styles.notice} ${styles.conflictNotice}`}>
        <p className={styles.lockText}>{TEXT.conflictNotice}</p>
        <div className={styles.lineActions}>
          <button
            type="button"
            id={CONFLICT_COMPARE_ID}
            className={styles.secondary}
            aria-expanded={open}
            aria-controls={open ? CONFLICT_REGION_ID : undefined}
            onClick={() => actions().toggle()}
          >
            {TEXT.conflictCompare}
          </button>
          <button
            type="button"
            className={styles.secondary}
            aria-disabled={deps.restoreState === "busy" ? true : undefined}
            onClick={() => void actions().restore()}
          >
            {TEXT.conflictRestore}
          </button>
          <button type="button" className={styles.secondary} onClick={() => actions().dismiss()}>
            {TEXT.conflictDismiss}
          </button>
        </div>
        {deps.restoreState === "busy" && <p className={styles.lockText}>{TEXT.conflictRestoring}</p>}
        {deps.restoreState === "failed" && (
          <p id={CONFLICT_ERROR_ID} role="alert" tabIndex={-1} className={styles.fieldError}>
            {TEXT.conflictKeepFailed}
          </p>
        )}
      </div>
      {comparison && (
        <section id={CONFLICT_REGION_ID} aria-labelledby={CONFLICT_TITLE_ID} className={styles.panel}>
          <h3 id={CONFLICT_TITLE_ID} tabIndex={-1} className={styles.previewTitle}>
            {TEXT.conflictTitle}
          </h3>
          {hasDifferences(comparison) ? (
            <div className={styles.tableWrap}>
              <table className={`${styles.table} ${styles.previewTable}`}>
                <thead>
                  <tr>
                    <th scope="col">
                      <span className={styles.srOnly}>Item</span>
                    </th>
                    <th scope="col">{TEXT.conflictYours}</th>
                    <th scope="col">{TEXT.conflictOther}</th>
                    <th scope="col">Difference</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.key}>
                      <th scope="row">{row.item}</th>
                      <td data-label={TEXT.conflictYours}>{row.yours}</td>
                      <td data-label={TEXT.conflictOther}>{row.other}</td>
                      <td data-label="Difference">{row.marker}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className={styles.help}>{TEXT.conflictNone}</p>
          )}
          <p className={styles.help}>{TEXT.conflictNotCompared}</p>
          <button type="button" className={styles.secondary} onClick={() => actions().close()}>
            {TEXT.conflictClose}
          </button>
        </section>
      )}
    </div>
  );
}

export function RestoredNotice({ onPutBack, onDismiss }: { onPutBack: () => void; onDismiss: () => void }) {
  return (
    <div role="status" className={`${styles.notice} ${styles.conflictNotice}`}>
      <p className={styles.lockText}>{TEXT.conflictRestored}</p>
      <div className={styles.lineActions}>
        <button type="button" className={styles.secondary} onClick={onPutBack}>
          {TEXT.conflictPutBack}
        </button>
        <button type="button" className={styles.secondary} onClick={onDismiss}>
          {TEXT.conflictDismiss}
        </button>
      </div>
    </div>
  );
}
