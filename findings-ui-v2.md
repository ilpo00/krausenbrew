# Persona run: new look (ui=2), 2026-12-27

Build: `origin/main` at `7ab15df`, `next build` + `next start -p 6400`, local Supabase. Test accounts `aino-*`, `mikko-*`, `laura2-*@example.test` (email code). Recipe creator ran on the fake model.

Viewports: 393x852 (all personas), 360x780 and dark mode (sweep), 1280x800 (Mikko).

Screenshots are in `/private/tmp/claude-501/s/884013953080/scratchpad/shots/` (paths below are relative to it). The folder is temporary; copy what you want to keep.

No blockers: all three personas could finish their task.

## Major

### 1. The batch page hides the next step (v2 only)
- Steps: open a recipe, Brew this.
- Seen: at rest the page shows Planned, three "Not measured" rows, brew date and a large "Mark as finished". Brew day checklist and Shopping list are inside a closed row named "Links". Readings are in another closed row. The primary button is the one action that is wrong for a new batch.
- Expected: "Start brew day" (or Continue) is the primary button while planned or brewing; shopping list visible. v1 lists all three links at the top.
- Screenshots: `a-batch.png`, `v1-batch.png`

### 2. "Brew this" right after editing fails, and the message never clears (both, worse in v2)
- Steps: open a recipe, Edit, change the name (or scale the batch size), Done editing, press Brew this at once.
- Seen: "This recipe hasn't finished saving yet. Wait for Saved, then try again." The v2 reading view has no "Saved" indicator to wait for. The message was still there 6 s later, after the save had finished. Pressing again then works.
- Expected: Brew this waits for the save and continues, or at least the view shows the save state and the message clears. Reproduced twice. In v1 the Saved status is on the same page; the stale message there was not tested.
- Screenshot: `a-brew-toosoon.png`

### 3. Edit opens far from the ingredients (both)
- Steps: recipe, Edit (393 px).
- Seen: order is Basics, Numbers, Water (with a 6-row salt table), Mash steps, Misc, then Fermentables at y = 3600 px in v2 (4600 px in v1), Hops after that. "Edit amounts", the commonest task, needs several screens of scrolling past water salts. The reading view is short and clear; Edit drops back to the old long form.
- Expected: Fermentables, Hops and Yeast first; water, misc and taste in closed rows as on the reading view.
- Screenshot: `a-edit.png`

### 4. Changing a hop's use keeps the old time (both)
- Steps: add Citra (Boil, 60 min by default), change Use to Whirlpool or Dry hop.
- Seen: "Whirlpool 60 min" and "Dry hop · 60 min". The 60 min stand is counted in IBU (house IPA read 72.8 IBU) and goes to brew day as "Whirlpool: Simcoe 54 g for 60 min". The reading view hides the dry-hop time, the editor shows it ("60 min" here, "0 min" on a starter).
- Expected: a sensible time per use (whirlpool about 20 min), and no minute field for dry hop.
- Screenshots: `m-hopstand.png`, `m-tab2.png`

### 5. Half the pages still look like the old app (v2 only)
- Seen: recipe, brew day, batch, equipment, library, water, account and shopping list are restyled. Home dashboard cards, `/recipes/create`, `/serving`, `/batches/finished` and the signed-out footer keep the cream ground or old cards, and several keep the old font and green links and buttons, under the new bar.
- Expected: one look.
- Screenshots: `m2.png`, `a-dash.png`, `so-signin.png`

## Minor

6. **No in-between gravity readings (both).** The reading form offers only OG and FG. Aino's "two readings over the fermentation" cannot be logged, so there is nothing to follow. `a-batch-finished.png`
7. **A finished brew day leaves the batch "Planned" (both; hero is v2).** After all steps are done the batch still says Planned, and the dashboard hero is a large "Planned" with only "Batch log". Expected: the last step offers to set Fermenting, or does it. `dark-_.png`
8. **Creator cannot take leftover hops (both).** No ingredient or maximum-amount field; "Advanced" has only boil time and reference text. "Use 80 g of my Citra" can only be a sentence. `l-create-adv.png`
9. **Brew gate message names things that are present (both).** A blank or Citra-only recipe says "Add equipment, a fermentable and a yeast to brew this" although equipment is preselected. `l-from-citra.png`
10. **Home workbench has no way to keep what you tuned (both).** Move the sliders on `/`; there is no "Start from this" on the card. `so-home.png`
11. **Home, Sign in button touches the workbench card (v2, seen at 393 and 360).** No gap. `so-home.png`, `md2.png`
12. **"Yeast" line headlines the attenuation in Edit (v2).** "75 % attenuation" is set as large as a malt amount; the yeast name is small. `a-edit.png`
13. **Scaling leaves odd amounts (both).** 23 to 20 L gives 15.7 g, 34.8 g, 3.83 kg in the recipe and brew day. Not checked: whether Round amounts was offered in this flow.
14. **Styles are empty for a new user (both).** "No style" is the only option and a grey box says to add one in the library. Known from the earlier run (#13).
15. **Developer wording in the conflict notice (both).** "...the replaced version is saved on the server first, though the app can't show it yet." Long, and it sits above the recipe on the reading view. `n360-_recipes_id.png`
16. **European units (both).** Custom malt asks for sugar yield in PPG; crystal malts are named in °L while colour is EBC.
17. **New look switch is hard to find for going back (v2).** Account, then the closed "Details" row. `a-account-open.png`

## Checked and fine
- Start from this, sign in, land in own copy: from a starter and from an ingredient page.
- Numbers appear without visiting Equipment first; batch-size change offers to scale; creator rationale is kept as Notes. These were earlier findings.
- Picker keyboard flow, "Add it as your own ingredient", water profile and salts, fit to target, substitution, two tabs, two-device conflict and Compare, archive, delete recipe.
- v2 brew day: one step at a time, ticks survive reload, dry hop says when. Best screen in the app.
- Sweep at 360 px and dark mode: no horizontal scroll, clipping, targets under 44 px or axe violations on the pages visited.
- The menu closes on Escape. Tab order on the batch and recipe pages reaches the controls.

## Playwright, full run (once)
362 passed, 2 failed, 10 skipped, 3.3 min. Both failures are `e2e/recipe-editor-keyboard.spec.ts:90` (projects `chromium` and `chromium-new-look`), "select[id$=-use] never reached hopStand", the known macOS failure.

## Not tested
Real recipe model, Google sign-in, real phones, Safari/WebKit, Linux fonts, screen reader, full keyboard-only journeys, wake lock, offline and outbox recovery, session expiry, a batch on a tap and Display mode, print output, library edit/delete and custom styles, Download my data, Delete account, performance. Timers: brew day has none (known). Number parity is out of scope. v1 was compared only on batch, recipe, editor order, dashboard, shopping list, menu and the signed-out starter, ingredient and home pages.
