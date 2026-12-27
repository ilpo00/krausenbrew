"use client";

import { searchCatalog, type CatalogItem } from "@krausenbrew/catalog";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { FermentableBody, HopBody, YeastBody } from "../../lib/library/body";
import { lovibondToEbc, oneDecimal, round } from "../../lib/library/colour";
import type { OwnIngredient, OwnStyle } from "../../lib/library/repository";
import { searchOwn } from "../../lib/library/search";
import type { StyleBody } from "../../lib/library/style";
import v2Page from "../v2-page.module.css";
import { deleteCustomIngredient, deleteCustomStyle } from "./actions";
import { DeleteDialog, type DeleteState } from "./delete-dialog";
import { Notice } from "./form-parts";
import { IngredientForm } from "./ingredient-form";
import {
  COLUMNS,
  KIND_LABEL,
  MESSAGES,
  deleteName,
  deletedItem,
  editName,
  noMatches,
  resultsCount,
  savedChanges,
  withUnit,
} from "./messages";
import { StyleForm } from "./style-form";
import styles from "./library.module.css";
import v2Styles from "./library-v2.module.css";

type Props = {
  initialIngredients: OwnIngredient[];
  initialStyles: OwnStyle[];
  loadFailed: boolean;
  v2?: boolean;
};

type Row = {
  key: string;
  name: string;
  type: keyof typeof KIND_LABEL;
  origin: "Catalogue" | "Yours";
  main: ReactNode;
  values: ReactNode;
  typical: boolean;
  own?: Own;
};

type Own = { type: "ingredient"; item: OwnIngredient } | { type: "style"; item: OwnStyle };

const editButtonId = (id: string) => `edit-row-${id}`;
const deleteButtonId = (id: string) => `delete-row-${id}`;

function Colour({ lovibond }: { lovibond: number }) {
  return (
    <>
      {withUnit(oneDecimal(lovibondToEbc(lovibond)), "EBC")} <span className={styles.small}>{withUnit(oneDecimal(lovibond), "°L")}</span>
    </>
  );
}

function fermentableValues(body: FermentableBody): ReactNode {
  return (
    <>
      {withUnit(body.potentialPpg, "PPG")} · <Colour lovibond={body.colourLovibond} />
    </>
  );
}

function hopValues(body: HopBody): ReactNode {
  return withUnit(`α\u00a0${body.alphaAcidPercent.toFixed(1)}`, "%");
}

function yeastValues(body: YeastBody): ReactNode {
  return `Attenuation\u00a0${withUnit(round(body.attenuation * 100, 1), "%")}`;
}

function styleValues(body: StyleBody): ReactNode {
  return (
    <>
      OG {body.ogMin.toFixed(3)}–{body.ogMax.toFixed(3)} · IBU {body.ibuMin}–{body.ibuMax} ·{" "}
      {withUnit(`${oneDecimal(lovibondToEbc(body.srmMin))}–${oneDecimal(lovibondToEbc(body.srmMax))}`, "EBC")}{" "}
      <span className={styles.small}>{withUnit(`${oneDecimal(body.srmMin)}–${oneDecimal(body.srmMax)}`, "°L")}</span>
    </>
  );
}

function fermentableMain(body: FermentableBody): ReactNode {
  return (
    <>
      <span>{withUnit(body.potentialPpg, "PPG")}</span>
      <span>{withUnit(oneDecimal(lovibondToEbc(body.colourLovibond)), "EBC")}</span>
    </>
  );
}

function catalogRow(item: CatalogItem): Row {
  const values =
    item.type === "fermentable"
      ? fermentableValues(item)
      : item.type === "hop"
        ? hopValues(item)
        : yeastValues(item);
  const main = item.type === "fermentable" ? fermentableMain(item) : values;
  return { key: `catalogue-${item.type}-${item.id}`, name: item.name, type: item.type, origin: "Catalogue", main, values, typical: !item.verified };
}

function ingredientRow(item: OwnIngredient): Row {
  const values =
    item.kind === "fermentable"
      ? fermentableValues(item.body as FermentableBody)
      : item.kind === "hop"
        ? hopValues(item.body as HopBody)
        : yeastValues(item.body as YeastBody);
  const main = item.kind === "fermentable" ? fermentableMain(item.body as FermentableBody) : values;
  return { key: `own-${item.id}`, name: item.name, type: item.kind, origin: "Yours", main, values, typical: false, own: { type: "ingredient", item } };
}

function styleRow(item: OwnStyle): Row {
  const own: Own = { type: "style", item };
  const main = `OG ${item.body.ogMin.toFixed(3)}–${item.body.ogMax.toFixed(3)}`;
  return { key: `own-${item.id}`, name: item.name, type: "style", origin: "Yours", main, values: styleValues(item.body), typical: false, own };
}

export function LibraryView({ initialIngredients, initialStyles, loadFailed, v2 }: Props) {
  const [ingredients, setIngredients] = useState(initialIngredients);
  const [ownStyles, setOwnStyles] = useState(initialStyles);
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<Own | null>(null);
  const [deleting, setDeleting] = useState<(Own & DeleteState) | null>(null);
  const [notice, setNotice] = useState<{ text: string } | null>(null);
  const [returnTo, setReturnTo] = useState<{ id: string } | null>(null);
  const [openRows, setOpenRows] = useState<ReadonlySet<string>>(new Set());
  const [openForms, setOpenForms] = useState({ ingredient: false, style: false });
  const noticeRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const editBusy = useRef(false);
  const deleteBusy = useRef(false);

  useEffect(() => {
    if (notice) noticeRef.current?.focus();
  }, [notice]);

  useEffect(() => {
    if (returnTo) (document.getElementById(returnTo.id) ?? searchRef.current)?.focus();
  }, [returnTo]);

  function openEdit(own: Own) {
    if (editBusy.current) return;
    if (editing?.item.id === own.item.id) {
      document.getElementById(`edit-${own.type}-name`)?.focus();
      return;
    }
    setNotice(null);
    setEditing(own);
  }

  function toggleRow(key: string) {
    setOpenRows((current) => {
      const next = new Set(current);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  }

  function toggleForm(form: "ingredient" | "style") {
    if (!openForms[form]) setReturnTo({ id: `${form}-name` });
    setOpenForms({ ...openForms, [form]: !openForms[form] });
  }

  function cancelEdit(id: string) {
    setEditing(null);
    setOpenRows((current) => new Set(current).add(`own-${id}`));
    setReturnTo({ id: editButtonId(id) });
  }

  function saved(id: string, name: string) {
    setEditing((current) => (current?.item.id === id ? null : current));
    setNotice({ text: savedChanges(name) });
  }

  function cancelDelete() {
    if (deleteBusy.current || !deleting) return;
    setDeleting(null);
    setReturnTo({ id: deleteButtonId(deleting.item.id) });
  }

  async function confirmDelete() {
    if (deleteBusy.current || !deleting) return;
    deleteBusy.current = true;
    const target = deleting;
    const { id, version, name } = target.item;
    setDeleting({ ...target, busy: true, failure: null });
    const remove = target.type === "style" ? deleteCustomStyle : deleteCustomIngredient;
    let status: Awaited<ReturnType<typeof remove>>["status"];
    try {
      status = (await remove({ id, version })).status;
    } catch {
      status = "failed";
    }
    deleteBusy.current = false;
    if (status !== "deleted") {
      setDeleting({ ...target, busy: false, failure: status });
      return;
    }
    setIngredients((current) => current.filter((item) => item.id !== id));
    setOwnStyles((current) => current.filter((item) => item.id !== id));
    setEditing((current) => (current?.item.id === id ? null : current));
    setDeleting(null);
    setNotice({ text: deletedItem(name) });
  }

  const rows: Row[] = [
    ...searchOwn(ingredients, query).map(ingredientRow),
    ...searchOwn(ownStyles, query).map(styleRow),
    ...searchCatalog(query).map(catalogRow),
  ];
  const noneOfYours = ingredients.length === 0 && ownStyles.length === 0 && !loadFailed;

  const rowActions = (own: Own, name: string) => (
    <span className={styles.rowActions}>
      <button
        id={editButtonId(own.item.id)}
        type="button"
        className={styles.secondary}
        aria-label={editName(name)}
        onClick={() => openEdit(own)}
      >
        {MESSAGES.edit}
      </button>
      <button
        id={deleteButtonId(own.item.id)}
        type="button"
        className={styles.secondary}
        aria-label={deleteName(name)}
        onClick={() => {
          setNotice(null);
          setDeleting({ ...own, busy: false, failure: null });
        }}
      >
        {MESSAGES.delete}
      </button>
    </span>
  );

  const createForm = (form: "ingredient" | "style") =>
    form === "ingredient" ? (
      <IngredientForm onCreated={(item) => setIngredients((current) => [item, ...current])} />
    ) : (
      <StyleForm onCreated={(item) => setOwnStyles((current) => [item, ...current])} />
    );

  const dialog = deleting && (
    <DeleteDialog
      name={deleting.item.name}
      warning={deleting.type === "style" ? MESSAGES.deleteStyleWarning : MESSAGES.deleteIngredientWarning}
      busy={deleting.busy}
      failure={deleting.failure}
      onCancel={cancelDelete}
      onConfirm={() => void confirmDelete()}
    />
  );

  const content = (
    <>
      <h1 className={styles.title}>{MESSAGES.title}</h1>
      {loadFailed && (
        <p role="alert" className={styles.notice}>
          {MESSAGES.loadFailed}
        </p>
      )}
      <div>
        <label htmlFor="library-search" className={styles.label}>
          {MESSAGES.searchLabel}
        </label>
        <input
          id="library-search"
          ref={searchRef}
          type="search"
          name="search"
          autoComplete="off"
          aria-describedby={v2 ? undefined : "library-search-help"}
          className={styles.input}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        {!v2 && (
          <p id="library-search-help" className={styles.help}>
            {MESSAGES.searchHelp}
          </p>
        )}
      </div>
      {v2 && (
        <>
          <div className={v2Styles.add}>
            {(["ingredient", "style"] as const).map((form) => (
              <button
                key={form}
                type="button"
                className={`${styles.secondary} ${v2Styles.addButton}`}
                aria-expanded={openForms[form]}
                aria-controls={`library-new-${form}`}
                onClick={() => toggleForm(form)}
              >
                {form === "ingredient" ? MESSAGES.newIngredientTitle : MESSAGES.newStyleTitle}
              </button>
            ))}
          </div>
          {(["ingredient", "style"] as const).map((form) => (
            <div key={form} id={`library-new-${form}`} className={`${v2Styles.white} ${v2Styles.newForm}`} hidden={!openForms[form]}>
              {createForm(form)}
            </div>
          ))}
        </>
      )}
      {notice && (
        <div className={styles.results}>
          <Notice ref={noticeRef} role="status">
            {notice.text}
          </Notice>
        </div>
      )}
      {editing && (
        <div className={v2 ? `${styles.results} ${v2Styles.white}` : styles.results}>
          {editing.type === "ingredient" ? (
            <IngredientForm
              key={editing.item.id}
              edit={{
                item: editing.item,
                onBusy: (busy) => (editBusy.current = busy),
                onSaved: (saving) => {
                  setIngredients((current) => current.map((item) => (item.id === saving.id ? saving : item)));
                  saved(saving.id, saving.name);
                },
              }}
              onCancel={() => cancelEdit(editing.item.id)}
            />
          ) : (
            <StyleForm
              key={editing.item.id}
              edit={{
                item: editing.item,
                onBusy: (busy) => (editBusy.current = busy),
                onSaved: (saving) => {
                  setOwnStyles((current) => current.map((item) => (item.id === saving.id ? saving : item)));
                  saved(saving.id, saving.name);
                },
              }}
              onCancel={() => cancelEdit(editing.item.id)}
            />
          )}
        </div>
      )}
      <section aria-labelledby="library-results-title" className={styles.results}>
        <h2 id="library-results-title" className={styles.subtitle}>
          {MESSAGES.resultsTitle}
        </h2>
        <p className={styles.help} aria-live="polite">
          {resultsCount(rows.length)}
        </p>
        {noneOfYours && query.trim() === "" && <p className={styles.help}>{MESSAGES.emptyOwn}</p>}
        {rows.length === 0 ? (
          <p className={styles.help}>{noMatches(query)}</p>
        ) : v2 ? (
          <ul className={v2Styles.list}>
            {rows.map(({ own, ...row }) => {
              const open = openRows.has(row.key);
              const detailId = `library-detail-${row.key}`;
              return (
                <li key={row.key} className={v2Styles.row}>
                  <button
                    type="button"
                    className={v2Styles.toggle}
                    aria-expanded={open}
                    aria-controls={detailId}
                    onClick={() => toggleRow(row.key)}
                  >
                    <span className={v2Styles.name}>
                      <strong>{row.name}</strong>
                      <span className={v2Styles.label}>
                        {KIND_LABEL[row.type]} · {row.origin}
                      </span>
                    </span>
                    <span className={v2Styles.main}>{row.main}</span>
                  </button>
                  <div id={detailId} className={v2Styles.detail} hidden={!open}>
                    <p>{row.values}</p>
                    {row.typical && <p className={styles.small}>{MESSAGES.typicalValue}</p>}
                    {own && rowActions(own, row.name)}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  {COLUMNS.map((column) => (
                    <th key={column} scope="col" className={column === "Type" ? styles.typeCol : column === "Origin" ? styles.originCol : undefined}>
                      {column}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map(({ own, ...row }) => (
                  <tr key={row.key}>
                    <th scope="row">
                      {row.name}
                      <span className={styles.meta}>
                        {KIND_LABEL[row.type]} · {row.origin}
                      </span>
                    </th>
                    <td className={styles.typeCol}>{KIND_LABEL[row.type]}</td>
                    <td className={styles.values}>
                      {row.values}
                      {row.typical && <span className={`${styles.small} ${styles.typical}`}>{MESSAGES.typicalValue}</span>}
                      {own && rowActions(own, row.name)}
                    </td>
                    <td className={styles.originCol}>{row.origin}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {!v2 && (
        <div className={styles.forms}>
          {createForm("ingredient")}
          {createForm("style")}
        </div>
      )}
      {v2 ? <div className={v2Styles.white}>{dialog}</div> : dialog}
    </>
  );

  if (!v2) return <main className={styles.page}>{content}</main>;
  return (
    <main>
      <div className={`${v2Page.page} ${v2Styles.page}`}>{content}</div>
    </main>
  );
}
