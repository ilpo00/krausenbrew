# #10 Equipment profile with a Brew Monk 30 L preset

> Issue #10 · M3 · area:recipe · size:m · Status: **high-level**

## Summary
- One editable equipment profile per brewer in v1, prefilled from a Brew Monk 30 L preset. The data model allows many profiles (v1.1 re-scaling).
- Preset values come from the user's **own** Grainfather equipment profile, stored inside the fixtures (41 of 43 recipes use "Brew Monk 30L"). They don't come from Grainfather's database.
- Changing the profile recalculates the open recipe through the calc engine.

## Purpose
Capability #2. Every volume and gravity depends on it (catalogue §4), and v1.1 sharing depends on profiles being first-class.

## Behaviour
- Fields: batch size, boil-off (L/h), post-boil losses (trub/chiller), mash-tun dead space, mash water ratio (L/kg), grain absorption (L/kg), efficiency, boil temperature, grain temperature, kettle diameter, cooling method. These are the inputs #7 needs. The final list is whatever #7's `EquipmentProfile` type requires, nothing more.
- On first sign-in, a profile is created from the preset. Every field is editable, and the brewer can reset to the preset.
- A recipe references a profile. Editing the profile recalculates every recipe that uses it on next view. Recipes don't copy profile values.

## Data touched
New table `equipment_profiles` (owner, name, fields above, `preset_key`), with RLS per #9. `recipes.equipment_profile_id` foreign key (the column lands with #12, or here if #12 isn't merged yet; the migration order is decided at intake).

## Dependencies
#7 (profile type, volume functions), #9 (owner and RLS). #12 for the "open recipe" part of criterion 2.

## Acceptance criteria
1. A new user gets a profile prefilled from the Brew Monk 30 L preset and can edit every field. Verify: an e2e test signs up a fresh test user and asserts each field's preset value and an edit round-trip.
2. Changing the profile recalculates the volumes and gravities of an open recipe. Verify: an e2e test changes boil-off and compares the displayed pre-boil volume and OG with the calc-engine output for the same inputs.
3. Profiles are their own table referenced by recipes. Verify: the migration creates `equipment_profiles` and a foreign key from `recipes`.
4. The preset values equal the `equipment_profile` object of a "Brew Monk 30L" recipe in `gf-user-recipes.json`. Verify: a unit test reads the fixture and compares. *(added: makes provenance testable)*
5. With the preset applied, golden recipe parity still holds when recipes are computed through the stored profile. Verify: an integration test runs 3 fixture recipes through DB → engine. *(added)*

## Left to M2
Where the profile is edited (its own page or a panel in the editor), field grouping and help text, and whether advanced fields (kettle diameter, cooling) are hidden by default.

## Open questions
1. Two fixture recipes have no equipment profile. Are they pre-equipment legacy? They don't affect the preset.
2. Shrinkage (catalogue §4.4) stays off for the preset, matching Grainfather. Should custom profiles get a shrinkage field in v1? Recommendation: no, since there's one profile in v1.
