import Link from "next/link";
import type { RecentBatches } from "../lib/batch/repository";
import type { BuildAround } from "../lib/home/build-around";
import { lovibondToEbc, oneDecimal } from "../lib/library/colour";
import type { OwnLibrary } from "../lib/library/repository";
import { computeNumbers } from "../lib/recipe/calc";
import type { EquipmentOption, LatestRecipe } from "../lib/recipe/repository";
import { format } from "../lib/recipe/style-fit";
import { litres, withUnit } from "./recipes/[id]/messages";
import { NewRecipeButton } from "./recipes/new-recipe-button";
import styles from "./dashboard.module.css";

export type DashboardProps = {
  userId: string;
  recipe: LatestRecipe;
  equipment: EquipmentOption[] | null;
  library: OwnLibrary | null;
  batches: RecentBatches | null;
  pick: BuildAround;
};

const formatBrewDate = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });

function Continue({ userId, recipe, equipment, library }: Omit<DashboardProps, "batches" | "pick">) {
  if (recipe.status === "none") {
    return (
      <section className={styles.panel} aria-labelledby="continue-title">
        <h2 id="continue-title" className={styles.title}>
          Start your first recipe
        </h2>
        <p className={styles.text}>Start from a blank recipe, or type in one you found.</p>
        <NewRecipeButton userId={userId} />
        <p className={styles.links}>
          <Link href="/starters" className={styles.link}>
            Browse starter recipes
          </Link>
        </p>
      </section>
    );
  }
  if (recipe.status === "failed" || !equipment || !library) {
    return (
      <section className={styles.panel} aria-labelledby="continue-title">
        <h2 id="continue-title" className={styles.title}>
          Continue
        </h2>
        <p role="alert" className={styles.text}>
          Couldn&apos;t load your recipe. Reload the page to try again.
        </p>
      </section>
    );
  }
  const styleName = library.styles.find((style) => style.id === recipe.styleId)?.name ?? "No style";
  const numbers = computeNumbers(recipe.body, equipment.find((profile) => profile.id === recipe.body.equipmentProfileId)?.body ?? null);
  return (
    <section className={styles.panel} aria-labelledby="continue-title">
      <h2 id="continue-title" className={styles.title}>
        Continue
      </h2>
      <h3 className={styles.name}>{recipe.name}</h3>
      <p className={styles.meta}>{styleName}</p>
      {numbers ? (
        <dl className={styles.strip}>
          {[
            ["OG", format("og", numbers.og)],
            ["FG", format("fg", numbers.fg)],
            ["ABV", withUnit(format("abv", numbers.abv), "%")],
            ["IBU", withUnit(format("ibu", numbers.ibu), "IBU")],
            ["Colour", withUnit(format("ebc", numbers.ebc), "EBC")],
            ["Pre-boil", litres(numbers.preBoilL)],
            ["Post-boil", litres(numbers.postBoilL)],
          ].map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className={styles.text}>Open the recipe to see its numbers.</p>
      )}
      <p className={styles.links}>
        <Link href={`/recipes/${recipe.id}`} className={styles.link}>
          Open recipe
        </Link>
        <Link href="/recipes" className={styles.link}>
          All recipes
        </Link>
      </p>
    </section>
  );
}

function Batches({ batches }: { batches: RecentBatches | null }) {
  return (
    <section className={styles.panel} aria-labelledby="batches-title">
      <h2 id="batches-title" className={styles.title}>
        Batches
      </h2>
      {batches === null ? (
        <p role="alert" className={styles.text}>
          Couldn&apos;t load your batches. Reload the page to try again.
        </p>
      ) : batches.batches.length === 0 ? (
        <p className={styles.text}>No batches yet. Open a recipe and choose Brew this.</p>
      ) : (
        <ul className={styles.list}>
          {batches.batches.slice(0, 3).map((batch) => (
            <li key={batch.id} className={styles.item}>
              <h3 className={styles.name}>{batch.body.recipe_snapshot.recipe.name}</h3>
              <dl className={styles.strip}>
                <div>
                  <dt>Brew date</dt>
                  <dd>
                    {batch.brewDate ? (
                      <time dateTime={batch.brewDate}>{formatBrewDate.format(new Date(`${batch.brewDate}T00:00:00Z`))}</time>
                    ) : (
                      "No brew date"
                    )}
                  </dd>
                </div>
                <div>
                  <dt>Expected OG</dt>
                  <dd>{format("og", batch.body.calc_snapshot.numbers.og)}</dd>
                </div>
                {batches.readingsLoaded && (
                  <div>
                    <dt>Latest gravity</dt>
                    <dd>{batch.latestGravity === null ? "No readings yet" : format("og", batch.latestGravity)}</dd>
                  </div>
                )}
              </dl>
              <p className={styles.links}>
                <Link href={`/batches/${batch.id}`} className={styles.link}>
                  Batch log
                </Link>
                <Link href={`/batches/${batch.id}/brew-day`} className={styles.link}>
                  Brew day
                </Link>
                <Link href={`/batches/${batch.id}/shopping-list`} className={styles.link}>
                  Shopping list
                </Link>
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function BuildAroundPanel({ pick }: { pick: BuildAround }) {
  const hop = pick.type === "hop";
  return (
    <section className={styles.panel} aria-labelledby="build-around-title">
      <h2 id="build-around-title" className={styles.title}>
        Build around
      </h2>
      <h3 className={styles.name}>{pick.name}</h3>
      <p className={styles.meta}>{hop ? "Hop" : "Malt"}</p>
      <p className={styles.text}>{pick.description}</p>
      <dl className={styles.strip}>
        <div>
          <dt>{hop ? "Alpha acid" : "Colour"}</dt>
          <dd>{hop ? withUnit(oneDecimal(pick.alphaAcidPercent), "%") : withUnit(oneDecimal(lovibondToEbc(pick.colourLovibond)), "EBC")}</dd>
        </div>
      </dl>
      {!pick.verified && <p className={styles.meta}>Typical value, not yet checked against a cited source.</p>}
      <p className={styles.links}>
        <Link href="/recipes" className={styles.link}>
          Start a recipe with {pick.name}
        </Link>
      </p>
    </section>
  );
}

export function Dashboard(props: DashboardProps) {
  const showBatches = props.recipe.status !== "none" || props.batches === null || props.batches.batches.length > 0;
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.heading}>Welcome back</h1>
        <NewRecipeButton userId={props.userId} />
      </header>
      <div className={styles.panels}>
        <Continue userId={props.userId} recipe={props.recipe} equipment={props.equipment} library={props.library} />
        {showBatches && <Batches batches={props.batches} />}
        <BuildAroundPanel pick={props.pick} />
      </div>
    </div>
  );
}
