# Equipment

Equipment (#10): `/equipment` (signed in) edits the owner's `equipment_profile` document row (`supabase/migrations/`, ADR 0002 shape, check constraints on `body`), seeded from the Brew Monk 30L preset in `lib/equipment/` (proven equal to the golden fixture by a unit test) and previewing volumes from `@krausenbrew/brew-calc`. Its DB-to-engine integration test (`lib/equipment/integration.test.ts`) and `e2e/equipment.spec.ts` skip without Supabase env vars and run in the `supabase` CI job.

## Largest pre-boil volume (#294)

`maxPreBoilL` is the one optional field of the body. The preset has 30 L. A profile saved before the field existed has none, shows "not set" and raises no volume [warning](warnings.md) until the brewer enters it. No migration: the column is `jsonb`, and the value's range is checked in `validateBody`, not by a database constraint.

## Created on first use elsewhere (#182)

Besides `/equipment`, the recipe page and the signed-in dashboard create the Brew Monk preset profile through `loadOrCreateProfile` when the user has none (`listEquipmentOrCreate`, see [Recipes](recipes.md)). Nothing else inserts profiles.

## New look

With the `ui` cookie at `2` ([New look switch](navigation.md#new-look-switch)), `page.tsx` puts the page in the v2 shell and `EquipmentForm` lays it out essentials first: batch size, efficiency, Save and the volumes preview, then the other five fields in two disclosures (Mash, Boil and transfer) that are closed on load and count their values or changes, then Reset all to preset. A failed save opens the disclosures that have errors, and editing removes the "Saved." message. State, validation and the save path are the same code as v1 (`equipment-v2.module.css`, `equipment-v2.test.tsx`).
