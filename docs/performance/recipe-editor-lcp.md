# Recipe editor LCP (#210)

## Cause

On the base commit (`7969376`), one Lighthouse run of `/recipes/:id` (390 px, slow 4G, 4x CPU, local Supabase) reported:

| | base | now |
|---|---|---|
| First contentful paint | 918 to 931 ms | 630 to 1001 ms |
| LCP | 3171 to 3244 ms | 630 to 1001 ms |
| LCP element | `h1.title` ("Performance ale") | the same `h1` |

The LCP element is the recipe name in the header. The server HTML held only "Opening your recipe…" (`lockState` starts as `"acquiring"`, so the server render and the first client render return that paragraph), which gave the 0.9 s first paint. The `h1` and the recipe view were rendered only after hydration, `createDocLock` reporting `held`, and the IndexedDB outbox open. Under 4x CPU that chain, behind about 261 KB of JavaScript, put the `h1` at roughly 3.2 s. The hypothesis in the spec was right; no outbox or lock behaviour is involved in the fix.

## Fix

While the lock is `acquiring`, or `held` with the outbox still opening, `RecipeEditor` renders the server row (`readOnlyBody`, the same body the blocked state uses) inside the disabled `ReadOnlyFrame`, with the batch and delete sections read-only, no save status and no lock notice. The `h1` and `RecipeView` are therefore in the server HTML. When the outbox opens, the same tree becomes editable with the outbox body; the header element is not remounted, so the heading focus and the single status region are unchanged. With no server row (a new recipe not yet synced) the page still shows "Opening your recipe…".

The lock, outbox, conflict, delete and re-auth code is untouched. Nothing is editable until the lock is held: the frame is a disabled `fieldset` and the gate has no body, so no edit reaches the outbox.

## Result

`npm run perf`, median of 3: LCP 945 ms (was 2868), CLS 0, TBT 63 ms. See [baseline.md](baseline.md).
