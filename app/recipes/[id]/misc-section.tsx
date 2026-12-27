import {
  MISC_MAX_LINES,
  MISC_NAME_MAX,
  MISC_NOTES_MAX,
  MISC_STAGES,
  MISC_UNITS,
  miscStageHasTime,
  withMisc,
  type MiscLine,
  type MiscStage,
  type MiscUnit,
  type RecipeBody,
} from "../../../lib/recipe/body";
import { miscAmount, miscNumber } from "../../../lib/batch/format";
import { LIMITS, parseLimited, parseWhole } from "../../../lib/recipe/fields";
import { addMiscLine, removeMiscLine, updateMiscLine } from "../../../lib/recipe/misc";
import { Field } from "./field";
import { LineActions, LineFields, LineToggle, type LineState } from "./line-disclosure";
import { TEXT, withUnit } from "./messages";
import type { EditMode } from "./recipe-view";
import { Select } from "./select";
import styles from "./recipe-editor.module.css";

export type MiscActions = {
  add: () => void;
  remove: (id: string) => void;
};

type Edit = (update: (body: RecipeBody) => RecipeBody, mode: EditMode) => void;

export const miscAddId = "misc-add";
export const miscNameId = (id: string) => `${id}-name`;

export const STAGE_LABEL: Record<MiscStage, string> = {
  mash: "Mash",
  boil: "Boil",
  whirlpool: "Whirlpool",
  fermentation: "Fermentation",
  packaging: "Packaging",
};

const UNIT_OPTIONS = MISC_UNITS.map((value) => ({ value, label: value }));
const STAGE_OPTIONS = MISC_STAGES.map((value) => ({ value, label: STAGE_LABEL[value] }));

export function createMiscActions(
  edit: (update: (body: RecipeBody) => RecipeBody, mode: EditMode) => boolean,
  focus: (id: string) => void,
  newId: () => string,
): MiscActions {
  return {
    add: () => {
      const id = newId();
      if (edit((body) => addMiscLine(body, id), "now")) focus(miscNameId(id));
    },
    remove: (id) => {
      if (edit((body) => removeMiscLine(body, id), "now")) focus(miscAddId);
    },
  };
}

function LineItem({ line, edit, actions, lines }: { line: MiscLine; edit: Edit; actions: MiscActions; lines?: LineState }) {
  const patch = (value: Partial<Omit<MiscLine, "id">>, mode: EditMode) =>
    edit((body) => updateMiscLine(body, line.id, value), mode);
  const labelledBy = `${line.id}-title`;
  const open = !lines || lines.openId === line.id;
  const text = [STAGE_LABEL[line.stage], line.timeMin === null ? "" : withUnit(line.timeMin, "min"), line.notes.trim()]
    .filter(Boolean)
    .join(" · ");

  return (
    <li className={styles.line} data-line-id={line.id}>
      <div className={styles.lineHead}>
        {lines ? (
          <>
            <LineToggle
              id={line.id}
              nameId={labelledBy}
              fieldId={`${line.id}-amount`}
              amount={miscAmount(line.amount, line.unit)}
              name={line.name}
              lines={lines}
            />
            <span className={styles.facts}>{text}</span>
          </>
        ) : (
          <strong id={labelledBy}>{line.name}</strong>
        )}
      </div>
      {open && (
        <>
          <LineFields id={line.id} lines={lines}>
            <Field
              id={miscNameId(line.id)}
              label="Name"
              labelledBy={labelledBy}
              text
              maxLength={MISC_NAME_MAX}
              initial={line.name}
              parse={(text) =>
                text.trim().length > 0 && text.trim().length <= MISC_NAME_MAX
                  ? { ok: true, value: text.trim() }
                  : { ok: false, error: TEXT.miscNameError }
              }
              onStage={(name) => patch({ name }, "stage")}
              onCommit={(name) => patch({ name }, "now")}
            />
            <Field
              id={`${line.id}-amount`}
              label="Amount"
              labelledBy={labelledBy}
              initial={miscNumber(line.amount)}
              parse={(text) => parseLimited(text, "miscAmount")}
              onStage={(amount) => patch({ amount }, "stage")}
              onCommit={(amount) => patch({ amount }, "now")}
            />
            <Select<MiscUnit>
              id={`${line.id}-unit`}
              label="Unit"
              labelledBy={labelledBy}
              value={line.unit}
              options={UNIT_OPTIONS}
              onChange={(unit) => patch({ unit }, "now")}
            />
            <Select<MiscStage>
              id={`${line.id}-stage`}
              label="Stage"
              labelledBy={labelledBy}
              value={line.stage}
              options={STAGE_OPTIONS}
              onChange={(stage) => patch({ stage }, "now")}
            />
            {miscStageHasTime(line.stage) && (
              <Field<number | null>
                id={`${line.id}-time`}
                label="Time (optional)"
                labelledBy={labelledBy}
                unit={LIMITS.miscTimeMin.unit}
                initial={line.timeMin === null ? "" : String(line.timeMin)}
                parse={(text) => (text.trim() === "" ? { ok: true, value: null } : parseWhole(text, "miscTimeMin"))}
                onStage={(timeMin) => patch({ timeMin }, "stage")}
                onCommit={(timeMin) => patch({ timeMin }, "now")}
              />
            )}
            <div className={styles.fullRow}>
              <Field
                id={`${line.id}-notes`}
                label="Notes"
                labelledBy={labelledBy}
                text
                maxLength={MISC_NOTES_MAX}
                initial={line.notes}
                parse={(text) => (text.length <= MISC_NOTES_MAX ? { ok: true, value: text } : { ok: false, error: TEXT.miscNotesError })}
                onStage={(notes) => patch({ notes }, "stage")}
                onCommit={(notes) => patch({ notes }, "now")}
              />
            </div>
          </LineFields>
          <LineActions menu={lines && { id: line.id, name: line.name }}>
            <button
              type="button"
              id={`${line.id}-remove`}
              className={styles.secondary}
              aria-label={`Remove ${line.name}`}
              onClick={() => actions.remove(line.id)}
            >
              Remove
            </button>
          </LineActions>
        </>
      )}
    </li>
  );
}

export function MiscSection({ body, edit, actions, lines }: { body: RecipeBody; edit: Edit; actions: MiscActions; lines?: LineState }) {
  const misc = withMisc(body).misc;
  const full = misc.length >= MISC_MAX_LINES;
  return (
    <section aria-labelledby="misc-title" className={styles.group}>
      <h2 id="misc-title" className={styles.subtitle}>
        {TEXT.miscTitle}
      </h2>
      {misc.length === 0 ? (
        <p className={styles.help}>{TEXT.miscEmpty}</p>
      ) : (
        <ul className={styles.lines}>
          {misc.map((line) => (
            <LineItem key={line.id} line={line} edit={edit} actions={actions} lines={lines} />
          ))}
        </ul>
      )}
      <p className={styles.help}>{TEXT.miscHint}</p>
      <div>
        <button
          type="button"
          id={miscAddId}
          className={styles.secondary}
          aria-disabled={full ? true : undefined}
          aria-describedby={full ? "misc-add-reason" : undefined}
          onClick={() => !full && actions.add()}
        >
          {TEXT.miscAdd}
        </button>
      </div>
      {full && (
        <p id="misc-add-reason" className={styles.help}>
          {TEXT.miscMax}
        </p>
      )}
    </section>
  );
}
