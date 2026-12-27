import { ENGINE_VERSION } from "@krausenbrew/brew-calc";
import { starters, type Starter } from "@krausenbrew/catalog";
import Link from "next/link";
import { displayName } from "../lib/account/display-name";
import { listRecentBatches } from "../lib/batch/repository";
import { pickBuildAround } from "../lib/home/build-around";
import { RECIPES_MATCHED, WATER_SNAPSHOTS_MATCHED } from "../lib/home/proof";
import { listOwn } from "../lib/library/repository";
import { NBSP } from "../lib/recipe/fields";
import { format, type FitKey } from "../lib/recipe/style-fit";
import { listEquipmentOrCreate, loadLatestRecipe } from "../lib/recipe/repository";
import { beerColour, starterAmounts, workbenchNumbers } from "../lib/recipe/workbench";
import { createClient } from "../lib/supabase/server";
import { getUser } from "./app-nav";
import { beerGround } from "./beer-ground";
import { Dashboard } from "./dashboard";
import { DashboardV2 } from "./dashboard-v2";
import { DataNote } from "./data-note";
import styles from "./home.module.css";
import nav from "./nav.module.css";
import pub from "./public-v2.module.css";
import { isV2 } from "./ui-v2";
import v2Page from "./v2-page.module.css";
import { Workbench } from "./workbench/workbench";

const GOLDEN_TESTS = "https://github.com/ilpo00/krausenbrew/tree/main/packages/brew-calc/test/golden";

const STATS: { key: FitKey; unit: string | null }[] = [
  { key: "og", unit: null },
  { key: "ibu", unit: "IBU" },
  { key: "abv", unit: "%" },
  { key: "ebc", unit: "EBC" },
];

const STEPS = [
  {
    title: "Type it in",
    text: "Malts, hops, yeast and mash from the video or page. OG, IBU, colour and volumes update as you go.",
    short: "Malts, hops, yeast and mash.",
  },
  {
    title: "Make it yours",
    text: "Swap a hop your shop is out of and see what it does to bitterness and style before you accept.",
    short: "Swap what your shop is out of.",
  },
  {
    title: "Brew it",
    text: '"Brew this" freezes the recipe into a batch with a shopping list and a step-by-step brew-day checklist.',
    short: "Shop, then follow the steps.",
  },
];

function StarterCard({ starter }: { starter: Starter }) {
  const numbers = workbenchNumbers(starter, starterAmounts(starter));
  return (
    <article className={styles.starter}>
      {numbers && <div className={styles.swatch} aria-hidden="true" style={{ background: beerColour(numbers.srm) }} />}
      <p className={styles.style}>{starter.style}</p>
      <h3>
        <Link href={`/starters/${starter.slug}`}>{starter.name}</Link>
      </h3>
      <p className={styles.blurb}>{starter.blurb}</p>
      {numbers && (
        <p className={styles.stats}>
          {STATS.map(({ key, unit }) => (
            <span key={key}>
              {unit ? `${format(key, numbers[key])}${NBSP}${unit}` : `OG${NBSP}${format(key, numbers[key])}`}
            </span>
          ))}
        </p>
      )}
    </article>
  );
}

function StarterTile({ starter }: { starter: Starter }) {
  const numbers = workbenchNumbers(starter, starterAmounts(starter));
  return (
    <li>
      <Link href={`/starters/${starter.slug}`} className={pub.tile} {...beerGround(numbers?.ebc ?? null)}>
        <b>{starter.name}</b>
        <span>{starter.style}</span>
      </Link>
    </li>
  );
}

export default async function Home() {
  const user = await getUser();
  const supabase = user && (await createClient());
  if (user && supabase) {
    const View = (await isV2()) ? DashboardV2 : Dashboard;
    const [recipe, equipment, library, batches] = await Promise.all([
      loadLatestRecipe(supabase),
      listEquipmentOrCreate(supabase),
      listOwn(supabase),
      listRecentBatches(supabase),
    ]);
    return (
      <main data-engine-version={ENGINE_VERSION}>
        <View
          userId={user.id}
          name={displayName(user.user_metadata)}
          recipe={recipe}
          equipment={equipment}
          library={library}
          batches={batches}
          pick={pickBuildAround(new Date())}
        />
      </main>
    );
  }
  const v2 = await isV2();
  const v1 = (className: string) => (v2 ? undefined : className);
  return (
    <main className={v2 ? `${v2Page.page} ${pub.page} ${pub.home}` : undefined} data-engine-version={ENGINE_VERSION}>
      <section className={v1(styles.hero)}>
        <div className={v1(`${styles.wrap} ${styles.heroGrid}`)}>
          <div>
            {!v2 && <p className={styles.eyebrow}>Free homebrew recipe tool</p>}
            <h1 className={v1(styles.display)}>Turn a recipe you found into a brew day on your system.</h1>
            <p className={v2 ? pub.lede : styles.lede}>
              {v2 ? (
                <>
                  Type it in once and Krausenbrew scales it to your equipment, swaps what your shop doesn&apos;t stock and
                  builds your water.
                </>
              ) : (
                <>
                  Type it in once. Krausenbrew scales it to your equipment, swaps what your shop doesn&apos;t stock and
                  builds your water, with every number worked out as you type. Then brew it from a clear checklist.
                </>
              )}
            </p>
            <p className={styles.actions}>
              <Link href="/sign-in" className={nav.primary}>
                Sign in
              </Link>
            </p>
            {!v2 && <p className={styles.hint}>Drag a slider to test the real calculator.</p>}
          </div>
          <Workbench starter={starters[0]} v2={v2} />
        </div>
      </section>
      <section className={v1(styles.proof)} aria-labelledby="proof-title">
        <div className={v1(styles.wrap)}>
          <h2 id="proof-title" className={v1(styles.heading)}>
            Why trust the numbers
          </h2>
          <ul className={v2 ? pub.proof : styles.proofList}>
            <li>
              <b>{`${RECIPES_MATCHED} / ${RECIPES_MATCHED}`}</b>
              <p>
                real recipes match an established brewing calculator on OG, IBU, colour and volumes.{" "}
                <a href={GOLDEN_TESTS}>The tests are public.</a>
              </p>
            </li>
            <li>
              <b>{`${WATER_SNAPSHOTS_MATCHED} / ${WATER_SNAPSHOTS_MATCHED}`}</b>
              <p>water snapshots match on salts and ions.</p>
            </li>
          </ul>
        </div>
      </section>
      <section id="how" className={v1(styles.section)} aria-labelledby="how-title">
        <div className={v1(styles.wrap)}>
          <h2 id="how-title" className={v1(styles.heading)}>
            From a video to a brew day
          </h2>
          <ol className={v2 ? pub.steps : styles.steps}>
            {STEPS.map(({ title, text, short }) => (
              <li key={title}>
                <h3>{title}</h3>
                <p>{v2 ? short : text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>
      <section className={v1(`${styles.section} ${styles.sunk}`)} aria-labelledby="starters-title">
        <div className={v1(styles.wrap)}>
          {!v2 && <p className={styles.eyebrow}>Need an idea?</p>}
          <h2 id="starters-title" className={v1(styles.heading)}>
            Starter recipes
          </h2>
          {v2 ? (
            <>
              <ul className={pub.tiles}>
                {starters.map((starter) => (
                  <StarterTile key={starter.slug} starter={starter} />
                ))}
              </ul>
              <DataNote />
            </>
          ) : (
            <>
              <div className={styles.starters}>
                {starters.map((starter) => (
                  <StarterCard key={starter.slug} starter={starter} />
                ))}
              </div>
              <p className={styles.note}>
                These are starting points, not award recipes. Ingredient values are typical, not yet checked against a
                cited source.
              </p>
            </>
          )}
        </div>
      </section>
    </main>
  );
}
