import { starters, type StarterHopUse } from "@krausenbrew/catalog";
import Link from "next/link";
import { notFound } from "next/navigation";
import { miscAmount } from "../../../lib/batch/format";
import { PRESET, PRESET_NAME } from "../../../lib/equipment/preset";
import { computeNumbers } from "../../../lib/recipe/calc";
import { NBSP } from "../../../lib/recipe/fields";
import { starterToBody } from "../../../lib/recipe/starter";
import { getUser } from "../../app-nav";
import { numberRows } from "../../recipes/[id]/number-rows";
import recipes from "../../recipes/recipes.module.css";
import styles from "../starters.module.css";
import { Process } from "./process";
import { LazyStartButton } from "./start-button-lazy";

const USE: Record<StarterHopUse, string> = { boil: "Boil", hopStand: "Whirlpool", dryHop: "Dry hop" };

export default async function StarterPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ start?: string | string[] }>;
}) {
  const { slug } = await params;
  const { start } = await searchParams;
  const starter = starters.find((item) => item.slug === slug);
  if (!starter) notFound();

  const user = await getUser();
  const body = starterToBody(starter);
  const rows = numberRows(computeNumbers(body, PRESET));

  return (
    <main className={styles.page}>
      <p className={styles.eyebrow}>
        <Link href="/starters">Starters</Link> · {starter.style}
      </p>
      <h1 className={styles.title}>{starter.name}</h1>
      <p className={styles.lede}>{starter.blurb}</p>
      <div className={styles.start}>
        {user ? (
          <LazyStartButton userId={user.id} starter={starter} autoStart={start === "1"} />
        ) : (
          <Link href={`/sign-in?next=${encodeURIComponent(`/starters/${starter.slug}?start=1`)}`} className={`${recipes.primary} ${styles.button}`}>
            Sign in to start from this
          </Link>
        )}
      </div>

      <section aria-labelledby="ingredients-title" className={styles.section}>
        <h2 id="ingredients-title" className={styles.subtitle}>
          Ingredients
        </h2>
        <h3 className={styles.group}>Fermentables</h3>
        <ul className={styles.lines}>
          {body.fermentables.map((line) => (
            <li key={line.id} className={styles.line}>
              <span>{line.name}</span>
              <span className={styles.amount}>{miscAmount(line.massKg, "kg")}</span>
            </li>
          ))}
        </ul>
        <h3 className={styles.group}>Hops</h3>
        <ul className={styles.lines}>
          {starter.hops.map((hop, index) => (
            <li key={body.hops[index].id} className={styles.line}>
              <span>
                <span>{body.hops[index].name}</span>{" "}
                <span className={styles.when}>
                  {hop.use === "dryHop" ? USE[hop.use] : `${USE[hop.use]} ${hop.timeMin}${NBSP}min`}
                </span>
              </span>
              <span className={styles.amount}>{miscAmount(hop.massG, "g")}</span>
            </li>
          ))}
        </ul>
        <h3 className={styles.group}>Yeast</h3>
        <ul className={styles.lines}>
          <li className={styles.line}>{body.yeasts[0].name}</li>
        </ul>
        <p className={styles.note}>Ingredient values are typical, not yet checked against a cited source.</p>
      </section>

      <section aria-labelledby="process-title" className={styles.section}>
        <h2 id="process-title" className={styles.subtitle}>
          Process
        </h2>
        <Process body={body} />
      </section>

      <section aria-labelledby="numbers-title" className={styles.section}>
        <h2 id="numbers-title" className={styles.subtitle}>
          Numbers
        </h2>
        <dl className={styles.numbers}>
          {rows.map((row) => (
            <div key={row.id}>
              <dt>{row.label}</dt>
              <dd data-testid={`number-${row.id}`}>{row.value ?? "–"}</dd>
            </div>
          ))}
        </dl>
        <p className={styles.note}>
          Numbers for a {body.batchSizeL}
          {NBSP}L batch on the {PRESET_NAME} preset. A recipe on your own equipment may differ.
        </p>
      </section>
    </main>
  );
}
