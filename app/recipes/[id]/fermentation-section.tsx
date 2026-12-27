import {
  FERMENTATION_NAME_MAX,
  FERMENTATION_STEPS_MAX,
  withFermentationSteps,
  type FermentationStep,
  type RecipeBody,
} from "../../../lib/recipe/body";
import {
  addFermentationStep,
  moveFermentationStep,
  removeFermentationStep,
  updateFermentationStep,
} from "../../../lib/recipe/fermentation";
import { LIMITS, parseLimited, parseWhole } from "../../../lib/recipe/fields";
import { Field } from "./field";
import { LineActions } from "./line-disclosure";
import { TEXT, moveLabel, withUnit } from "./messages";
import type { EditMode } from "./recipe-view";
import styles from "./recipe-editor.module.css";

export type FermentationActions = {
  add: () => void;
  remove: (id: string) => void;
  move: (id: string, offset: -1 | 1, button: "up" | "down") => void;
};

type Edit = (update: (body: RecipeBody) => RecipeBody, mode: EditMode) => void;

export const fermentationAddId = "fermentation-add";
export const fermentationNameId = (id: string) => `${id}-name`;

export function createFermentationActions(
  edit: (update: (body: RecipeBody) => RecipeBody, mode: EditMode) => boolean,
  focus: (id: string) => void,
  newId: () => string,
): FermentationActions {
  return {
    add: () => {
      const id = newId();
      if (edit((body) => addFermentationStep(body, id), "now")) focus(fermentationNameId(id));
    },
    remove: (id) => {
      if (edit((body) => removeFermentationStep(body, id), "now")) focus(fermentationAddId);
    },
    move: (id, offset, button) => {
      if (edit((body) => moveFermentationStep(body, id, offset), "now")) focus(`${id}-${button}`);
    },
  };
}

function StepItem({
  step,
  index,
  count,
  edit,
  actions,
  menu,
}: {
  step: FermentationStep;
  index: number;
  count: number;
  edit: Edit;
  actions: FermentationActions;
  menu: boolean;
}) {
  const first = index === 0;
  const last = index === count - 1;
  const labelledBy = `${step.id}-title`;
  const patch = (value: Partial<Omit<FermentationStep, "id">>, mode: EditMode) =>
    edit((body) => updateFermentationStep(body, step.id, value), mode);

  return (
    <li className={styles.line} data-line-id={step.id}>
      <div className={styles.lineHead}>
        <strong id={labelledBy}>{step.name}</strong>
        <span className={styles.facts}>
          {withUnit(step.temperatureC, LIMITS.fermentationTemperatureC.unit)} · {withUnit(step.days, step.days === 1 ? "day" : LIMITS.fermentationDays.unit)}
        </span>
      </div>
      <div className={styles.lineFields}>
        <Field
          id={fermentationNameId(step.id)}
          label="Name"
          labelledBy={labelledBy}
          text
          maxLength={FERMENTATION_NAME_MAX}
          initial={step.name}
          parse={(text) =>
            text.trim().length > 0 && text.trim().length <= FERMENTATION_NAME_MAX
              ? { ok: true, value: text.trim() }
              : { ok: false, error: TEXT.fermentationNameError }
          }
          onStage={(name) => patch({ name }, "stage")}
          onCommit={(name) => patch({ name }, "now")}
        />
        <Field
          id={`${step.id}-temperature`}
          label="Temperature"
          labelledBy={labelledBy}
          unit={LIMITS.fermentationTemperatureC.unit}
          initial={String(step.temperatureC)}
          parse={(text) => parseLimited(text, "fermentationTemperatureC")}
          onStage={(temperatureC) => patch({ temperatureC }, "stage")}
          onCommit={(temperatureC) => patch({ temperatureC }, "now")}
        />
        <Field
          id={`${step.id}-days`}
          label="Days"
          labelledBy={labelledBy}
          unit={LIMITS.fermentationDays.unit}
          inputMode="numeric"
          initial={String(step.days)}
          parse={(text) => parseWhole(text, "fermentationDays")}
          onStage={(days) => patch({ days }, "stage")}
          onCommit={(days) => patch({ days }, "now")}
        />
      </div>
      <LineActions menu={menu ? { id: step.id, name: step.name } : undefined}>
        <button
          type="button"
          id={`${step.id}-up`}
          className={styles.secondary}
          aria-disabled={first ? true : undefined}
          aria-describedby={first ? `${step.id}-up-reason` : undefined}
          aria-label={moveLabel(step.name, "up")}
          onClick={() => !first && actions.move(step.id, -1, "up")}
        >
          Up
        </button>
        {first && (
          <span id={`${step.id}-up-reason`} className={styles.srOnly}>
            {TEXT.fermentationFirst}
          </span>
        )}
        <button
          type="button"
          id={`${step.id}-down`}
          className={styles.secondary}
          aria-disabled={last ? true : undefined}
          aria-describedby={last ? `${step.id}-down-reason` : undefined}
          aria-label={moveLabel(step.name, "down")}
          onClick={() => !last && actions.move(step.id, 1, "down")}
        >
          Down
        </button>
        {last && (
          <span id={`${step.id}-down-reason`} className={styles.srOnly}>
            {TEXT.fermentationFinal}
          </span>
        )}
        <button
          type="button"
          id={`${step.id}-remove`}
          className={styles.secondary}
          aria-label={`Remove ${step.name}`}
          onClick={() => actions.remove(step.id)}
        >
          Remove
        </button>
      </LineActions>
    </li>
  );
}

export function FermentationSection({
  body,
  edit,
  actions,
  menu = false,
}: {
  body: RecipeBody;
  edit: Edit;
  actions: FermentationActions;
  menu?: boolean;
}) {
  const steps = withFermentationSteps(body).fermentationSteps;
  const full = steps.length >= FERMENTATION_STEPS_MAX;
  return (
    <section aria-labelledby="fermentation-title" className={styles.group}>
      <h2 id="fermentation-title" className={styles.subtitle}>
        {TEXT.fermentationTitle}
      </h2>
      {steps.length === 0 ? (
        <p className={styles.help}>{TEXT.fermentationEmpty}</p>
      ) : (
        <ul className={styles.lines}>
          {steps.map((step, index) => (
            <StepItem key={step.id} step={step} index={index} count={steps.length} edit={edit} actions={actions} menu={menu} />
          ))}
        </ul>
      )}
      <p className={styles.help}>{TEXT.fermentationHint}</p>
      <div>
        <button
          type="button"
          id={fermentationAddId}
          className={styles.secondary}
          aria-disabled={full ? true : undefined}
          aria-describedby={full ? "fermentation-add-reason" : undefined}
          onClick={() => !full && actions.add()}
        >
          {TEXT.fermentationAdd}
        </button>
      </div>
      {full && (
        <p id="fermentation-add-reason" className={styles.help}>
          {TEXT.fermentationMax}
        </p>
      )}
    </section>
  );
}
