import { catalog, type IngredientType } from "@krausenbrew/catalog";
import Link from "next/link";
import pub from "../public-v2.module.css";
import styles from "../starters/starters.module.css";
import { isV2 } from "../ui-v2";
import v2Page from "../v2-page.module.css";
import own from "./ingredients.module.css";

const SECTIONS: { type: IngredientType; title: string }[] = [
  { type: "hop", title: "Hops" },
  { type: "fermentable", title: "Fermentables" },
  { type: "yeast", title: "Yeasts" },
];

export default async function IngredientsPage() {
  const v2 = await isV2();
  return (
    <main className={v2 ? `${v2Page.page} ${pub.page}` : styles.page}>
      <h1 className={styles.title}>Ingredients</h1>
      <p className={styles.lede}>The hops, malts and yeasts you can build a recipe from.</p>
      {SECTIONS.map(({ type, title }) => (
        <section key={type} aria-labelledby={`${type}-title`} className={styles.section}>
          <h2 id={`${type}-title`} className={styles.subtitle}>
            {title}
          </h2>
          <ul className={own.list}>
            {catalog.map((item) =>
              item.type === type ? (
                <li key={item.id} className={own.row}>
                  <Link href={`/ingredients/${item.type}/${item.id}`} className={styles.cardLink}>
                    {item.name}
                  </Link>
                  <span className={own.group}>
                    {item.type === "hop" ? item.purpose : item.type === "fermentable" ? item.category : item.kind}
                  </span>
                </li>
              ) : null,
            )}
          </ul>
        </section>
      ))}
    </main>
  );
}
