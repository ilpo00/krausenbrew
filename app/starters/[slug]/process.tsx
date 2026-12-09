import { withMashSteps, type RecipeBody } from "../../../lib/recipe/body";
import { withUnit } from "../../library/messages";
import styles from "../starters.module.css";

export type ProcessRow = { id: string; label: string; value: string };

export function processRows(body: RecipeBody): ProcessRow[] {
  const rows: ProcessRow[] = [
    {
      id: "mash-temperature",
      label: "Mash temperature",
      value: withUnit(withMashSteps(body).mashSteps[0].temperatureC, "°C"),
    },
    {
      id: "boil-time",
      label: "Boil time",
      value: withUnit(body.boilTimeMin, "min"),
    },
  ];
  (body.fermentationSteps ?? []).forEach((step, index) => {
    rows.push({
      id: `fermentation-${index + 1}`,
      label: "Fermentation",
      value: `${step.name}: ${withUnit(step.temperatureC, "°C")} for ${withUnit(step.days, step.days === 1 ? "day" : "days")}`,
    });
  });
  return rows;
}

export function Process({ body }: { body: RecipeBody }) {
  return (
    <dl className={styles.numbers}>
      {processRows(body).map((row) => (
        <div key={row.id}>
          <dt>{row.label}</dt>
          <dd data-testid={`process-${row.id}`}>{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}
