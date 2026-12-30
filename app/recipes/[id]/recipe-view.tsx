import { useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { FG_CENTRE_C, type FermentableUse, type HopForm, type HopUse } from "@krausenbrew/brew-calc";
import {
  FERMENTABLE_USES,
  HOP_FORMS,
  HOP_USES,
  MAX_NAME_LENGTH,
  type FermentableLine,
  type HopLine,
  type LineKind,
  type RecipeBody,
  type YeastLine,
} from "../../../lib/recipe/body";
import { hopAmount, hopGNumber, kgAmount, kgNumber } from "../../../lib/batch/format";
import { attenuationInfo, type Numbers } from "../../../lib/recipe/calc";
import { dryHopSummary, type DryHopSummary } from "../../../lib/recipe/dry-hop-summary";
import { HOP_USE_LABEL, hopUsePatch } from "../../../lib/recipe/hop-use";
import { updateLine, type Line, type Source } from "../../../lib/recipe/edit";
import type { Amount } from "../../../lib/recipe/substitute";
import { LIMITS, NBSP, parseLimited, type LimitKey } from "../../../lib/recipe/fields";
import { styleFits, type Fit, type StyleOption } from "../../../lib/recipe/style-fit";
import type { EquipmentOption } from "../../../lib/recipe/repository";
import type { WaterProfileOption } from "../../../lib/recipe/water";
import { toDisplay } from "../../../lib/library/body";
import { lovibondToEbc, oneDecimal } from "../../../lib/library/colour";
import type { OwnIngredient } from "../../../lib/library/repository";
import { AddPanel } from "./add-panel";
import { TYPICAL_PREFIX, TYPICAL_STYLES } from "../../../lib/library/typical-styles";
import { BatchScaleNote, BatchScaleQuestion } from "./batch-scale-panel";
import { BATCH_INPUT_ID, IDLE, commitBatchSize, focusBatchInput, isNoteShown, isQuestionOpen, keepAsIs, scaleIngredients } from "./batch-scale";
import { Field } from "./field";
import { LineActions, LineFields, LineToggle, type LineState } from "./line-disclosure";
import { Select } from "./select";
import { SubstitutePanel, substituteButtonId, type Substituting } from "./substitute-panel";
import { PackFitPanel, packFitButtonId } from "./pack-fit-panel";
import { FitTargetPanel, fitTargetButtonId } from "./fit-target-panel";
import { FermentationSection, type FermentationActions } from "./fermentation-section";
import { MashSection, type MashActions } from "./mash-section";
import { MiscSection, type MiscActions } from "./misc-section";
import { numberRows } from "./number-rows";
import { WarningsList } from "./warnings-list";
import { recipeWarnings, type Warning } from "../../../lib/recipe/warnings";
import { TasteSection } from "./taste-section";
import { WaterSection } from "./water-section";
import { TEXT, moveLabel, withUnit } from "./messages";
import { CLONE_WARNING } from "../create/messages";
import { DRY_HOP_GUIDANCE_LABEL } from "../../../lib/recipe-gen/dry-hop";
import styles from "./recipe-editor.module.css";

export type EditMode = "stage" | "now";

export type Actions = {
  edit: (update: (body: RecipeBody) => RecipeBody, mode: EditMode) => void;
  mash: MashActions;
  misc: MiscActions;
  fermentation: FermentationActions;
  chooseStyle?: (value: string) => void;
  openAdd: (kind: LineKind) => void;
  closeAdd: (kind: LineKind) => void;
  pick: (kind: LineKind, source: Source) => void;
  remove: (kind: LineKind, id: string) => void;
  move: (kind: LineKind, id: string, offset: -1 | 1, button: "up" | "down") => void;
  openSubstitute: (kind: "fermentables" | "hops", id: string) => void;
  closeSubstitute: (id: string) => void;
  substitute: (kind: "fermentables" | "hops", id: string, source: Source, amount: Amount) => void;
  openPackFit: (id: string) => void;
  closePackFit: (id: string) => void;
  fitPack: (id: string, massG: number) => void;
  openFitTarget: () => void;
  closeFitTarget: () => void;
  applyFitTarget: (update: (body: RecipeBody) => RecipeBody) => void;
  scaled: () => void;
};

export type ViewProps = {
  body: RecipeBody;
  styleOptions: StyleOption[];
  equipment: EquipmentOption[];
  waterProfiles: WaterProfileOption[];
  ingredients: OwnIngredient[];
  numbers: Numbers | null;
  adding: LineKind | null;
  substituting: Substituting | null;
  fitting: string | null;
  targeting: boolean;
  actions: Actions;
  lines?: LineState;
};

export const USE_LABEL: Record<FermentableUse | HopUse, string> = {
  mash: "Mash",
  extract: "Extract",
  steep: "Steep",
  late: "Late addition",
  firstWort: "First wort",
  ...HOP_USE_LABEL,
};

const FORM_LABEL: Record<HopForm, string> = { leaf: "Leaf", pellet: "Pellet", plug: "Plug" };

const SECTION: Record<LineKind, { title: string; add: string; type: "fermentable" | "hop" | "yeast" }> = {
  fermentables: { title: "Fermentables", add: "Add a fermentable", type: "fermentable" },
  hops: { title: "Hops", add: "Add a hop", type: "hop" },
  yeasts: { title: "Yeast", add: "Add a yeast", type: "yeast" },
};

export const fermentableFacts = (line: FermentableLine) => [
  withUnit(line.potentialPpg, "PPG"),
  withUnit(oneDecimal(lovibondToEbc(line.colourLovibond)), "EBC"),
];

export function dryHopText({ totalG, range }: DryHopSummary, batchSizeL: number): string {
  const total = `${TEXT.dryHopTotal} ${hopAmount(totalG)}.`;
  if (!range) return total;
  return `${total} ${TEXT.dryHopTypical} ${TEXT.dryHopFamily[range.family]} at ${withUnit(kgNumber(batchSizeL), "L")}: ${withUnit(`${range.minG}-${range.maxG}`, "g")}`;
}

export const addButtonId = (kind: LineKind) => `${kind}-add`;
export const firstFieldId = (kind: LineKind, id: string) => (kind === "yeasts" ? `${id}-attenuation` : `${id}-mass`);

function numberField(
  actions: Actions,
  kind: LineKind,
  line: Line,
  props: { key?: string; id: string; label: string; limit: LimitKey; initial: string; patch: (value: number) => Partial<Line>; onEnter?: () => void },
) {
  const { key, id, label, limit, initial, patch, onEnter } = props;
  const apply = (mode: EditMode) => (value: number) =>
    actions.edit((body) => updateLine(body, kind, line.id, patch(value)), mode);
  return (
    <Field
      key={key}
      id={id}
      label={label}
      labelledBy={`${line.id}-name`}
      unit={LIMITS[limit].unit}
      initial={initial}
      parse={(text) => parseLimited(text, limit)}
      onStage={apply("stage")}
      onCommit={apply("now")}
      onEnter={onEnter}
    />
  );
}

function LineItem({
  kind,
  line,
  index,
  count,
  actions,
  panel,
  lines,
  warnings,
}: {
  kind: LineKind;
  line: Line;
  index: number;
  count: number;
  actions: Actions;
  panel: React.ReactNode;
  warnings: Warning[];
  lines?: LineState;
}) {
  const setSelect = (patch: Partial<Line>) => actions.edit((body) => updateLine(body, kind, line.id, patch), "now");
  const addAnother = () => actions.openAdd(kind);
  const unverified = line.verified === false;

  const open = !lines || lines.openId === line.id;
  let facts = "";
  let amount = "";
  let values: string[] = [];
  let fields: React.ReactNode;
  if (kind === "fermentables") {
    const item = line as FermentableLine;
    facts = fermentableFacts(item).join(" · ");
    amount = kgAmount(item.massKg);
    values = [USE_LABEL[item.use]];
    fields = (
      <>
        <Select
          id={`${item.id}-use`}
          label="Use"
          labelledBy={`${item.id}-name`}
          value={item.use}
          options={FERMENTABLE_USES.map((value) => ({ value, label: USE_LABEL[value] }))}
          onChange={(use) => setSelect({ use })}
        />
        {numberField(actions, kind, item, {
          id: `${item.id}-mass`,
          label: "Amount",
          limit: "massKg",
          initial: kgNumber(item.massKg),
          patch: (massKg) => ({ massKg }),
          onEnter: addAnother,
        })}
      </>
    );
  } else if (kind === "hops") {
    const item = line as HopLine;
    facts = `α${NBSP}${item.alphaAcidPercent.toFixed(1)}${NBSP}%`;
    amount = hopAmount(item.massG);
    values = [FORM_LABEL[item.form], USE_LABEL[item.use], withUnit(item.timeMin, "min")];
    fields = (
      <>
        <Select
          id={`${item.id}-form`}
          label="Form"
          labelledBy={`${item.id}-name`}
          value={item.form}
          options={HOP_FORMS.map((value) => ({ value, label: FORM_LABEL[value] }))}
          onChange={(form) => setSelect({ form })}
        />
        <Select
          id={`${item.id}-use`}
          label="Use"
          labelledBy={`${item.id}-name`}
          value={item.use}
          options={HOP_USES.map((value) => ({ value, label: USE_LABEL[value] }))}
          onChange={(use) => actions.edit((body) => updateLine(body, kind, item.id, hopUsePatch(use, body.boilTimeMin)), "now")}
        />
        {numberField(actions, kind, item, {
          id: `${item.id}-mass`,
          label: "Amount",
          limit: "massG",
          initial: hopGNumber(item.massG),
          patch: (massG) => ({ massG }),
        })}
        {numberField(actions, kind, item, {
          key: `${item.id}-time-${item.use}`,
          id: `${item.id}-time`,
          label: "Time",
          limit: "timeMin",
          initial: String(item.timeMin),
          patch: (timeMin) => ({ timeMin }),
          onEnter: addAnother,
        })}
      </>
    );
  } else {
    const item = line as YeastLine;
    amount = `${withUnit(toDisplay("attenuation", item.attenuation), "%")} attenuation`;
    fields = numberField(actions, kind, item, {
      id: `${item.id}-attenuation`,
      label: "Attenuation",
      limit: "attenuation",
      initial: String(toDisplay("attenuation", item.attenuation)),
      patch: (attenuation) => ({ attenuation }),
      onEnter: addAnother,
    });
  }

  const text = lines ? [facts, ...values].filter(Boolean).join(" · ") : facts;

  return (
    <li className={styles.line} data-line-id={line.id}>
      <div className={styles.lineHead}>
        {lines ? (
          <LineToggle id={line.id} nameId={`${line.id}-name`} fieldId={firstFieldId(kind, line.id)} amount={amount} name={line.name} lines={lines} />
        ) : (
          <strong id={`${line.id}-name`}>{line.name}</strong>
        )}
        {unverified && <span className={styles.marker}>unverified</span>}
        {text && <span className={styles.facts}>{text}</span>}
      </div>
      {open && (
        <>
          <LineFields id={line.id} lines={lines}>
            {fields}
          </LineFields>
          <LineActions menu={lines && { id: line.id, name: line.name }}>
            <button
              type="button"
              id={`${line.id}-up`}
              className={styles.secondary}
              aria-disabled={index === 0 ? true : undefined}
              aria-label={moveLabel(line.name, "up")}
              onClick={() => actions.move(kind, line.id, -1, "up")}
            >
              Up
            </button>
            <button
              type="button"
              id={`${line.id}-down`}
              className={styles.secondary}
              aria-disabled={index === count - 1 ? true : undefined}
              aria-label={moveLabel(line.name, "down")}
              onClick={() => actions.move(kind, line.id, 1, "down")}
            >
              Down
            </button>
            <button
              type="button"
              className={styles.secondary}
              aria-label={`Remove ${line.name}`}
              onClick={() => actions.remove(kind, line.id)}
            >
              Remove
            </button>
            {kind !== "yeasts" && (
              <button
                type="button"
                id={substituteButtonId(line.id)}
                className={styles.secondary}
                aria-label={`${TEXT.substitute} ${line.name}`}
                onClick={() => actions.openSubstitute(kind, line.id)}
              >
                {TEXT.substitute}
              </button>
            )}
            {kind === "hops" && (line as HopLine).massG > 0 && (
              <button
                type="button"
                id={packFitButtonId(line.id)}
                className={styles.secondary}
                aria-label={`Fit ${line.name} to packs`}
                onClick={() => actions.openPackFit(line.id)}
              >
                {TEXT.packFit}
              </button>
            )}
          </LineActions>
        </>
      )}
      {warnings.map((warning) => (
        <p key={warning.id} className={styles.lineWarning}>
          {warning.text}
        </p>
      ))}
      {open && panel}
    </li>
  );
}

function Section({ kind, props }: { kind: LineKind; props: ViewProps }) {
  const { body, ingredients, adding, substituting, fitting, actions, equipment, styleOptions, lines: lineState } = props;
  const equipmentBody = equipment.find((profile) => profile.id === body.equipmentProfileId)?.body ?? null;
  const style = styleOptions.find((option) => option.id === body.styleId);
  const { title, add, type } = SECTION[kind];
  const lines: Line[] = body[kind];
  const dryHop = kind === "hops" ? dryHopSummary(body.hops, body.batchSizeL, style?.name) : null;
  const warnings = recipeWarnings(body, equipmentBody, null);
  return (
    <section aria-labelledby={`${kind}-title`} className={styles.group}>
      <h2 id={`${kind}-title`} className={styles.subtitle}>
        {title}
      </h2>
      {lines.length > 0 && (
        <ul className={styles.lines}>
          {lines.map((line, index) => (
            <LineItem
              key={line.id}
              kind={kind}
              line={line}
              index={index}
              count={lines.length}
              actions={actions}
              lines={lineState}
              warnings={warnings.filter((warning) => warning.lineId === line.id)}
              panel={
                substituting?.id === line.id && kind !== "yeasts" ? (
                  <SubstitutePanel
                    kind={kind}
                    line={line}
                    body={body}
                    equipment={equipmentBody}
                    style={style}
                    ingredients={ingredients.filter((item) => item.kind === type)}
                    onAccept={(source, amount) => actions.substitute(kind, line.id, source, amount)}
                    onCancel={() => actions.closeSubstitute(line.id)}
                  />
                ) : fitting === line.id && kind === "hops" ? (
                  <PackFitPanel
                    line={line as HopLine}
                    body={body}
                    equipment={equipmentBody}
                    onAccept={(massG) => actions.fitPack(line.id, massG)}
                    onCancel={() => actions.closePackFit(line.id)}
                  />
                ) : null
              }
            />
          ))}
        </ul>
      )}
      {dryHop && (
        <div>
          <p className={styles.dryHop}>{dryHopText(dryHop, body.batchSizeL)}</p>
          {dryHop.range && <p className={styles.help}>{DRY_HOP_GUIDANCE_LABEL}</p>}
        </div>
      )}
      {adding === kind ? (
        <AddPanel
          kind={kind}
          title={title}
          type={type}
          ingredients={ingredients.filter((item) => item.kind === type)}
          onPick={(source) => actions.pick(kind, source)}
          onCancel={() => actions.closeAdd(kind)}
        />
      ) : (
        <div>
          <button type="button" id={addButtonId(kind)} className={styles.secondary} onClick={() => actions.openAdd(kind)}>
            {add}
          </button>
        </div>
      )}
    </section>
  );
}

function Row({ id, label, value, fit, note, children }: { id: string; label: string; value: string | null; fit?: Fit; note?: string; children?: ReactNode }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd data-testid={`number-${id}`}>{value ?? "–"}</dd>
      {note && <dd className={styles.range}>{note}</dd>}
      {children}
      {fit && (
        <dd className={styles.range} data-testid={`range-${id}`}>
          Style {fit.range}
          {fit.verdict && (
            <span role="img" aria-label={fit.name ?? undefined} className={styles.outOfRange}>
              {fit.verdict === "above" ? "Above" : "Below"} style range
            </span>
          )}
        </dd>
      )}
    </div>
  );
}

export function RecipeView(props: ViewProps) {
  const { body, styleOptions, equipment, numbers, actions } = props;
  const fits = styleFits(numbers, styleOptions.find((style) => style.id === body.styleId)?.body);
  const warnings = recipeWarnings(body, equipment.find((profile) => profile.id === body.equipmentProfileId)?.body ?? null, numbers);
  const attenuation = attenuationInfo(body, equipment.find((profile) => profile.id === body.equipmentProfileId)?.body ?? null);
  const anyUnverified = [...body.fermentables, ...body.hops, ...body.yeasts].some((line) => line.verified === false);
  const [scale, setScale] = useState(IDLE);
  const baseline = useRef<number | null>(null);
  const setBasic = (patch: Partial<RecipeBody>, mode: EditMode) => actions.edit((current) => ({ ...current, ...patch }), mode);

  const processSections = (
    <>
      <WaterSection body={body} profiles={props.waterProfiles} numbers={numbers} edit={actions.edit} />

      <MashSection body={body} edit={actions.edit} actions={actions.mash} menu={props.lines !== undefined} />

      <MiscSection body={body} edit={actions.edit} actions={actions.misc} lines={props.lines} />

      {anyUnverified && <p className={styles.notice}>{TEXT.unverifiedHelp}</p>}
    </>
  );
  const ingredientSections = (
    <>
      <Section kind="fermentables" props={props} />
      <Section kind="hops" props={props} />
      <Section kind="yeasts" props={props} />
    </>
  );

  return (
    <>
      {body.clone === true && (
        <div className={styles.clone}>
          <p>{CLONE_WARNING}</p>
          {body.cloneOf && <p>{`Clone of ${body.cloneOf}`}</p>}
        </div>
      )}
      {body.notes !== undefined && body.notes !== "" && (
        <section aria-labelledby="notes-title" className={styles.group}>
          <h2 id="notes-title" className={styles.subtitle}>
            Notes
          </h2>
          <p className={styles.notes}>{body.notes}</p>
        </section>
      )}
      <section aria-labelledby="basics-title" className={styles.group}>
        <h2 id="basics-title" className={styles.subtitle}>
          Basics
        </h2>
        <div className={styles.grid}>
          <Field
            id="recipe-name"
            label="Name"
            text
            initial={body.name}
            parse={(text) =>
              text.trim().length > 0 && text.length <= MAX_NAME_LENGTH
                ? { ok: true, value: text }
                : { ok: false, error: TEXT.nameError }
            }
            onStage={(name) => setBasic({ name }, "stage")}
            onCommit={(name) => setBasic({ name }, "now")}
          />
          <Select
            id="recipe-style"
            label="Style"
            value={body.styleId ?? ""}
            options={[
              { value: "", label: "Other" },
              ...styleOptions.map((style) => ({ value: style.id, label: style.name })),
              ...TYPICAL_STYLES.filter((typical) => !styleOptions.some((own) => own.name.toLowerCase() === typical.name.toLowerCase())).map(
                (typical) => ({ value: TYPICAL_PREFIX + typical.name, label: typical.name, group: TEXT.typicalStyles }),
              ),
            ]}
            onChange={actions.chooseStyle ?? ((styleId) => setBasic({ styleId: styleId || null }, "now"))}
          />
          {equipment.length > 0 && (
            <Select
              id="recipe-equipment"
              label="Equipment"
              value={body.equipmentProfileId ?? ""}
              options={[
                ...(body.equipmentProfileId === null ? [{ value: "", label: "Choose equipment" }] : []),
                ...equipment.map((profile) => ({ value: profile.id, label: profile.name })),
              ]}
              onChange={(equipmentProfileId) => setBasic({ equipmentProfileId: equipmentProfileId || null }, "now")}
            />
          )}
          <Field
            id={BATCH_INPUT_ID}
            label="Batch size"
            unit={LIMITS.batchSizeL.unit}
            initial={String(body.batchSizeL)}
            parse={(text) => parseLimited(text, "batchSizeL")}
            onStage={(batchSizeL) => {
              baseline.current ??= body.batchSizeL;
              setBasic({ batchSizeL }, "stage");
            }}
            onCommit={(batchSizeL) => {
              const base = baseline.current ?? body.batchSizeL;
              baseline.current = null;
              setScale(commitBatchSize(scale, base, batchSizeL, body, actions.edit));
            }}
          />
          {isQuestionOpen(scale, body) && (
            <BatchScaleQuestion
              from={scale.pending?.base}
              to={scale.pending?.size}
              onScale={() => setScale(scaleIngredients(scale, actions.edit, actions.scaled))}
              onKeep={() => setScale(keepAsIs(scale, actions.edit, focusBatchInput))}
            />
          )}
          <BatchScaleNote shown={isNoteShown(scale, body)} />
          <Field
            id="recipe-boil"
            label="Boil time"
            unit={LIMITS.boilTimeMin.unit}
            initial={String(body.boilTimeMin)}
            parse={(text) => parseLimited(text, "boilTimeMin")}
            onStage={(boilTimeMin) => setBasic({ boilTimeMin }, "stage")}
            onCommit={(boilTimeMin) => setBasic({ boilTimeMin }, "now")}
          />
        </div>
        {equipment.length === 0 && (
          <p className={styles.notice}>
            {TEXT.noEquipment} <Link href="/equipment">{TEXT.noEquipmentLink}</Link>
          </p>
        )}
      </section>

      <section aria-labelledby="numbers-title" className={styles.group}>
        <h2 id="numbers-title" className={styles.subtitle}>
          Numbers
        </h2>
        <dl className={styles.numbers}>
          {numberRows(numbers).map((row) => (
            <Row key={row.id} id={row.id} label={row.label} value={row.value} fit={row.fit ? fits?.[row.fit] : undefined} note={row.note}>
              {row.id === "fg" && attenuation && (
                <>
                  <dd className={styles.range} data-testid="attenuation">
                    {TEXT.attenuationLine(attenuation.effective, attenuation.yeast, attenuation.mashC)}
                  </dd>
                  {attenuation.hint && attenuation.mashC !== null && (
                    <dd className={styles.range} data-testid="attenuation-hint">
                      {TEXT.attenuationHint(attenuation.effective, attenuation.yeast, attenuation.mashC, FG_CENTRE_C)}
                    </dd>
                  )}
                </>
              )}
            </Row>
          ))}
        </dl>
        {!numbers && equipment.length > 0 && <p className={styles.help}>{TEXT.needMore}</p>}
        <WarningsList warnings={warnings} className={styles.warnings} titleClassName={styles.warningsTitle} />
        {numbers && (
          <button type="button" id={fitTargetButtonId} className={styles.secondary} onClick={() => actions.openFitTarget()}>
            {TEXT.fitTarget}
          </button>
        )}
        {numbers && props.targeting && (
          <FitTargetPanel
            body={body}
            equipment={equipment.find((profile) => profile.id === body.equipmentProfileId)?.body ?? null}
            onApply={actions.applyFitTarget}
            onCancel={actions.closeFitTarget}
          />
        )}
      </section>

      {props.lines ? (
        <>
          {ingredientSections}
          {processSections}
        </>
      ) : (
        <>
          {processSections}
          {ingredientSections}
        </>
      )}

      <FermentationSection body={body} edit={actions.edit} actions={actions.fermentation} menu={props.lines !== undefined} />

      <TasteSection body={body} edit={actions.edit} />
    </>
  );
}
