import { NBSP } from "../../../lib/recipe/fields";
import type { Reading } from "../../../lib/batch/reading";
import { TEXT } from "./messages";
import styles from "./batch.module.css";

const WIDTH = 320;
const HEIGHT = 96;
const PAD = 6;

const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });

type Point = { time: number; value: number };

function Series({ title, points, format }: { title: string; points: Point[]; format: (value: number) => string }) {
  const values = points.map((point) => point.value);
  const low = Math.min(...values);
  const high = Math.max(...values);
  const first = points[0]!.time;
  const last = points[points.length - 1]!.time;
  const x = (time: number) => PAD + (last === first ? 0.5 : (time - first) / (last - first)) * (WIDTH - 2 * PAD);
  const y = (value: number) => PAD + (high === low ? 0.5 : (high - value) / (high - low)) * (HEIGHT - 2 * PAD);
  const latest = points[points.length - 1]!;
  return (
    <figure className={styles.chart}>
      <figcaption>
        {title} <strong>{format(latest.value)}</strong>
        <span className={styles.chartRange}>{` range ${format(low)} to ${format(high)}`}</span>
      </figcaption>
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={`${title} from ${format(points[0]!.value)} to ${format(latest.value)}`}>
        <polyline
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinejoin="round"
          points={points.map((point) => `${x(point.time)},${y(point.value)}`).join(" ")}
        />
        <circle cx={x(latest.time)} cy={y(latest.value)} r="4" fill="currentColor" />
        {points.map((point, index) => (
          <circle key={index} cx={x(point.time)} cy={y(point.value)} r="8" fill="transparent">
            <title>{`${day.format(point.time)}: ${format(point.value)}`}</title>
          </circle>
        ))}
      </svg>
      <div className={styles.chartDates}>
        <span>{day.format(first)}</span>
        <span>{day.format(last)}</span>
      </div>
    </figure>
  );
}

const series = (readings: readonly Reading[], pick: (reading: Reading) => number | null | undefined): Point[] =>
  readings
    .flatMap((reading) => {
      const value = pick(reading);
      return typeof value === "number" ? [{ time: Date.parse(reading.measuredAt), value }] : [];
    })
    .sort((a, b) => a.time - b.time);

export function ReadingCharts({ readings }: { readings: readonly Reading[] }) {
  const gravity = series(readings, (reading) => reading.gravitySg);
  const temperature = series(readings, (reading) => reading.temperatureC);
  return (
    <>
      {gravity.length > 1 && <Series title={TEXT.chartGravity} points={gravity} format={(value) => value.toFixed(3)} />}
      {temperature.length > 1 && (
        <Series title={TEXT.chartTemperature} points={temperature} format={(value) => `${value.toFixed(1)}${NBSP}°C`} />
      )}
    </>
  );
}
