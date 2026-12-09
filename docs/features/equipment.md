# Equipment

Equipment (#10): `/equipment` (signed in) edits the owner's `equipment_profile` document row (`supabase/migrations/`, ADR 0002 shape, check constraints on `body`), seeded from the Brew Monk 30L preset in `lib/equipment/` (proven equal to the golden fixture by a unit test) and previewing volumes from `@krausenbrew/brew-calc`. Its DB-to-engine integration test (`lib/equipment/integration.test.ts`) and `e2e/equipment.spec.ts` skip without Supabase env vars and run in the `supabase` CI job.

## Created on first use elsewhere (#182)

Besides `/equipment`, the recipe page and the signed-in dashboard create the Brew Monk preset profile through `loadOrCreateProfile` when the user has none (`listEquipmentOrCreate`, see [Recipes](recipes.md)). Nothing else inserts profiles.
