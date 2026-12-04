"use client";

import { useEffect, useRef, useState } from "react";
import { createDocLock, isWritable, type DocLock, type LockState } from "./doc-lock";

export const ASKING_SLOW_MS = 4000;

export type AskProgress = "idle" | "asking" | "slow" | "refused";

type Options = {
  onYield: () => Promise<boolean | void>;
  onBlocked: (wasHeld: boolean) => void;
  onHeld: () => void;
};

export function useDocLock(table: string, id: string, options: Options) {
  const [lockState, setLockState] = useState<LockState>("acquiring");
  const [asked, setAsked] = useState(0);
  const [slow, setSlow] = useState(false);
  const [refused, setRefused] = useState(false);
  const lockRef = useRef<DocLock | null>(null);
  const latest = useRef(options);
  useEffect(() => {
    latest.current = options;
  });

  useEffect(() => {
    const lock = createDocLock(table, id, { onYield: () => latest.current.onYield() });
    lockRef.current = lock;
    let previous: LockState = "acquiring";
    const unsubscribe = lock.subscribe((next) => {
      if (next === "blocked") {
        latest.current.onBlocked(previous === "held");
      } else if (next === "held") {
        setAsked(0);
        setSlow(false);
        setRefused(false);
        latest.current.onHeld();
      }
      previous = next;
      setLockState(next);
    });
    const stopWaiting = lock.onOtherHeld(() => {
      setAsked(0);
      setSlow(false);
      setRefused(false);
    });
    const stopRefused = lock.onRefused(() => setRefused(true));
    return () => {
      unsubscribe();
      stopWaiting();
      stopRefused();
      lock.release();
      lockRef.current = null;
    };
  }, [table, id]);

  useEffect(() => {
    if (asked === 0) return;
    const timer = setTimeout(() => setSlow(true), ASKING_SLOW_MS);
    return () => clearTimeout(timer);
  }, [asked]);

  const takeOver = () => {
    setAsked((count) => count + 1);
    setSlow(false);
    setRefused(false);
    lockRef.current?.requestHandover();
  };

  const progress: AskProgress = asked === 0 ? "idle" : refused ? "refused" : slow ? "slow" : "asking";

  return { lockState, writable: isWritable(lockState), takeOver, progress };
}
