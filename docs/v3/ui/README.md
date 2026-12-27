# UI v2: three directions

Status: **proposal, waiting for the owner's pick.** No app code changes here. The palette, radii and type in [`design-direction.md`](../../../wiki/decisions/design-direction.md) stay in force until a pick is recorded there.

North star (owner, 2026-12-27): focus on essentials, make brewing simple and fun, explain only when needed.

- [audit.md](audit.md): what makes v1 look generated, with file and line
- [sources.md](sources.md): the GitHub guides read, their licences, what was taken
- [issues.md](issues.md): the build as PR-sized issues, and the v1/v2 switch
- [mockups/](mockups/): one self-contained HTML file per direction; the disclosures open

All three show the same recipe (starter "Citra pale ale", 23 L, Brew Monk preset) and the same brew-day step (sparge, step 4 of 14). The gravities, bitterness, colour, volumes and step count come from the app's own `computeNumbers` and `generateSteps`.

## Recommendation: A, Pour

The page is a glass of the beer you are making. White foam holds the name; below it the page takes the colour the engine calculated. On brew day the glass fills as you finish steps.

Why A:

- The look comes from the recipe's data and the product's name (krausen is the foam on fermenting beer), so it does not fit any other app. A porter page looks nothing like a pils page.
- Brew day shows one step, one number and one button. That is the biggest usability gain in any of the three.
- It needs no illustrator and no new data: `beerColour()` in `lib/recipe/workbench.ts` already gives the colour.

What can go wrong with A:

- Forms on a saturated ground get ugly fast. Rule: editing, water tables and dialogs open on white, never on beer.
- A warning colour can disappear against the beer. Rule: a warning is words in ink, not a coloured chip.
- The recipe list and home page need several beers at once, which these mockups do not test. Issue 6 has to prove that before the rest of the public pages follow.
- The foam edge is one step from kitsch. It appears once per screen and does not move while you read.

If A feels too loud, pick **B**. It explains the process best and is the safest to build. C has the most charm, but every new step or piece of equipment needs a drawing.

## Compare

| | A · Pour | B · Line | C · Manual |
|---|---|---|---|
| What carries the meaning | The beer's colour and one big number | Time, from mash to package | Pictures |
| Recipe view | A list of amounts in the glass | A route with stops | Three drawings: mash, boil, ferment |
| Brew day | One step fills the screen | You are at a stop; the next ones are in view | One picture, one caption |
| Best for | A phone at arm's length | Planning, seeing what comes next | A first brew |
| Main risk | Forms on colour | Reads as a transit app; red and amber already mean things | Drawing cost, odd recipes |
| Build cost | Medium | Medium | High |

![A](screenshots/a-pour-sheet.png)
![B](screenshots/b-line-sheet.png)
![C](screenshots/c-manual-sheet.png)

## Rules shared by all three

**Copy**

- A step starts with a verb and uses the plain word. The brewing term comes in the depth: "Rinse the grain", then "This is the sparge."
- A screen shows one sentence of help at most. Anything longer goes behind "Show me how".
- Say a thing once. Data caveats live on one page, linked from the ingredient, not repeated under every list.
- No label above a heading, no middle dots, no "Welcome back".
- Numbers keep the engine's rounding and a non-breaking space before the unit.

**Depth, in three levels**

1. On the page: what you need to buy, weigh or do.
2. One tap, in place: a closed row shows its own answer ("Mash, 67 °C"), so most people never open it.
3. Edit: every field v1 has. Nothing is removed for an experienced brewer.

Never put something most brewers need behind a disclosure (GOV.UK's rule for its Details component).

**Always**

- Targets are at least 44 px, body text at least 16 px, and text meets WCAG AA.
- Brew day still shares no components with the recipe page. They share tokens only.
- No timers in the app (owner, 2026-12-10).

## A · Pour

[mockups/a-pour.html](mockups/a-pour.html) also has a porter, to show a dark beer.

- **Type:** Gabarito (OFL 1.1), one family. 132 px step number, 64 px recipe name, 46 px step title, 30 px amounts, 18 to 22 px text. Weights 500 to 800.
- **Colour:** white foam `#fff`, ink `#0a0601`, and the beer's own colour. No accent colour. Text on beer is ink up to SRM 14 and white from SRM 15. Checked over all 40 colours in the scale: the lowest contrast is 4.57:1.
- **Dark theme (not mocked):** the foam becomes near-black with white text; the beer keeps its colour.
- **Space:** 20 px gutters, 48 px rows, 28 px between groups. No cards. A line only separates rows that open.
- **Shape:** buttons are full pills, 68 px high, one per screen.
- **Depth:** Water, Mash, Fermentation and All the numbers sit under the ingredients, closed, each with its answer.
- **Motion:** the level rises when a step is done, 300 ms, and is still under reduced motion.

## B · Line

[mockups/b-line.html](mockups/b-line.html)

- **Type:** Overpass (OFL 1.1), drawn from road-sign lettering, tabular figures. 86 px step number, 42 px name, 25 px stages, 18 px text.
- **Colour:** white ground, sign green `#0b5c43` for the header and buttons. The line is mash amber `#f0a800`, boil red `#d8371b`, cellar blue `#2459c9`. Each stage is also named, so colour is never the only cue.
- **Space:** three fixed columns (time, line, content), 44 px stops.
- **Shape:** 6 px buttons, no other boxes.
- **Depth:** opens at the stage it belongs to.
- **Needs new code:** "Day 11" and "Day 14" are sums of the fermentation step lengths. That belongs in tested `lib` code.

## C · Manual

[mockups/c-manual.html](mockups/c-manual.html)

- **Type:** Atkinson Hyperlegible Next (OFL 1.1), made for low vision. 104 px step count, 44 px name, 24 px captions, 17 to 18 px text.
- **Colour:** two inks, blue `#1a2a9c` and yellow `#ffd21f`, on white. Yellow means "this is in play now".
- **Space:** full-width panels split by a 4 px rule.
- **Shape:** square corners, 4 px outlines, one stroke weight for drawings and buttons.
- **Depth:** text under each picture.
- **Needs new work:** about 14 step drawings and a fallback for long malt bills and other kettles. Sacks must be sized from real amounts.

## Fonts and drawings

The mockups embed the Latin subset of each font. All three are under the SIL Open Font License 1.1, which allows web use and embedding; the licence texts are in [mockups/fonts/](mockups/fonts/). In the app they would load through `next/font/google`, which serves them from our own origin, so `font-src 'self'` does not change. All drawings and icons are original. If v2 needs an icon set, use Lucide (ISC licence).

## Not covered

- The signed-in v1 screens were read in code, not viewed in a browser.
- No desktop layout, dark theme or recipe list was mocked.
- The "Show me how" text is a draft for a brewer to check.
- No user has seen these.
