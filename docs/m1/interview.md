# M1 interview notes

> Raw input for the M1 deliverables: value proposition, v1 scope + roadmap, pilot definition. The user's answers, then what they imply. Not a decision record; settled points move to `wiki/decisions/`.

## Round 1: who it's for, what hurts (2026-11-21)

| Topic | Answer |
|---|---|
| Brewing rhythm | Monthly, Brew Monk 30L, usually one batch at a time |
| Current workflow | Finds a recipe online (e.g. YouTube) → enters it in Grainfather → Grainfather scales the ingredients to his equipment → buys from a local store |
| Top pains | **Slow. Freezes while editing a recipe. The session expires and overwrites his changes** |
| Grainfather strengths to keep | Clear presentation, easy to use (and the calculations) |
| Alternatives | Brewfather browsed, not used, because it's paid |
| Friends | Same, similar or different systems |
| Collaboration | **Share recipes, yes.** No concurrent brewing |
| Ambition | "My tool, used by friends, possibly others": 90% his own |

### What it implies (coordinator's reading, to confirm)

1. **The core loop is "adapt a found recipe to my system and buy it",** not designing from scratch. Entering a recipe, scaling it to an equipment profile, and producing a shopping list are the centre of v1.
2. **Reliability is the first value proposition.** Never lose an edit: autosave, no session expiry that discards work, fast editing. This beats any feature.
3. **Sharing across different systems** means one recipe, re-scaled to each friend's equipment profile. Equipment profiles are a first-class object.
4. **AI recipes reframed:** the more valuable AI feature for this workflow may be *import* ("turn this YouTube/web recipe into a recipe") rather than *generate*. The LLM extracts ingredients and process; the calc engine computes the numbers.
5. **Free for users** fits the BJCP terms and the non-commercial ingredient-data licences. D8 can lean toward "free, with AI cost capped".
6. **Scope discipline:** 90% personal tool means pilot-quality, not growth features. No discovery feed, social or ratings in v1.

## Round 2: what v1 includes (2026-11-22)

| Topic | Answer |
|---|---|
| Brew day | Brew Monk 30L, mostly run by hand on the controller. The controller has the basic timers (boil etc.). **No need for extra timers** |
| Fermentation | Tracked by hand. Owns a RAPT Pill (gravity + temperature). Not needed for basic brews; the best use is **dry-hopping at the optimal gravity** |
| Entering a recipe | Types it into Grainfather: **15–30 min, including adjusting to the ingredients he will actually buy** |
| Shopping | kotipanimokauppa.fi. **Often has to substitute because of supply issues.** Hops are left over, especially from low-hop beers. Idea: a recipe built from leftover hops |
| History | Does not rebrew or compare batches |
| Top three for v1 | 1. **Structured UX to create (type in) a recipe.** 2. **Brew it with clear steps.** 3. **Trustworthy calculations** |

### What it implies (coordinator's reading, to confirm)

1. **Brew day is a step list, not a timer app.** The controller owns the timers. v1's brew-day surface is a clear, ordered checklist (mash in at X °C with Y L, sparge Z L, hop additions with amounts) readable on a phone at the bench. The liesi timer invariant (wall-clock timers) has no v1 consumer; it stays binding only if timers come back. Wake lock still applies.
2. **"Follow the batch to completion" is the weakest pillar for you.** v1 gets a minimal batch log at most (brew date, measured OG/FG, notes). RAPT, and dry-hop-at-gravity alerts, stay post-v1 (D7 already said so). The founding pitch overstated this pillar; the value proposition should not lead with it.
3. **The real job is "enter + substitute", and it takes 15–30 min today.** Substitution belongs inside entry, not a separate shopping step: swap an ingredient, see at once what it does to OG, IBU, colour and the style range. A measurable v1 target: enter and adapt a typical recipe in **under 10 minutes**.
4. **The shopping list is an output, not a feature.** It falls out of the adapted recipe at your batch size. A store link-out is nice; ingesting kotipanimokauppa.fi's catalogue or stock is a data source and needs a licence/terms check first (invariant 3). Not v1.
5. **Leftover hops → recipe** is a real, distinctive idea (inventory-driven design, a good fit for the AI "propose, engine computes" pattern). Post-v1 candidate; it needs a hop inventory first.
6. **No rebrews means no batch comparison or recipe version history in v1.** "Never lose an edit" still stands; that is autosave, not versioning.
7. **Sharing was in round 1 but not in your top three.** Open question: does the pilot need it (see round 3)?

## Round 3: pilot and success (2026-11-22)

| Topic | Answer |
|---|---|
| Pilot users | **Just me for now.** Brew Monk 30L is the only equipment profile |
| Sharing | **Out of v1. "Build v1 to be my brewhouse first"** |
| Pilot length | Decide later; adjustments are continuous. **Round one = the first brew done with Krausenbrew** |
| Devices | **Laptop for everything**: recipe creation, shopping and brewing. Phone not used at all |
| Success bar | Accepted: numbers match Grainfather on real brews; enter + adapt a recipe in under 10 min; no edit ever lost |
| Biggest risk | **Miscalculation** |
| Added | **Water chemistry**: used today in the Grainfather portal, wanted in v1 |

### What it implies (coordinator's reading, to confirm)

1. **Laptop-first undercuts D6.** The PWA analysis assumed a phone at the bench, which drove iOS installed-only, Web Push alarms and offline-first IndexedDB. With laptop brewing and the controller running the timers, none of that has a v1 consumer. Proposal: v1 is a **desktop-first responsive web app**; push and offline-first move post-v1; phone layout is "doesn't break", not "designed for". Changing D6 is a decision, so it gets a wiki record.
2. **Single user, single equipment profile.** Equipment profiles stay first-class in the data model (cheap now, costly to retrofit), but v1 needs one profile editor, not profile management or sharing. Auth stays (hosted app, RLS), minimal.
3. **Pilot exit = one real brew day run from Krausenbrew without opening Grainfather.** Because miscalculation is the top risk, that first brew runs **in shadow**: the same recipe stays in Grainfather and the numbers are compared before buying ingredients. Any difference outside a recorded deviation stops the pilot.
4. **Water chemistry moves into v1.** The phase 2 catalogue (§6) had parked it out of pilot scope; that changes. Parity target is Grainfather's water calculator (source profile, salts, acids, dilution), which has **no mash-pH model**, so mash-pH prediction stays out of v1. The per-acid constants (water-acid-constants decision) must be sourced before the engine ships acids.

## Round 4: water chemistry and platform (2026-11-22)

| Topic | Answer |
|---|---|
| Water features used | **Source water profile, target profile, salt additions** (the common salts: gypsum etc., plus **baking soda** to reach a target) |
| Mash pH | Less useful: **no pH meter**, so a predicted pH can't be checked anyway |
| Acids | Not mentioned in use |
| Platform | **v1 for desktop. iOS/iPadOS later, if needed** |

### What it implies

1. **Water in v1 = ion mass balance from source + salts, compared against a target.** This is exactly the part already proven: 8/9 of the user's stored water snapshots match Grainfather to 0.01 (fixtures README). Acids, RO dilution and mash pH are out of v1, so the open per-acid constants no longer block v1.
2. **Baking soda alone (no acid) has no clean fixture yet.** The only baking-soda snapshot also had an acid entry and an unexplained alkalinity result. One probe recipe with baking soda and no acid closes this.
3. **Open:** does the user rely on Grainfather's *recommended salts* (the solver that picks grams to hit the target), or adjust grams by hand? The solver is a feature, not a displayed calculation, and isn't reverse-engineered.
4. Platform answer settles the D6 revision: desktop-first web app for v1.

## Decided by the coordinator under delegated authority (2026-12-03)

The user delegated v1 decisions on 2026-12-03; each is logged in `docs/review-later.md` for the user to revisit.

| Topic | Decision |
|---|---|
| Recommended-salt solver (#25) | **Not in v1.** The brewer enters grams; the water section shows each ion against the target with the difference, so tuning by hand is quick. A solver becomes its own issue if the user misses it |
| Baking soda / slaked lime alkalinity (#24) | #8 ships without the probe. Alkalinity and RA are shown with an "unverified" marker when baking soda or slaked lime is present, until the user saves the probe in Grainfather (#24 stays open) |
| Calcium chloride form (#8 open question 2) | Default **dihydrate (CaCl₂·2H₂O)**, the form sold for brewing; anhydrous is a selectable option |
