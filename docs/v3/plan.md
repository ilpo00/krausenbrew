# v3 plan (draft, 2026-12-09)

Built from [simulated user testing](../v2/user-testing/findings.md): three personas, the public pages, Aino's full lifecycle on a phone, and Mikko's and Laura's editor and creator paths. It is a draft for the user to cut, not a commitment.

## What the testing says

The calculation and the data model held up: starters, batches, readings and the single-writer tab guard all worked, and nothing was broken. The weakness is the first hour:

1. **First run.** A new recipe has no numbers until the user finds Equipment (#182). The editor is one long form with water, salts and misc above the ingredients, and the style picker is empty.
2. **The recipe changes under the user.** Batch size does not scale ingredients, so a 20 L batch is a different beer (#183).
3. **Catalogue reach.** 58 ingredients, 20 hops, no search on the public list, and the picker dead-ends on a missing hop (#184).
4. **Lifecycle ends early.** A batch can't be finished, and starters have no fermentation plan (#185).
5. **Creator trust.** The rationale is lost on save, leftover hops have no field, and there is no notice that prompts leave the app (#186, #188).
6. **Public pages undersell the product.** Starters hide mash and boil, ingredient pages show alpha acids only (#187).

## Proposed order

| Wave | Work | Issues |
|---|---|---|
| A: first-hour fixes | Default equipment profile, empty-picker link, creator notice and failure messages, public page consistency | #182, #184 (link part), #187, #188 |
| B: honest numbers | Decide scale-to-batch; keep the creator rationale | #183, #186 |
| C: lifecycle | Batch status and finish; fermentation plan on starters | #185 |
| D: reach | More hops and malts with licence entries; custom-ingredient flow; search on `/ingredients`; target sliders in the editor (solvers exist) | new issues once licences are checked |
| E: only if asked | In-app timers for brewers with no controller (review-later row 49); recipe history (#105) | #105 |

Waves A and B are small enough for the factory as they stand. C needs a migration (user's OK, as always). D needs the data-licence work first (invariant 3), which no agent can shortcut.

## Before v3, in this order (the user's)

1. Security testing, #171.
2. Performance testing, #172.
3. Resource optimisation, #173.
4. Factory self-improvement, #174, with #116 and #124.

## Decisions for the user

- Scale-to-batch: scale automatically, ask, or only warn (#183).
- Wording of the third-party model notice (#188).
- Whether v3 includes timers at all (wave E).
- Whether the starters' "typical values, not yet checked against a cited source" line stays on every public page.

## Not covered by the testing

Hosted production (signed-in checks stay with the user), the real model's output quality (the benchmark session owns it), custom malt, water salts and hop substitution on the editor, the clone warning, and a second device for the outbox. Each has e2e coverage; none was driven by hand.
