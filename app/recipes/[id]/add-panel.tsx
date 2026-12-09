"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type Ref } from "react";
import type { LineKind } from "../../../lib/recipe/body";
import { searchSources, type Source } from "../../../lib/recipe/edit";
import type { OwnIngredient } from "../../../lib/library/repository";
import { IngredientForm } from "../../library/ingredient-form";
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

type ViewProps = Props & {
  query: string;
  adding: boolean;
  inputRef?: Ref<HTMLInputElement>;
  onQuery: (query: string) => void;
  onAdding: (adding: boolean) => void;
  onCreated: (item: OwnIngredient) => void;
};

export function AddPanel(props: Props) {
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  const [created, setCreated] = useState<OwnIngredient[]>([]);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!adding) input.current?.focus();
  }, [adding]);

  return (
    <AddPanelView
      {...props}
      ingredients={[...props.ingredients, ...created]}
      query={query}
      adding={adding}
      inputRef={input}
      onQuery={setQuery}
      onAdding={setAdding}
      onCreated={(item) => {
        setCreated((current) => [...current, item]);
        props.onPick(item);
      }}
    />
  );
}

export function AddPanelView({
  kind,
  title,
  label,
  idPrefix,
  type,
  ingredients,
  query,
  adding,
  inputRef,
  onQuery,
  onAdding,
  onCreated,
  onPick,
  onCancel,
}: ViewProps) {
  const matches = searchSources(type, ingredients, query);
  const shown = matches.slice(0, MAX_RESULTS);
  const id = `${idPrefix ?? kind}-search`;

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      onCancel();
    }
  }

  if (adding) {
    return (
      <IngredientForm
        fixedKind={type}
        initialName={query.trim()}
        onCreated={onCreated}
        onCancel={() => onAdding(false)}
      />
    );
  }

  const addOwn = query.trim() !== "" && (
    <button type="button" className={styles.secondary} onClick={() => onAdding(true)}>
      Add it as your own ingredient
    </button>
  );

  return (
    <div role="group" aria-labelledby={`${id}-label`} className={styles.panel} onKeyDown={onKeyDown}>
      <label id={`${id}-label`} htmlFor={id} className={styles.label}>
        {label ?? `Search ${title.toLowerCase()}`}
      </label>
      <input
        id={id}
        ref={inputRef}
        type="search"
        name={id}
        autoComplete="off"
        className={styles.input}
        value={query}
        onChange={(event) => onQuery(event.target.value)}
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
      {addOwn}
      <button type="button" className={styles.secondary} onClick={onCancel}>
        Cancel
      </button>
    </div>
  );
}
