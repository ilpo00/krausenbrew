import { useEffect, useState, type RefObject } from "react";

function createFocusRequest() {
  let id: string | null = null;
  let changes = 0;
  return {
    get current() {
      return id;
    },
    set current(next: string | null) {
      id = next;
      changes += 1;
    },
    clear() {
      id = null;
    },
    changes: () => changes,
  };
}

export function useFocusRequest(headingRef: RefObject<HTMLHeadingElement | null>) {
  const [request] = useState(createFocusRequest);
  const changesAtRender = request.changes();

  useEffect(() => {
    const id = request.current;
    if (!id || request.changes() !== changesAtRender) return;
    const target = id === "recipe-heading" ? headingRef.current : document.getElementById(id);
    if (!target) return;
    request.clear();
    target.focus();
  });

  useEffect(() => {
    const drop = () => {
      request.clear();
    };
    document.addEventListener("keydown", drop, true);
    document.addEventListener("pointerdown", drop, true);
    return () => {
      document.removeEventListener("keydown", drop, true);
      document.removeEventListener("pointerdown", drop, true);
    };
  }, [request]);

  return request;
}
