import Link from "next/link";
import { TASTE_KEYS, TASTE_MAX } from "../../lib/recipe/body";
import { format } from "../../lib/recipe/style-fit";
import { TASTE_LABELS, TASTE_SCALE } from "../../lib/recipe/taste";
import type { TapBeer } from "../../lib/tap/repository";
import { beerGround } from "../beer-ground";
import v2Page from "../v2-page.module.css";
import { DISPLAY_ID, EXIT_ID, formatBrewDate, TEXT, type Props } from "./serving-view";
import styles from "./serving-v2.module.css";

function Beer({ beer }: { beer: TapBeer }) {
  return (
    <li className={styles.beer} {...beerGround(beer.ebc)}>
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
          <dd>{format("ebc", beer.ebc)}</dd>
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
      <ul className={styles.taste}>
        {TASTE_KEYS.map((key) => {
          const value = beer.taste[key];
          return (
            <li key={key} className={styles.tasteRow}>
              <span>{TASTE_LABELS[key]}</span>
              {value === undefined ? (
                <span>{TEXT.notSet}</span>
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

export function ServingViewV2({ beers, display, failed, onDisplay, onExit }: Props) {
  return (
    <main>
      <div className={`${v2Page.page} ${styles.screen}`} data-display={display}>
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
      </div>
    </main>
  );
}
