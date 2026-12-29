import Link from "next/link";
import type { CSSProperties, ReactNode, RefObject } from "react";
import { ebcToSrm } from "@krausenbrew/brew-calc";
import type { BatchBody } from "../../../../lib/batch/body";
import type { Step } from "../../../../lib/batch/brew-day";
import { brewedRecipe } from "../../../../lib/batch/changes";
import { stepCopy } from "../../../../lib/batch/brew-day-copy";
import { LOCK_TEXT, ReadOnlyFrame } from "../../../../lib/batch/lock-notice";
import { NBSP } from "../../../../lib/recipe/fields";
import { beerColour, beerTone } from "../../../../lib/recipe/workbench";
import { AddHop, BitternessCheck, ChangeHop, type ChangeBody } from "./hop-changes";
import { RunningTimers, StepTimer } from "./timers";
import { GrainTemperature } from "./grain-temperature";
import { TEXT, type StatusView } from "./messages";
import styles from "./step-view.module.css";

type Props = {
  body: BatchBody;
  batchId: string;
  steps: Step[];
  currentId: string | null;
  canUndo: boolean;
  listOpen: boolean;
  writable: boolean;
  view: StatusView;
  localStoreFailed: boolean;
  lockNotice: ReactNode;
  headingRef?: RefObject<HTMLHeadingElement | null>;
  onToggleList: () => void;
  onChoose: (stepId: string) => void;
  onDone: (stepId: string) => void;
  onNotDone: (stepId: string) => void;
  onUndo: () => void;
  onGrainTemperature: (value: number) => void;
  onChangeBody: ChangeBody;
};

const LIST_ID = "all-steps";

function Chevron() {
  return (
    <svg className={styles.chevron} viewBox="0 0 14 14" aria-hidden="true">
      <path d="M2 5l5 5 5-5" />
    </svg>
  );
}

function FoamEdge() {
  return (
    <svg className={styles.foam} viewBox="0 0 393 76" aria-hidden="true" data-testid="foam-edge">
      <path
        className={styles.foamBack}
        d="M-20 40q40.25 27.37 80.5 0q33.35 22.68 66.7 0q36.8 25.02 73.6 0q23 15.64 46 0q47.15 32.06 94.3 0q29.9 20.33 59.8 0q55.2 37.54 110.4 0V-1H-20Z"
      />
      <path d="M-20 24q26 17.68 52 0q48 32.64 96 0q22 14.96 44 0q35 23.8 70 0q29 19.72 58 0q32 21.76 64 0q20 13.6 40 0q41 27.88 82 0V-1H-20Z" />
      <g className={styles.foamBack}>
        <circle cx="58" cy="66" r="4" />
        <circle cx="74" cy="60" r="2.5" />
        <circle cx="236" cy="68" r="3" />
        <circle cx="318" cy="64" r="5" />
        <circle cx="334" cy="71" r="2.5" />
      </g>
    </svg>
  );
}

function BigFigure({ amount }: { amount: string }) {
  const [value, unit] = amount.split(NBSP);
  const lengths = { "--value-length": value.length, "--unit-length": unit.length } as CSSProperties;
  return (
    <p className={styles.figure} style={lengths} data-testid="step-amount">
      {value}
      <span className={styles.unit}>
        {NBSP}
        {unit}
      </span>
    </p>
  );
}

export function StepView(props: Props) {
  const { body, batchId, steps, currentId, canUndo, listOpen, writable, view, localStoreFailed, lockNotice, headingRef } = props;
  const { onToggleList, onChoose, onDone, onNotDone, onUndo, onGrainTemperature, onChangeBody } = props;
  const ticked = new Set(body.ticked ?? []);
  const index = steps.findIndex((step) => step.id === currentId);
  const step = index === -1 ? null : steps[index];
  const copy = step ? stepCopy(step.id, brewedRecipe(body)) : undefined;
  const title = step ? (copy?.title ?? step.title) : TEXT.allDone;
  const isTicked = step !== null && ticked.has(step.id);
  const srm = ebcToSrm(body.calc_snapshot.numbers.ebc);
  const level = steps.filter((item) => ticked.has(item.id)).length / steps.length;

  return (
    <div className={styles.screen}>
      <div className={styles.head}>
        <div className={styles.bar} data-v2-row="">
          <Link className={styles.barItem} href={`/batches/${batchId}`}>
            {TEXT.leave}
          </Link>
          <Link className={styles.barItem} href={`/batches/${batchId}/shopping-list`}>
            {TEXT.shoppingList}
          </Link>
          <button
            type="button"
            className={styles.barItem}
            aria-label={step ? TEXT.positionLabel(index + 1, steps.length) : undefined}
            aria-expanded={listOpen}
            aria-controls={listOpen ? LIST_ID : undefined}
            onClick={onToggleList}
          >
            {step ? TEXT.position(index + 1, steps.length) : TEXT.allSteps}
            <Chevron />
          </button>
        </div>
        {listOpen && (
          <ol id={LIST_ID} className={styles.list}>
            {steps.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className={styles.listItem}
                  aria-current={item.id === currentId ? "step" : undefined}
                  onClick={() => onChoose(item.id)}
                >
                  <span className={styles.listTitle}>{item.title}</span>{" "}
                  <span className={styles.listState}>
                    {[item.id === currentId && TEXT.stepCurrent, ticked.has(item.id) && TEXT.stepDone].filter(Boolean).join(", ")}
                  </span>
                </button>
              </li>
            ))}
          </ol>
        )}
        {lockNotice}
        {writable && localStoreFailed && (
          <p role="alert" className={styles.warning}>
            {TEXT.noLocalStore}
          </p>
        )}
        <RunningTimers body={body} steps={steps} />
        <div key={currentId}>
          <h1 ref={headingRef} tabIndex={-1} className={styles.title}>
            {title}
          </h1>
          {step?.amount && <BigFigure amount={step.amount} />}
          {step?.temperature && (
            <p className={styles.temperature} data-testid="step-temperature">
              {step.caption ?? step.temperature}
            </p>
          )}
          {step && !step.caption && step.title !== title && <p className={styles.line}>{step.title}</p>}
          {step?.id === "mash-water" && step.temperature && (
            <ReadOnlyFrame writable={writable}>
              <GrainTemperature value={body.grainTemperatureC} className={styles.line} onChange={onGrainTemperature} />
            </ReadOnlyFrame>
          )}
          {step?.minutes !== undefined && (
            <ReadOnlyFrame writable={writable}>
              <StepTimer body={body} step={step} onChange={onChangeBody} />
            </ReadOnlyFrame>
          )}
          {step && step.details.length > 0 && (
            <ul className={step.amount ? styles.details : styles.mainDetails}>
              {step.details.map((detail, position) => (
                <li key={position}>{detail}</li>
              ))}
            </ul>
          )}
          {copy && <p className={styles.help}>{copy.help}</p>}
          {step && (step.id === "boil" || step.id.startsWith("hop-")) && (
            <ReadOnlyFrame writable={writable}>
              <BitternessCheck body={body} onChange={onChangeBody} />
              <ChangeHop body={body} stepId={step.id} onChange={onChangeBody} />
              <AddHop body={body} onChange={onChangeBody} />
            </ReadOnlyFrame>
          )}
          {step && (step.id === "record-og" || step.id === "pre-boil") && (
            <Link className={styles.link} href={`/batches/${batchId}#readings-title`}>
              {TEXT.readings}
            </Link>
          )}
          {copy && (
            <details className={styles.how}>
              <summary>
                {TEXT.showHow}
                <Chevron />
              </summary>
              <ul>
                {copy.how.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </details>
          )}
        </div>
      </div>
      <div className={styles.beer} data-beer={beerTone(srm)} style={{ "--v2-beer": beerColour(srm), "--level": level } as CSSProperties}>
        <FoamEdge />
        <div className={styles.actions}>
          {!step && (
            <Link className={styles.button} href={`/batches/${batchId}`}>
              {TEXT.backToBatch}
            </Link>
          )}
          <ReadOnlyFrame writable={writable}>
            {step && (
              <button type="button" className={styles.button} onClick={() => (isTicked ? onNotDone(step.id) : onDone(step.id))}>
                {isTicked ? TEXT.notDone : TEXT.done}
              </button>
            )}
            <div className={styles.under}>
              {writable ? (
                <div role="status" data-testid="save-status">
                  {view.text}
                  {view.signIn && (
                    <>
                      {" "}
                      <Link href="/sign-in">{TEXT.signIn}</Link>
                    </>
                  )}
                </div>
              ) : (
                <p>{LOCK_TEXT.readOnlyCue}</p>
              )}
              {canUndo && (
                <button type="button" className={styles.undo} onClick={onUndo}>
                  {TEXT.undo}
                </button>
              )}
            </div>
          </ReadOnlyFrame>
        </div>
      </div>
    </div>
  );
}
