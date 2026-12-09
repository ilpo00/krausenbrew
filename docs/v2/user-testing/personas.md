# Simulated user testing: personas and lifecycle

Run on localhost only: `next start` against local Supabase (`supabase start`), test accounts signed in with the Mailpit email code. Never production, never a real account.

Each run follows the full lifecycle: find the app → design a recipe → manage ingredients → brew day → follow the batch to completion. Every step records what the persona tried, what happened, and a verdict: **works**, **friction** (works, but slow or confusing) or **broken**. Findings become factory issues; the patterns feed the v3 plan.

## 1. Aino: first all-grain brew

- **Who:** two extract kits behind her, just bought a 30 L all-in-one system (the Brew Monk preset). Not confident with the numbers.
- **Device:** phone (390 px) for everything; laptop only if the phone fails her.
- **Goal:** brew a safe, well-known pale ale this weekend.
- **Path:**
  1. Signed out: `/` → `/starters` → picks the pale ale → reads it → Start from this.
  2. Signs in with the email code, lands back in her copy (`kb_next`).
  3. Equipment: checks that the preset matches her kit.
  4. Recipe: changes nothing but the batch size (23 L → 20 L) and watches the numbers.
  5. Shopping list: copies it for the shop.
  6. Brew day on the phone: mash, boil, hop additions with timers, screen stays awake.
  7. Batch: OG reading, two gravity readings over the fermentation, FG, completes the batch.
- **Watch for:** jargon with no explanation, anything below 44 px tap size, horizontal scroll at 390 px, timers drifting when the phone locks.

## 2. Mikko: experienced brewer, switching tools

- **Who:** 60+ batches, used a commercial brewing app for years. Judges the app on whether its numbers match what he already knows.
- **Device:** laptop.
- **Goal:** rebuild his house West Coast IPA from memory and tune it.
- **Path:**
  1. Signs in, creates a blank recipe.
  2. Adds malts, hops (bittering, whirlpool, dry hop), yeast; adds a custom malt missing from the catalogue.
  3. Water: builds his tap profile and adds salts toward a hoppy profile.
  4. Uses the IBU/OG/EBC target sliders to hit 1.062 / 65 IBU / 12 EBC.
  5. Substitutes a hop that is sold out.
  6. Edits the same recipe in two tabs (conflict notice, Compare, Restore).
  7. Brew day, batch with readings, completes it; checks the dashboard shows the batch.
- **Watch for:** numbers that disagree with his expectations (log them, don't judge parity here: golden fixtures do), missing power-user controls, keyboard flow, data loss on conflict.

## 3. Laura: wants ideas, not a spreadsheet

- **Who:** brews a few times a year, has leftover hops in the freezer, wants the app to suggest something.
- **Device:** phone and laptop, switching mid-flow.
- **Goal:** a hazy IPA that uses 80 g of leftover Citra.
- **Path:**
  1. Signed out: `/ingredients` → Citra → Start a recipe with this; plays with the workbench sliders on `/`.
  2. Signs in; recipe creator `/recipes/create` with the prompt and Citra as a reference with a 80 g limit (test model locally: `RECIPE_MODEL_FAKE=1`).
  3. Saves the draft, opens it on the other device (outbox, local draft overlay in Continue).
  4. Asks for a clone ("like Guinness") to see the clone warning.
  5. Brew day and batch as above, but abandons a batch halfway and starts again.
  6. Deletes the abandoned recipe.
- **Watch for:** whether the generated recipe explains itself, what happens when the limit is exceeded, how she gets back to where she left off.

## Out of scope here

Number parity (golden fixtures own it), security (#171), performance (#172), resource use (#173).
