import Link from "next/link";
import type { BatchBody } from "../../../../lib/batch/body";
import { generateSteps } from "../../../../lib/batch/brew-day";
import { brewedRecipe } from "../../../../lib/batch/changes";
import { AddHop, BitternessCheck, ChangeHop, type ChangeBody } from "./hop-changes";
import { RunningTimers, StepTimer } from "./timers";
import { GrainTemperature } from "./grain-temperature";
import { TEXT } from "./messages";
import styles from "./brew-day.module.css";

type Props = {
  body: BatchBody;
  batchId: string;
  onToggle: (stepId: string, checked: boolean) => void;
  onGrainTemperature: (value: number) => void;
  onChangeBody: ChangeBody;
};

export function Checklist({ body, batchId, onToggle, onGrainTemperature, onChangeBody }: Props) {
  const steps = generateSteps(brewedRecipe(body), body.calc_snapshot, body.grainTemperatureC);
  const ticked = new Set(body.ticked ?? []);
  const done = steps.filter((step) => ticked.has(step.id)).length;
  return (
    <section aria-labelledby="steps-title" className={styles.group}>
      <h2 id="steps-title" className={styles.subtitle}>
        {TEXT.stepsLabel}
      </h2>
      <p className={styles.help}>{TEXT.frozenNote}</p>
      <p className={styles.help} role="status">
        {TEXT.progress(done, steps.length)}
      </p>
      <RunningTimers body={body} steps={steps} />
      <BitternessCheck body={body} onChange={onChangeBody} />
      <ol className={styles.steps}>
        {steps.map((step) => (
          <li key={step.id} className={styles.step}>
            <label className={styles.stepLabel}>
              <input
                type="checkbox"
                className={styles.checkbox}
                checked={ticked.has(step.id)}
                onChange={(event) => onToggle(step.id, event.target.checked)}
              />
              <span className={styles.stepText}>
                <span className={styles.stepTitle}>{step.title}</span>
                {step.details.map((detail, index) => (
                  <span key={index} className={styles.stepDetail}>
                    {detail}
                  </span>
                ))}
              </span>
            </label>
            {step.id === "mash-water" && step.temperature && (
              <GrainTemperature value={body.grainTemperatureC} className={styles.help} onChange={onGrainTemperature} />
            )}
            <StepTimer body={body} step={step} onChange={onChangeBody} />
            <ChangeHop body={body} stepId={step.id} onChange={onChangeBody} />
            {step.id === "boil" && <AddHop body={body} onChange={onChangeBody} />}
            {(step.id === "record-og" || step.id === "pre-boil") && (
              <Link className={styles.link} href={`/batches/${batchId}#readings-title`}>
                {TEXT.readings}
              </Link>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
