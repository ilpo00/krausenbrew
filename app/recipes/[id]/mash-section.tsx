import { MASH_STEPS_MAX, MASH_STEPS_MIN, withMashSteps, type MashStepLine, type RecipeBody } from "../../../lib/recipe/body";
import { LIMITS, parseLimited } from "../../../lib/recipe/fields";
import { addMashStep, moveMashStep, removeMashStep, updateMashStep } from "../../../lib/recipe/mash";
import { Field } from "./field";
import { LineActions } from "./line-disclosure";
import { TEXT, moveLabel, withUnit } from "./messages";
import type { EditMode } from "./recipe-view";
import styles from "./recipe-editor.module.css";

export type MashActions = {
  add: () => void;
  remove: (id: string) => void;
  move: (id: string, offset: -1 | 1, button: "up" | "down") => void;
};

type Edit = (update: (body: RecipeBody) => RecipeBody, mode: EditMode) => void;

export const mashAddId = "mash-add";
export const mashTemperatureId = (id: string) => `${id}-temperature`;

export function createMashActions(
  edit: (update: (body: RecipeBody) => RecipeBody, mode: EditMode) => boolean,
  focus: (id: string) => void,
  newId: () => string,
): MashActions {
  return {
    add: () => {
      const id = newId();
      if (edit((body) => addMashStep(body, id), "now")) focus(mashTemperatureId(id));
    },
    remove: (id) => {
      if (edit((body) => removeMashStep(body, id), "now")) focus(mashAddId);
    },
    move: (id, offset, button) => {
      if (edit((body) => moveMashStep(body, id, offset), "now")) focus(`${id}-${button}`);
    },
  };
}

export const stepName = (index: number) => `Step ${index + 1}`;

function summary(step: MashStepLine): string {
  const temperature = withUnit(step.temperatureC, LIMITS.mashTemperatureC.unit);
  return step.timeMin === null ? temperature : `${temperature} · ${withUnit(step.timeMin, LIMITS.mashTimeMin.unit)}`;
}

function StepItem({
  step,
  index,
  count,
  edit,
  actions,
  menu,
}: {
  step: MashStepLine;
  index: number;
  count: number;
  edit: Edit;
  actions: MashActions;
  menu: boolean;
}) {
  const name = stepName(index);
  const first = index === 0;
  const last = index === count - 1;
  const onlyStep = count <= MASH_STEPS_MIN;
  const patch = (value: Partial<Omit<MashStepLine, "id">>, mode: EditMode) =>
    edit((body) => updateMashStep(body, step.id, value), mode);

  return (
    <li className={styles.line} data-line-id={step.id}>
      <div className={styles.lineHead}>
        <strong id={`${step.id}-name`}>{name}</strong>
        <span className={styles.facts}>{summary(step)}</span>
      </div>
      <div className={styles.lineFields}>
        <Field
          id={mashTemperatureId(step.id)}
          label="Temperature"
          labelledBy={`${step.id}-name`}
          unit={LIMITS.mashTemperatureC.unit}
          initial={String(step.temperatureC)}
          parse={(text) => parseLimited(text, "mashTemperatureC")}
          onStage={(temperatureC) => patch({ temperatureC }, "stage")}
          onCommit={(temperatureC) => patch({ temperatureC }, "now")}
        />
        <Field<number | null>
          id={`${step.id}-time`}
          label="Time (optional)"
          labelledBy={`${step.id}-name`}
          unit={LIMITS.mashTimeMin.unit}
          initial={step.timeMin === null ? "" : String(step.timeMin)}
          parse={(text) => (text.trim() === "" ? { ok: true, value: null } : parseLimited(text, "mashTimeMin"))}
          onStage={(timeMin) => patch({ timeMin }, "stage")}
          onCommit={(timeMin) => patch({ timeMin }, "now")}
        />
      </div>
      <LineActions menu={menu ? { id: step.id, name: name } : undefined}>
        <button
          type="button"
          id={`${step.id}-up`}
          className={styles.secondary}
          aria-disabled={first ? true : undefined}
          aria-describedby={first ? `${step.id}-up-reason` : undefined}
          aria-label={moveLabel(name, "up")}
          onClick={() => !first && actions.move(step.id, -1, "up")}
        >
          Up
        </button>
        {first && (
          <span id={`${step.id}-up-reason`} className={styles.srOnly}>
            {TEXT.mashFirst}
          </span>
        )}
        <button
          type="button"
          id={`${step.id}-down`}
          className={styles.secondary}
          aria-disabled={last ? true : undefined}
          aria-describedby={last ? `${step.id}-down-reason` : undefined}
          aria-label={moveLabel(name, "down")}
          onClick={() => !last && actions.move(step.id, 1, "down")}
        >
          Down
        </button>
        {last && (
          <span id={`${step.id}-down-reason`} className={styles.srOnly}>
            {TEXT.mashFinal}
          </span>
        )}
        <button
          type="button"
          id={`${step.id}-remove`}
          className={styles.secondary}
          aria-disabled={onlyStep ? true : undefined}
          aria-describedby={onlyStep ? "mash-remove-reason" : undefined}
          aria-label={`Remove ${name}`}
          onClick={() => !onlyStep && actions.remove(step.id)}
        >
          Remove
        </button>
      </LineActions>
    </li>
  );
}

export function MashSection({ body, edit, actions, menu = false }: { body: RecipeBody; edit: Edit; actions: MashActions; menu?: boolean }) {
  const steps = withMashSteps(body).mashSteps;
  const full = steps.length >= MASH_STEPS_MAX;
  return (
    <section aria-labelledby="mash-title" className={styles.group}>
      <h2 id="mash-title" className={styles.subtitle}>
        {TEXT.mashTitle}
      </h2>
      <ul className={styles.lines}>
        {steps.map((step, index) => (
          <StepItem key={step.id} step={step} index={index} count={steps.length} edit={edit} actions={actions} menu={menu} />
        ))}
      </ul>
      <p className={styles.help}>{TEXT.mashTimeHint}</p>
      {steps.length <= MASH_STEPS_MIN && (
        <p id="mash-remove-reason" className={styles.help}>
          {TEXT.mashLast}
        </p>
      )}
      <div>
        <button
          type="button"
          id={mashAddId}
          className={styles.secondary}
          aria-disabled={full ? true : undefined}
          aria-describedby={full ? "mash-add-reason" : undefined}
          onClick={() => !full && actions.add()}
        >
          {TEXT.mashAdd}
        </button>
      </div>
      {full && (
        <p id="mash-add-reason" className={styles.help}>
          {TEXT.mashMax}
        </p>
      )}
    </section>
  );
}
