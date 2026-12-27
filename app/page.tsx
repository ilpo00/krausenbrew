import { ENGINE_VERSION } from "@krausenbrew/brew-calc";
import { starters, type Starter } from "@krausenbrew/catalog";
import Link from "next/link";
import { cookies } from "next/headers";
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
import { parseUi, UI_COOKIE } from "../lib/ui-version";
import { getUser } from "./app-nav";
import { Dashboard } from "./dashboard";
import { DashboardV2 } from "./dashboard-v2";
import styles from "./home.module.css";
import nav from "./nav.module.css";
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
  },
  {
    title: "Make it yours",
    text: "Swap a hop your shop is out of and see what it does to bitterness and style before you accept.",
  },
  {
    title: "Brew it",
    text: '"Brew this" freezes the recipe into a batch with a shopping list and a step-by-step brew-day checklist.',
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

export default async function Home() {
  const user = await getUser();
  const supabase = user && (await createClient());
  if (user && supabase) {
    const View = parseUi((await cookies()).get(UI_COOKIE)?.value) === "2" ? DashboardV2 : Dashboard;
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
  return (
    <main data-engine-version={ENGINE_VERSION}>
      <section className={styles.hero}>
        <div className={`${styles.wrap} ${styles.heroGrid}`}>
          <div>
            <p className={styles.eyebrow}>Free homebrew recipe tool</p>
            <h1 className={styles.display}>Turn a recipe you found into a brew day on your system.</h1>
            <p className={styles.lede}>
              Type it in once. Krausenbrew scales it to your equipment, swaps what your shop doesn&apos;t stock and
              builds your water, with every number worked out as you type. Then brew it from a clear checklist.
            </p>
            <p className={styles.actions}>
              <Link href="/sign-in" className={nav.primary}>
                Sign in
              </Link>
            </p>
            <p className={styles.hint}>Drag a slider to test the real calculator.</p>
          </div>
          <Workbench starter={starters[0]} />
        </div>
      </section>
      <section className={styles.proof} aria-labelledby="proof-title">
        <div className={styles.wrap}>
          <h2 id="proof-title" className={styles.heading}>
            Why trust the numbers
          </h2>
          <ul className={styles.proofList}>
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
      <section id="how" className={styles.section} aria-labelledby="how-title">
        <div className={styles.wrap}>
          <h2 id="how-title" className={styles.heading}>
            From a video to a brew day
          </h2>
          <ol className={styles.steps}>
            {STEPS.map(({ title, text }) => (
              <li key={title}>
                <h3>{title}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>
      <section className={`${styles.section} ${styles.sunk}`} aria-labelledby="starters-title">
        <div className={styles.wrap}>
          <p className={styles.eyebrow}>Need an idea?</p>
          <h2 id="starters-title" className={styles.heading}>
            Starter recipes
          </h2>
          <div className={styles.starters}>
            {starters.map((starter) => (
              <StarterCard key={starter.slug} starter={starter} />
            ))}
          </div>
          <p className={styles.note}>
            These are starting points, not award recipes. Ingredient values are typical, not yet checked against a cited
            source.
          </p>
        </div>
      </section>
    </main>
  );
}
