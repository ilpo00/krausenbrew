import Link from "next/link";
import { STATUS_LABELS } from "../lib/batch/body";
import { generateSteps } from "../lib/batch/brew-day";
import { stepCopy } from "../lib/batch/brew-day-copy";
import type { RecentBatches } from "../lib/batch/repository";
import { beerGround } from "./beer-ground";
import { Batches, BuildAroundPanel, Continue, showsBatches, type DashboardProps } from "./dashboard";
import { LazyNewRecipeButton } from "./dashboard-lazy";
import panels from "./dashboard.module.css";
import styles from "./dashboard-v2.module.css";
import v2Page from "./v2-page.module.css";

function NextStep({ batches }: { batches: RecentBatches | null }) {
  const batch = batches?.batches.find(({ body }) => body.status === "brewing") ?? batches?.batches[0];
  if (!batch) return null;
  const { status, ticked, recipe_snapshot, calc_snapshot } = batch.body;
  const { recipe } = recipe_snapshot;
  const step = status === "fermenting" ? undefined : generateSteps(recipe, calc_snapshot).find(({ id }) => !ticked?.includes(id));
  return (
    <section className={styles.next} aria-labelledby="next-title" {...beerGround(calc_snapshot.numbers.ebc)}>
      <h2 id="next-title" className={styles.name}>
        {recipe.name}
      </h2>
      {step ? (
        <>
          <p className={styles.step}>{stepCopy(step.id, recipe)?.title ?? step.title}</p>
          {step.amount && <p className={styles.amount}>{step.amount}</p>}
          <Link href={`/batches/${batch.id}/brew-day`} className={styles.go}>
            Brew day checklist
          </Link>
        </>
      ) : (
        <>
          <p className={styles.step}>{STATUS_LABELS[status]}</p>
          <Link href={`/batches/${batch.id}`} className={styles.go}>
            Batch log
          </Link>
        </>
      )}
    </section>
  );
}

export function DashboardV2(props: DashboardProps) {
  return (
    <div className={v2Page.page}>
      <h1 className={styles.hidden}>Home</h1>
      <NextStep batches={props.batches} />
      <div className={styles.new}>
        <LazyNewRecipeButton userId={props.userId} />
      </div>
      <div className={`${panels.panels} ${styles.cards}`}>
        <Continue userId={props.userId} recipe={props.recipe} equipment={props.equipment} library={props.library} />
        {showsBatches(props) && <Batches batches={props.batches} swatches />}
        <BuildAroundPanel userId={props.userId} pick={props.pick} />
      </div>
    </div>
  );
}
