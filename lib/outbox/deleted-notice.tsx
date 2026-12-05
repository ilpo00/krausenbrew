"use client";

import { useEffect, useRef } from "react";

export function DeletedNotice({ text, className }: { text: string; className: string }) {
  const ref = useRef<HTMLParagraphElement>(null);

  useEffect(() => ref.current?.focus(), []);

  return (
    <p ref={ref} tabIndex={-1} className={className}>
      {text}
    </p>
  );
}
