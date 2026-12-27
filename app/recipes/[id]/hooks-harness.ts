type Effect = { run: () => void; deps: unknown[] | undefined };

let slots: unknown[] = [];
let cursor = 0;
let effects: Effect[] = [];
let active = false;

type Real = Pick<typeof import("react"), "useState" | "useRef" | "useEffect"> &
  Partial<Pick<typeof import("react"), "useMemo" | "useCallback" | "useReducer">>;

export const hooks = {
  useState<T>(initial: T | (() => T)) {
    const index = cursor++;
    if (!(index in slots)) slots[index] = typeof initial === "function" ? (initial as () => T)() : initial;
    const set = (value: T | ((current: T) => T)) => {
      slots[index] = typeof value === "function" ? (value as (current: T) => T)(slots[index] as T) : value;
    };
    return [slots[index] as T, set] as const;
  },
  useRef<T>(initial: T) {
    const index = cursor++;
    if (!(index in slots)) slots[index] = { current: initial };
    return slots[index] as { current: T };
  },
  useEffect(run: () => void, deps?: unknown[]) {
    effects.push({ run, deps });
  },
};

export function hooksOver(real: Real) {
  return {
    useMemo: ((factory: () => unknown, deps: unknown[]) => (active ? factory() : real.useMemo!(factory, deps))) as typeof import("react").useMemo,
    useCallback: ((callback: unknown, deps: unknown[]) => {
      if (!active) return real.useCallback!(callback as () => void, deps);
      const slot = hooks.useRef<{ callback: unknown; deps: unknown[] } | null>(null);
      if (!slot.current || !slot.current.deps.every((dep, at) => Object.is(dep, deps[at]))) slot.current = { callback, deps };
      return slot.current.callback;
    }) as typeof import("react").useCallback,
    useReducer: ((reducer: (state: unknown, action: unknown) => unknown, initial: unknown) => {
      if (!active) return real.useReducer!(reducer, initial);
      const [state, set] = hooks.useState<unknown>(initial);
      return [state, (action: unknown) => set((current: unknown) => reducer(current, action))];
    }) as typeof import("react").useReducer,
    useState: ((initial: unknown) => (active ? hooks.useState(initial) : real.useState(initial))) as Real["useState"],
    useRef: ((initial: unknown) => (active ? hooks.useRef(initial) : real.useRef(initial))) as Real["useRef"],
    useEffect: ((run: () => void, deps?: unknown[]) => (active ? hooks.useEffect(run, deps) : real.useEffect(run, deps))) as Real["useEffect"],
  };
}

export function unmount() {
  active = false;
}

export function withRealHooks<T>(run: () => T): T {
  active = false;
  try {
    return run();
  } finally {
    active = true;
  }
}

function resetHooks() {
  slots = [];
  cursor = 0;
  effects = [];
}

export function mount<P, R>(component: (props: P) => R, props: P) {
  resetHooks();
  active = true;
  const previous = new Map<number, unknown[] | undefined>();
  return {
    render(): R {
      cursor = 0;
      effects = [];
      return component(props);
    },
    flushEffects(options?: { always?: boolean }) {
      effects.forEach((effect, index) => {
        if (options?.always && effect.deps) return;
        const before = previous.get(index);
        const same = effect.deps && before && effect.deps.every((dep, at) => Object.is(dep, before[at]));
        previous.set(index, effect.deps);
        if (!same) effect.run();
      });
    },
    slot(index: number) {
      return slots[index];
    },
  };
}
