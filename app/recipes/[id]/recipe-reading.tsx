import Link from "next/link";
import type { CSSProperties, ReactNode, Ref } from "react";
import { FG_CENTRE_C, ebcToSrm } from "@krausenbrew/brew-calc";
import { waterPresetById } from "@krausenbrew/catalog";
import { hopAmount, kgAmount, kgNumber, miscAmount, yeastAmount } from "../../../lib/batch/format";
import {
  SALTS,
  SALT_LABEL,
  TASTE_KEYS,
  TASTE_MAX,
  withFermentationSteps,
  withMashSteps,
  withMisc,
  type HopLine,
  type MashStepLine,
  type MiscLine,
  type RecipeBody,
} from "../../../lib/recipe/body";
import { attenuationInfo, type Numbers } from "../../../lib/recipe/calc";
import { dryHopSummary } from "../../../lib/recipe/dry-hop-summary";
import { fermentationDays } from "../../../lib/recipe/fermentation";
import { NBSP } from "../../../lib/recipe/fields";
import type { EquipmentOption } from "../../../lib/recipe/repository";
import { format, styleFits, type StyleOption } from "../../../lib/recipe/style-fit";
import { TASTE_LABELS } from "../../../lib/recipe/taste";
import { computeWater, type WaterProfileOption } from "../../../lib/recipe/water";
import { beerColour, beerTone } from "../../../lib/recipe/workbench";
import { toDisplay } from "../../../lib/library/body";
import { DRY_HOP_GUIDANCE_LABEL } from "../../../lib/recipe-gen/dry-hop";
import { CLONE_WARNING } from "../create/messages";
import { stepName } from "./mash-section";
import { TEXT, withUnit } from "./messages";
import { STAGE_LABEL } from "./misc-section";
import { numberRows } from "./number-rows";
import { WarningsList } from "./warnings-list";
import { recipeWarnings } from "../../../lib/recipe/warnings";
import { USE_LABEL, dryHopText, fermentableFacts } from "./recipe-view";
import { useBrew, type BrewInput, type BrewRun } from "./use-brew";
import { ResultTables, STAGES } from "./water-section";
import styles from "./recipe-reading.module.css";

export const EDIT_BUTTON_ID = "recipe-edit";

const LONG_NAME = 30;

type Props = {
  body: RecipeBody;
  numbers: Numbers | null;
  styleOptions: StyleOption[];
  equipment: EquipmentOption[];
  waterProfiles: WaterProfileOption[];
  readOnly: boolean;
  headingRef: Ref<HTMLHeadingElement>;
  notices: ReactNode;
  run: BrewRun;
  onEdit: () => void;
};

const TILES = Array.from({ length: 8 }, (_, index) => index);
const wave = (y: number, scallops: string) => `M-20 ${y} ${scallops.repeat(TILES.length)}V-1H-20Z`;
const FOAM_BACK = wave(
  40,
  "q29.9 20.3 59.8 0q55.2 37.5 110.4 0q25.3 17.2 50.6 0q40.25 27.4 80.5 0q33.35 22.7 66.7 0q36.8 25 73.6 0",
);
const FOAM_FRONT = wave(24, "q32 21.8 64 0q20 13.6 40 0q41 27.9 82 0q26 17.7 52 0q48 32.6 96 0q22 15 44 0q35 23.8 70 0");
const BUBBLES = TILES.flatMap((tile) =>
  [
    [58, 66, 4],
    [74, 60, 2.5],
    [236, 68, 3],
    [318, 64, 5],
    [334, 71, 2.5],
  ].map(([x, y, r]) => `M${x + tile * 448 - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`),
).join("");

function FoamEdge() {
  return (
    <svg className={styles.foamEdge} width="100%" height="76" aria-hidden="true" data-testid="foam-edge">
      <path className={styles.foamBack} d={FOAM_BACK} />
      <path d={FOAM_FRONT} />
      <path className={styles.foamBack} d={BUBBLES} />
    </svg>
  );
}

const bindUnits = (text: string) => text.replace(/ (?=[%°])/g, NBSP);

function hopUse({ use, timeMin }: HopLine): string {
  const timed = use === "boil" || use === "hopStand";
  return timed ? `${USE_LABEL[use]} ${withUnit(timeMin, "min")}` : USE_LABEL[use];
}

function miscUse({ stage, timeMin }: MiscLine): string {
  return timeMin === null ? STAGE_LABEL[stage] : `${STAGE_LABEL[stage]} ${withUnit(timeMin, "min")}`;
}

const mashTemperature = (step: MashStepLine) => withUnit(step.temperatureC, "°C");
const days = (count: number) => withUnit(count, count === 1 ? "day" : "days");

type AmountLine = { id: string; amount: string; name: string; details?: string[] };

function Amounts({ title, lines }: { title: string; lines: AmountLine[] }) {
  if (lines.length === 0) return null;
  return (
    <>
      <h2 className={styles.group}>{title}</h2>
      <ul>
        {lines.map((line) => (
          <li key={line.id} className={styles.line}>
            <span className={styles.amount}>{line.amount}</span>{" "}
            <span className={styles.name}>
              {line.name}
              {line.details?.map((detail, index) => (
                <small key={index}> {detail}</small>
              ))}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

function Disclosure({ title, answer, children }: { title: string; answer?: string | null; children: ReactNode }) {
  return (
    <details className={styles.row}>
      <summary>
        {title}{" "}
        <svg className={styles.chevron} viewBox="0 0 14 14" aria-hidden="true">
          <path d="M2 5l5 5 5-5" />
        </svg>
        {answer && <span className={styles.answer}>{answer}</span>}
      </summary>
      <div className={styles.opened}>{children}</div>
    </details>
  );
}

function Fact({ label, value, testId, children }: { label: string; value: string; testId?: string; children?: ReactNode }) {
  return (
    <div className={styles.fact}>
      <dt>{label}</dt>
      <dd data-testid={testId}>{value}</dd>
      {children}
    </div>
  );
}

function WaterRow({ body, numbers, waterProfiles }: Pick<Props, "body" | "numbers" | "waterProfiles">) {
  const { water } = body;
  const outcome = computeWater(body, waterProfiles, numbers);
  const own = (id: string | null) => waterProfiles.find((profile) => profile.id === id)?.name;
  const preset = waterPresetById(water.targetProfileId);
  const source = own(water.sourceProfileId);
  const target = own(water.targetProfileId) ?? preset?.name;
  const volume = (id: string) => numberRows(numbers).find((row) => row.id === id)?.value ?? "";
  const answer = numbers && (Number(numbers.spargeL.toFixed(1)) === 0 ? volume("mash") : `${volume("mash")} + ${volume("sparge")}`);
  return (
    <Disclosure title="Water" answer={answer}>
      <dl className={styles.facts}>
        {numbers && STAGES.map(({ stage, title }) => <Fact key={stage} label={title} value={volume(stage)} />)}
        {source && <Fact label="Source water" value={source} />}
        {target && <Fact label="Target water" value={target} />}
        {STAGES.flatMap(({ stage, title, salts }) =>
          SALTS.filter((salt) => water[salts][salt] > 0).map((salt) => (
            <Fact key={`${stage}-${salt}`} label={`${SALT_LABEL[salt]}, ${title.toLowerCase()}`} value={withUnit(water[salts][salt], "g")} />
          )),
        )}
      </dl>
      {preset && <p>{TEXT.waterPresetNote}</p>}
      {outcome ? (
        <div className={styles.panel} data-testid="water-panel">
          <ResultTables outcome={outcome} />
        </div>
      ) : (
        <p>{source ? TEXT.waterNeedMore : TEXT.waterNoSource}</p>
      )}
    </Disclosure>
  );
}

function MashRow({ body }: { body: RecipeBody }) {
  const steps = withMashSteps(body).mashSteps;
  return (
    <Disclosure title="Mash" answer={steps.length === 1 ? mashTemperature(steps[0]) : withUnit(steps.length, "steps")}>
      <dl className={styles.facts}>
        {steps.map((step, index) => (
          <Fact
            key={step.id}
            label={stepName(index)}
            value={step.timeMin === null ? mashTemperature(step) : `${mashTemperature(step)}, ${withUnit(step.timeMin, "min")}`}
          />
        ))}
      </dl>
    </Disclosure>
  );
}

function FermentationRow({ body }: { body: RecipeBody }) {
  const steps = withFermentationSteps(body).fermentationSteps;
  return (
    <Disclosure title={TEXT.fermentationTitle} answer={steps.length === 0 ? "Not set" : days(fermentationDays(body))}>
      {steps.length === 0 ? (
        <p>{TEXT.fermentationEmpty}</p>
      ) : (
        <dl className={styles.facts}>
          {steps.map((step) => (
            <Fact key={step.id} label={step.name} value={`${withUnit(step.temperatureC, "°C")}, ${days(step.days)}`} />
          ))}
        </dl>
      )}
    </Disclosure>
  );
}

function NumbersRow({ body, numbers, styleOptions, equipment }: Pick<Props, "body" | "numbers" | "styleOptions" | "equipment">) {
  const style = styleOptions.find((option) => option.id === body.styleId);
  const fits = styleFits(numbers, style?.body);
  const attenuation = attenuationInfo(body, equipment.find((profile) => profile.id === body.equipmentProfileId)?.body ?? null);
  const dryHop = dryHopSummary(body.hops, body.batchSizeL, style?.name);
  const ingredients = [
    ...body.fermentables.map((line) => ({ line, facts: fermentableFacts(line).join(", ") })),
    ...body.hops.map((line) => ({ line, facts: `Alpha acid ${withUnit(line.alphaAcidPercent.toFixed(1), "%")}` })),
    ...body.yeasts.map((line) => ({ line, facts: `Attenuation ${withUnit(toDisplay("attenuation", line.attenuation), "%")}` })),
  ];
  const tastes = TASTE_KEYS.filter((key) => body.taste?.[key] !== undefined);
  return (
    <Disclosure title="All the numbers">
      {!numbers &&
        (equipment.length === 0 ? (
          <p>
            {TEXT.noEquipment}{" "}
            <Link href="/equipment" className={styles.link}>
              {TEXT.noEquipmentLink}
            </Link>
          </p>
        ) : (
          <p>{TEXT.needMore}</p>
        ))}
      <dl className={styles.facts}>
        {numbers &&
          numberRows(numbers).map((row) => {
            const fit = row.fit ? fits?.[row.fit] : undefined;
            return (
              <Fact key={row.id} label={row.label} value={row.value ?? ""} testId={`number-${row.id}`}>
                {row.note && <dd className={styles.note}>{row.note}</dd>}
                {row.id === "fg" && attenuation && (
                  <>
                    <dd className={styles.note} data-testid="attenuation">
                      {bindUnits(TEXT.attenuationLine(attenuation.effective, attenuation.yeast, attenuation.mashC))}
                    </dd>
                    {attenuation.hint && attenuation.mashC !== null && (
                      <dd className={styles.note} data-testid="attenuation-hint">
                        {bindUnits(TEXT.attenuationHint(attenuation.effective, attenuation.yeast, attenuation.mashC, FG_CENTRE_C))}
                      </dd>
                    )}
                  </>
                )}
                {fit && (
                  <dd className={styles.note} data-testid={`range-${row.id}`}>
                    Style {fit.range}
                    {fit.verdict && <strong> {fit.verdict === "above" ? TEXT.aboveStyle : TEXT.belowStyle}</strong>}
                  </dd>
                )}
              </Fact>
            );
          })}
        <Fact label="Boil time" value={withUnit(body.boilTimeMin, "min")} />
      </dl>
      {dryHop && <p>{dryHopText(dryHop, body.batchSizeL)}</p>}
      {dryHop?.range && <p>{DRY_HOP_GUIDANCE_LABEL}</p>}
      {ingredients.length > 0 && (
        <>
          <h3>Ingredients</h3>
          <ul className={styles.ingredients}>
            {ingredients.map(({ line, facts }) => (
              <li key={line.id}>
                <strong>{line.name}</strong> <span>{line.verified === false ? `${facts}, unverified` : facts}</span>
              </li>
            ))}
          </ul>
          {ingredients.some(({ line }) => line.verified === false) && <p>{TEXT.unverifiedHelp}</p>}
        </>
      )}
      {tastes.length > 0 && (
        <>
          <h3>{TEXT.tasteTitle}</h3>
          <dl className={styles.facts}>
            {tastes.map((key) => (
              <Fact key={key} label={TASTE_LABELS[key]} value={`${body.taste?.[key]} of ${TASTE_MAX}`} />
            ))}
          </dl>
        </>
      )}
    </Disclosure>
  );
}

export function BrewArea(props: BrewInput) {
  const { start, notice, label, disabled, reason, failure } = useBrew(props);
  return (
    <div className={styles.brewArea}>
      <button
        type="button"
        className={styles.brew}
        aria-disabled={disabled ? true : undefined}
        aria-describedby={reason ? "brew-reason" : undefined}
        onClick={start}
      >
        {label}
      </button>
      {reason && <p id="brew-reason">{reason}</p>}
      {failure && (
        <p ref={notice} tabIndex={-1} role="alert">
          {failure}
        </p>
      )}
    </div>
  );
}

export function RecipeReading({ body, numbers, styleOptions, equipment, waterProfiles, readOnly, headingRef, notices, run, onEdit }: Props) {
  const { fermentables, hops, yeasts } = body;
  const srm = numbers && ebcToSrm(numbers.ebc);
  const size = withUnit(kgNumber(body.batchSizeL), "L");
  return (
    <div className={styles.reading}>
      <div className={styles.foam}>
        <div className={styles.column}>
          <div className={styles.bar} data-v2-row="">
            <Link href="/recipes">{TEXT.recipesLink}</Link>
            <button type="button" id={EDIT_BUTTON_ID} onClick={onEdit}>
              {TEXT.edit}
            </button>
          </div>
          <h1 ref={headingRef} tabIndex={-1} className={body.name.length > LONG_NAME ? `${styles.title} ${styles.long}` : styles.title}>
            {body.name}
          </h1>
          <p className={styles.gist}>{numbers ? `${size} at ${withUnit(format("abv", numbers.abv), "%")}` : size}</p>
          <div className={styles.notices}>{notices}</div>
        </div>
      </div>
      <div
        className={styles.beer}
        data-testid="recipe-ground"
        data-beer={srm === null ? undefined : beerTone(srm)}
        style={srm === null ? undefined : ({ "--v2-beer": beerColour(srm) } as CSSProperties)}
      >
        {srm !== null && <FoamEdge />}
        <div className={`${styles.column} ${styles.content}`}>
          {fermentables.length + hops.length + yeasts.length === 0 && <p>{TEXT.readingEmpty}</p>}
          <Amounts
            title="Malt"
            lines={fermentables.map((line) => ({
              id: line.id,
              amount: kgAmount(line.massKg),
              name: line.name,
              details: line.use === "mash" ? [] : [USE_LABEL[line.use]],
            }))}
          />
          <Amounts
            title="Hops"
            lines={hops.map((line) => ({ id: line.id, amount: hopAmount(line.massG), name: line.name, details: [hopUse(line)] }))}
          />
          <Amounts title="Yeast" lines={yeasts.map((line) => ({ id: line.id, amount: yeastAmount(1), name: line.name }))} />
          <Amounts
            title={TEXT.miscTitle}
            lines={withMisc(body).misc.map((line) => ({
              id: line.id,
              amount: miscAmount(line.amount, line.unit),
              name: line.name,
              details: line.notes.trim() === "" ? [miscUse(line)] : [miscUse(line), line.notes],
            }))}
          />
          {body.clone === true && (
            <div className={styles.clone}>
              <p>{CLONE_WARNING}</p>
              {body.cloneOf && <p>{`Clone of ${body.cloneOf}`}</p>}
            </div>
          )}
          <div className={styles.rows}>
            <WaterRow body={body} numbers={numbers} waterProfiles={waterProfiles} />
            <MashRow body={body} />
            <FermentationRow body={body} />
            <NumbersRow body={body} numbers={numbers} styleOptions={styleOptions} equipment={equipment} />
          </div>
          {body.notes !== undefined && body.notes.trim() !== "" && (
            <>
              <h2 className={styles.group}>Notes</h2>
              <p className={styles.notes}>{body.notes}</p>
            </>
          )}
          <WarningsList
            warnings={recipeWarnings(body, equipment.find((profile) => profile.id === body.equipmentProfileId)?.body ?? null, numbers)}
            className={styles.warnings}
          />
          <BrewArea canBrew={numbers !== null} readOnly={readOnly} run={run} />
        </div>
      </div>
    </div>
  );
}
