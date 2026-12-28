"use client";

import { useState } from "react";
import { DEFAULT_GRAIN_TEMPERATURE_C } from "@krausenbrew/brew-calc";
import { GRAIN_TEMPERATURE_MAX_C, GRAIN_TEMPERATURE_MIN_C, validGrainTemperature } from "../../../../lib/batch/body";
import { TEXT } from "./messages";

type Props = { value: number | undefined; className?: string; onChange: (value: number) => void };

export function GrainTemperature({ value, className, onChange }: Props) {
  const [text, setText] = useState(String(value ?? DEFAULT_GRAIN_TEMPERATURE_C));
  const parsed = text.trim() === "" ? NaN : Number(text.replace(",", "."));
  const invalid = !validGrainTemperature(parsed);
  return (
    <p className={className}>
      <label>
        {TEXT.grainTemperature}{" "}
        <input
          type="text"
          inputMode="decimal"
          size={4}
          value={text}
          aria-invalid={invalid || undefined}
          onChange={(event) => {
            setText(event.target.value);
            const next = Number(event.target.value.replace(",", "."));
            if (event.target.value.trim() !== "" && validGrainTemperature(next)) onChange(next);
          }}
        />
      </label>
      {invalid && <span role="alert"> {TEXT.grainTemperatureError(GRAIN_TEMPERATURE_MIN_C, GRAIN_TEMPERATURE_MAX_C)}</span>}
    </p>
  );
}
