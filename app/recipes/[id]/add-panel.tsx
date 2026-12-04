"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import type { LineKind } from "../../../lib/recipe/body";
import { searchSources, type Source } from "../../../lib/recipe/edit";
import type { OwnIngredient } from "../../../lib/library/repository";
import styles from "./recipe-editor.module.css";

const MAX_RESULTS = 20;

type Props = {
  kind: LineKind;
  title: string;
  label?: string;
  idPrefix?: string;
  type: "fermentable" | "hop" | "yeast";
  ingredients: OwnIngredient[];
  onPick: (source: Source) => void;
  onCancel: () => void;
};

export function AddPanel({ kind, title, label, idPrefix, type, ingredients, onPick, onCancel }: Props) {
  const [query, setQuery] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const matches = searchSources(type, ingredients, query);
  const shown = matches.slice(0, MAX_RESULTS);
  const id = `${idPrefix ?? kind}-search`;

  useEffect(() => input.current?.focus(), []);

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      onCancel();
    }
  }

  return (
    <div role="group" aria-labelledby={`${id}-label`} className={styles.panel} onKeyDown={onKeyDown}>
      <label id={`${id}-label`} htmlFor={id} className={styles.label}>
        {label ?? `Search ${title.toLowerCase()}`}
      </label>
      <input
        id={id}
        ref={input}
        type="search"
        name={id}
        autoComplete="off"
        className={styles.input}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && query.trim() !== "" && shown.length > 0) {
            event.preventDefault();
            onPick(shown[0]);
          }
        }}
      />
      <p className={styles.help} aria-live="polite">
        {query.trim() === ""
          ? `Type a name, then press Enter to pick the first match. ${matches.length} to choose from.`
          : matches.length === 0
          ? "Nothing matches. Try another word."
          : matches.length > shown.length
            ? `${matches.length} matches, showing the first ${shown.length}. Enter picks the first.`
            : `${matches.length} ${matches.length === 1 ? "match" : "matches"}. Enter picks the first.`}
      </p>
      <ul className={styles.results}>
        {shown.map((source) => {
          const catalogue = "type" in source;
          return (
            <li key={`${catalogue ? "catalogue" : "own"}-${source.id}`}>
              <button type="button" className={styles.result} onClick={() => onPick(source)}>
                <span>{source.name}</span>
                <span className={styles.facts}>{catalogue ? "Catalogue" : "Yours"}</span>
                {catalogue && !source.verified && <span className={styles.marker}>unverified</span>}
              </button>
            </li>
          );
        })}
      </ul>
      <button type="button" className={styles.secondary} onClick={onCancel}>
        Cancel
      </button>
    </div>
  );
}
