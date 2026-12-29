"use client";

import { useEffect, useRef, useState } from "react";
import type { BatchBody } from "../../../../lib/batch/body";
import type { Step } from "../../../../lib/batch/brew-day";
import { BOIL_STEP_ID, clock, nextBoilAddition, remainingMs, startTimer, stopTimer } from "../../../../lib/batch/timers";
import type { ChangeBody } from "./hop-changes";
import { TEXT } from "./messages";
import styles from "./timers.module.css";

const TICK_MS = 500;
const BEEP_HZ = 880;

let audio: AudioContext | null = null;

function unlockSound() {
  if (typeof AudioContext === "undefined") return;
  audio ??= new AudioContext();
  void audio.resume();
}

function alarm() {
  navigator.vibrate?.([300, 150, 300, 150, 300]);
  if (!audio) return;
  for (let beep = 0; beep < 3; beep += 1) {
    const tone = audio.createOscillator();
    tone.frequency.value = BEEP_HZ;
    tone.connect(audio.destination);
    tone.start(audio.currentTime + beep * 0.45);
    tone.stop(audio.currentTime + beep * 0.45 + 0.3);
  }
}

export function useNow(running: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    const update = () => setNow(Date.now());
    update();
    const timer = window.setInterval(update, TICK_MS);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, [running]);
  return now;
}

function useAlarm(left: number | null) {
  const wasRunning = useRef(false);
  useEffect(() => {
    if (left === 0 && wasRunning.current) alarm();
    wasRunning.current = left !== null && left > 0;
  }, [left]);
}

function Countdown({ left }: { left: number }) {
  return (
    <span role="timer" className={styles.clock}>
      {left === 0 ? TEXT.timerUp : clock(left)}
    </span>
  );
}

function NextAddition({ body, steps, now }: { body: BatchBody; steps: Step[]; now: number }) {
  const next = nextBoilAddition(body, now);
  const title = next && steps.find((step) => step.id === next.stepId)?.title;
  if (!next || !title) return null;
  return <p className={styles.next}>{next.inMs === 0 ? TEXT.dueAddition(title) : TEXT.nextAddition(title, clock(next.inMs))}</p>;
}

export function StepTimer({ body, step, onChange }: { body: BatchBody; step: Step; onChange: ChangeBody }) {
  const running = body.timers?.[step.id] !== undefined;
  const now = useNow(running);
  const left = remainingMs(body, step.id, now);
  const { minutes } = step;
  if (minutes === undefined) return null;
  const start = () => {
    unlockSound();
    onChange((current) => startTimer(current, step.id, minutes, Date.now()));
  };
  return (
    <div className={styles.timer}>
      {left === null ? (
        <>
          <button type="button" onClick={start}>
            {TEXT.timerStart(minutes)}
          </button>
          <p className={styles.note}>{TEXT.timerNote}</p>
        </>
      ) : (
        <button type="button" onClick={() => onChange((current) => stopTimer(current, step.id))}>
          {TEXT.timerStop}
        </button>
      )}
    </div>
  );
}

function RunningTimer({ body, step, steps }: { body: BatchBody; step: Step; steps: Step[] }) {
  const now = useNow(true);
  const left = remainingMs(body, step.id, now);
  useAlarm(left);
  if (left === null) return null;
  return (
    <li>
      <p className={styles.row}>
        <span>{step.title}</span> <Countdown left={left} />
      </p>
      {step.id === BOIL_STEP_ID && <NextAddition body={body} steps={steps} now={now} />}
    </li>
  );
}

export function RunningTimers({ body, steps }: { body: BatchBody; steps: Step[] }) {
  const running = steps.filter((step) => body.timers?.[step.id] !== undefined);
  if (running.length === 0) return null;
  return (
    <ul className={styles.running} aria-label={TEXT.timersLabel}>
      {running.map((step) => (
        <RunningTimer key={`${step.id}-${body.timers![step.id]}`} body={body} step={step} steps={steps} />
      ))}
    </ul>
  );
}
