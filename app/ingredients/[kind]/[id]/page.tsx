import { catalog, starters, type CatalogHop, type CatalogItem, type IngredientType, type Starter } from "@krausenbrew/catalog";
import Link from "next/link";
import { notFound } from "next/navigation";
import { lovibondToEbc, oneDecimal, round } from "../../../../lib/library/colour";
import { getUser } from "../../../app-nav";
import { withUnit } from "../../../library/messages";
import recipes from "../../../recipes/recipes.module.css";
import styles from "../../../starters/starters.module.css";
import own from "../../ingredients.module.css";
import { LazyStartIngredientButton } from "./start-button-lazy";

const KIND: Record<IngredientType, string> = { hop: "Hop", fermentable: "Fermentable", yeast: "Yeast" };
const SOURCES = "https://github.com/ilpo00/krausenbrew/blob/main/docs/phase-2/ingredient-data-sources.md#8-bundled-datasets";

const percent = (value: number) => withUnit(round(value * 100, 1), "%");

function alphaAcid(item: CatalogHop): string {
  const alpha = withUnit(String(item.alphaAcidPercent), "%");
  if (item.alphaMinPercent === item.alphaAcidPercent && item.alphaMaxPercent === item.alphaAcidPercent) return alpha;
  return `${alpha} (range ${withUnit(String(item.alphaMinPercent), "%")}–${withUnit(String(item.alphaMaxPercent), "%")})`;
}

function values(item: CatalogItem): [key: string, label: string, value: string][] {
  if (item.type === "hop") {
    return [
      ["purpose", "Purpose", item.purpose],
      ["alphaAcidPercent", "Alpha acid", alphaAcid(item)],
    ];
  }
  if (item.type === "fermentable") {
    return [
      ["category", "Category", item.category],
      ["potentialPpg", "Extract potential (PPG)", String(item.potentialPpg)],
      [
        "colourLovibond",
        "Colour",
        `${withUnit(oneDecimal(lovibondToEbc(item.colourLovibond)), "EBC")} (${withUnit(String(item.colourLovibond), "°L")})`,
      ],
      ["fermentable", "Fermentable", item.fermentable ? "Yes" : "No"],
    ];
  }
  return [
    ["kind", "Kind", item.kind],
    ["form", "Form", item.form],
    ["attenuation", "Apparent attenuation", percent(item.attenuation)],
    ["attenuationMin", "Attenuation low", percent(item.attenuationMin)],
    ["attenuationMax", "Attenuation high", percent(item.attenuationMax)],
  ];
}

function uses(starter: Starter, item: CatalogItem): boolean {
  if (item.type === "hop") return starter.hops.some((line) => line.id === item.id);
  if (item.type === "fermentable") return starter.fermentables.some((line) => line.id === item.id);
  return starter.yeast === item.id;
}

export default async function IngredientPage({
  params,
  searchParams,
}: {
  params: Promise<{ kind: string; id: string }>;
  searchParams: Promise<{ start?: string | string[] }>;
}) {
  const { kind, id } = await params;
  const { start } = await searchParams;
  const item = catalog.find((entry) => entry.type === kind && entry.id === id);
  if (!item) notFound();

  const user = await getUser();
  const path = `/ingredients/${item.type}/${item.id}`;
  const using = starters.filter((starter) => uses(starter, item));

  return (
    <main className={styles.page}>
      <p className={styles.eyebrow}>
        <Link href="/ingredients">Ingredients</Link> · {KIND[item.type]}
      </p>
      <h1 className={styles.title}>{item.name}</h1>
      <p className={styles.lede}>{item.description}</p>
      <div className={styles.start}>
        {user ? (
          <LazyStartIngredientButton userId={user.id} item={item} autoStart={start === "1"} />
        ) : (
          <Link href={`/sign-in?next=${encodeURIComponent(`${path}?start=1`)}`} className={`${recipes.primary} ${styles.button}`}>
            Sign in to start a recipe
          </Link>
        )}
      </div>

      <section aria-labelledby="values-title" className={styles.section}>
        <h2 id="values-title" className={styles.subtitle}>
          Typical values
        </h2>
        <dl className={own.values}>
          {values(item).map(([key, label, value]) => (
            <div key={key}>
              <dt>{label}</dt>
              <dd data-testid={`value-${key}`}>{value}</dd>
            </div>
          ))}
        </dl>
        <p className={`${styles.note} ${own.note}`}>
          Typical values, not yet checked against a cited source. <a href={SOURCES}>Where these values come from</a>
        </p>
      </section>

      <section aria-labelledby="starters-title" className={styles.section}>
        <h2 id="starters-title" className={styles.subtitle}>
          Starters that use it
        </h2>
        {using.length === 0 ? (
          <p className={styles.note}>No starter uses this yet.</p>
        ) : (
          <ul className={own.list}>
            {using.map((starter) => (
              <li key={starter.slug} className={own.row}>
                <Link href={`/starters/${starter.slug}`} className={styles.cardLink}>
                  {starter.name}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
