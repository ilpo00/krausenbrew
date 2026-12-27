import Link from "next/link";
import { ebcToSrm } from "@krausenbrew/brew-calc";
import { TASTE_KEYS, TASTE_MAX } from "../../lib/recipe/body";
import { beerColour } from "../../lib/recipe/workbench";
import { format } from "../../lib/recipe/style-fit";
import { TASTE_LABELS, TASTE_SCALE } from "../../lib/recipe/taste";
import type { TapBeer } from "../../lib/tap/repository";
import styles from "./serving.module.css";

export const TEXT = {
  title: "Now serving",
  display: "Display",
  exit: "Exit display mode",
  empty: "Nothing is on tap. Put a finished batch on a tap from its batch page.",
  emptyLink: "Finished batches",
  refreshFailed: "Couldn't refresh the taps. Showing the last list.",
  notSet: "Not set",
  noBrewDate: "No brew date",
} as const;

export const DISPLAY_ID = "serving-display";
export const EXIT_ID = "serving-exit";

export const formatBrewDate = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });

export type Props = {
  beers: TapBeer[];
  display: boolean;
  failed: boolean;
  onDisplay: () => void;
  onExit: () => void;
};

function Taste({ beer }: { beer: TapBeer }) {
  return (
    <ul className={styles.taste}>
      {TASTE_KEYS.map((key) => {
        const value = beer.taste[key];
        return (
          <li key={key} className={styles.tasteRow}>
            <span>{TASTE_LABELS[key]}</span>
            {value === undefined ? (
              <span className={styles.unset}>{TEXT.notSet}</span>
            ) : (
              <span role="img" aria-label={`${value} of ${TASTE_MAX}`} className={styles.dots}>
                {TASTE_SCALE.map((step) => (
                  <span key={step} className={step <= value ? styles.dotOn : styles.dot} />
                ))}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function Beer({ beer }: { beer: TapBeer }) {
  return (
    <li className={styles.beer}>
      <h2 className={styles.name}>{beer.name}</h2>
      {beer.styleName && <p className={styles.style}>{beer.styleName}</p>}
      <dl className={styles.stats}>
        <div>
          <dt>ABV</dt>
          <dd>{format("abv", beer.abv)}%</dd>
        </div>
        <div>
          <dt>IBU</dt>
          <dd>{Math.round(beer.ibu)}</dd>
        </div>
        <div>
          <dt>EBC</dt>
          <dd className={styles.colour}>
            <span className={styles.swatch} aria-hidden="true" style={{ background: beerColour(ebcToSrm(beer.ebc)) }} />
            {format("ebc", beer.ebc)}
          </dd>
        </div>
        <div>
          <dt>OG</dt>
          <dd>{format("og", beer.og)}</dd>
        </div>
        <div>
          <dt>FG</dt>
          <dd>{format("fg", beer.fg)}</dd>
        </div>
      </dl>
      <Taste beer={beer} />
      <p className={styles.date}>
        {beer.brewDate ? (
          <>
            Brewed <time dateTime={beer.brewDate}>{formatBrewDate.format(new Date(`${beer.brewDate}T00:00:00Z`))}</time>
          </>
        ) : (
          TEXT.noBrewDate
        )}
      </p>
    </li>
  );
}

export function ServingView({ beers, display, failed, onDisplay, onExit }: Props) {
  return (
    <main className={styles.screen} data-display={display}>
      {display ? (
        <button type="button" id={EXIT_ID} className={styles.exit} aria-label={TEXT.exit} onClick={onExit}>
          ×
        </button>
      ) : (
        <header className={styles.header}>
          <h1 className={styles.title}>{TEXT.title}</h1>
          <button type="button" id={DISPLAY_ID} className={styles.displayButton} onClick={onDisplay}>
            {TEXT.display}
          </button>
        </header>
      )}
      {failed && !display && (
        <p role="alert" className={styles.alert}>
          {TEXT.refreshFailed}
        </p>
      )}
      {beers.length === 0 ? (
        <div className={styles.empty}>
          <p>{TEXT.empty}</p>
          {!display && (
            <Link href="/batches/finished" className={styles.link}>
              {TEXT.emptyLink}
            </Link>
          )}
        </div>
      ) : (
        <ul className={styles.beers} data-count={beers.length}>
          {beers.map((beer) => (
            <Beer key={beer.slot} beer={beer} />
          ))}
        </ul>
      )}
    </main>
  );
}
