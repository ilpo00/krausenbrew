# Value proposition (phase 1)

> M1 deliverable. Source: the interview in [interview.md](interview.md), rounds 1–4. Exit gate for phase 1: a one-paragraph value prop you would put on the landing page. That paragraph is §5.

## 1. Who it is for

**v1 has one user: the founder, brewing in his own brewhouse.** Friends and other brewers come later (see [v1-scope-and-roadmap.md](v1-scope-and-roadmap.md)).

| | |
|---|---|
| Brewer | Experienced all-grain homebrewer, brews about monthly, one batch at a time |
| Equipment | Brew Monk 30 L all-in-one, run by hand on its controller (which owns the timers) |
| Where recipes come from | Found online, often a YouTube video, then adapted |
| Device | Laptop for everything: recipe, shopping, brew day |
| Water | Source water profile, a target profile, salt additions (gypsum, CaCl₂, baking soda…). No pH meter, no acids |
| Fermentation | Tracked by hand; owns a RAPT Pill, mostly useful for dry-hopping at the right gravity |
| Pays for software? | No. Browsed Brewfather, didn't use it because it's paid |

## 2. Jobs to be done

Ordered by the user's own ranking (round 2, Q6).

1. **"When I find a recipe online, help me get it into a structured recipe fast,** adapted to my equipment and to what my shop actually has in stock." Today: 15–30 min in Grainfather, with freezes and lost edits.
2. **"On brew day, tell me exactly what to do, in order,** with the amounts for my batch." Volumes, temperatures, hop additions. Not timers: the controller has those.
3. **"Let me trust every number** (OG, FG, ABV, IBU, colour, volumes, water ions) without cross-checking."

Supporting jobs: build the water salt additions toward a target profile; get a shopping list for the batch; jot down what actually happened (measured OG/FG, notes).

## 3. Why switch from Grainfather

Grainfather's calculations are right and its presentation is clear. The reasons to leave are all about the experience:

| Grainfather today | Krausenbrew v1 |
|---|---|
| Slow; freezes while editing | Editing never waits on the network; numbers recalculate as you type (how is a phase 3 ADR) |
| Session expires and **overwrites changes** | **No edit is ever lost**: continuous autosave, no session that discards work |
| Substituting an ingredient means editing and re-reading the numbers | Swap an ingredient and see the change in OG, IBU, colour and style fit at once |
| Brew-day view mixes recipe and process | A separate brew-day checklist: one step at a time, amounts for this batch |

What Krausenbrew must **not** lose: Grainfather's calculation correctness (proven by 43/43 golden fixtures) and its clarity.

## 4. Alternatives (not researched in depth)

From the interview and general knowledge only; a researched competitive brief is not needed for a v1 with one user.

- **Grainfather community:** free, correct, slow, loses work. The benchmark and the calibration oracle.
- **Brewfather:** modern and capable, but its full feature set is paid. The user ruled it out on price.
- **BeerSmith, Brewer's Friend:** established; not used by the user. Not evaluated.

The honest position: v1 does not beat these on features. It beats Grainfather on speed and reliability for one brewer's actual loop, while matching its numbers.

## 5. The landing-page paragraph

> **Krausenbrew turns a recipe you found into a brew day on your system.** Type the recipe in once, in a fast structured editor that never loses an edit. It scales to your equipment, swaps out what your shop doesn't have, and builds your water toward the profile you want, with every number calculated the way Grainfather calculates it. Then brew it from a clear, step-by-step brew-day checklist. Free.

## 6. Ideas that are distinctive but not v1

- **Import a recipe from a YouTube video or web page:** the LLM extracts ingredients and process, the calc engine computes the numbers ([[calc-engine-owns-the-numbers]]).
- **Design a recipe from leftover hops:** inventory-driven, same "AI proposes, engine computes" pattern.
- **Dry-hop at the right gravity** with RAPT Pill readings.
