# Recipe creator: plan for an answer in 3 seconds

Measured 2026-12-27. Plan only; nothing here is implemented.

## Answer

**3 seconds for the whole recipe is realistic.** Streaming and a two-stage response are not needed to reach it.

Today the model call takes about 8 s (median 8.1 s, range 5.2 to 13.8 s). The main cause is a default we never set: DeepSeek runs in thinking mode at high effort unless told otherwise, and `lib/recipe-gen/deepseek.ts` sends no `thinking` key. The second cause is the amount of text we ask for.

With thinking off and a smaller intent, the same model answered in 1.1 s (median of 24 calls, slowest 1.5 s), and all 24 drafts passed the validator and the engine with no findings. Those checks are narrower than today's; see [Quality](#quality).

**Recommended path:** steps 0 to 3 below. Target: 95 % of drafts on screen within 3 s of pressing Generate.

## Where the time goes now

Order of work in `POST /api/recipes/generate` (`handler.ts`):

| Step | Time | Basis |
|---|---|---|
| Browser to the function in Washington (`iad1`) and back | about 0.3 s from Finland | measured: 401 reply, 0.20 to 0.59 s, 6 requests |
| Sign-in check, `reserve_generation`, load equipment and library, `complete_generation`: 4 round trips in sequence to Supabase in London (`eu-west-2`) | about 0.3 to 0.5 s | **estimate** from the distance; the two generation functions average about 18 ms and 6 ms of SQL time |
| **DeepSeek call** | **8.1 s median, 13.8 s worst** | measured, 12 calls |
| Validate, resolve, solve, compute | usually under 1 ms, 29 ms worst | measured |
| Second DeepSeek call, only on `target-miss` or an unknown id | about another 8 s | 0 of 4 production drafts; 1 of 12 benchmark drafts would have triggered it |

Everything except DeepSeek adds up to under 1 s.

Inside the DeepSeek call (medians): 0.5 s to the first token, then 1,699 output tokens at about 230 tokens per second. 885 of those tokens are hidden reasoning, so the first character of the JSON arrives at 5.1 s. The rationale then runs to 922 characters.

Current settings: `deepseek-flash`, JSON mode, no streaming, `max_tokens` 8192, no `thinking` or `reasoning_effort`, 60 s timeout per call, at most one retry, route limit 150 s.

### Production

No production duration exists. `recipe_generation` has no duration column, Vercel Hobby keeps runtime logs for 1 hour, the observability API refused access (403), and the Supabase logs held no matching requests.

The table does hold token counts for the four production drafts. At the benchmark speed they imply these model times (**estimates**):

| Draft | Output tokens | Rationale | Estimated model time |
|---|---|---|---|
| 12 Dec | 1,075 | 1,199 characters | 5 s |
| 18 Dec | 1,712 | 1,183 | 8 s |
| 18 Dec | 3,322 | 630 | 15 s |
| 19 Dec | 2,130 | 1,327 | 10 s |

## Benchmark

Six prompts from `lib/recipe-gen/eval/prompts.ts` (pale ale, pils, bitter, stout, West Coast IPA, Kölsch), real calls to `deepseek-flash`, each draft run through `validateIntent` and `assembleRecipe`. Times are for the model call only, in seconds. Cost is at the peak list price with no cache discount.

| Variant | Calls | First JSON | Median | Slowest | Output tokens | Rejected by validator | Cost per draft |
|---|---|---|---|---|---|---|---|
| A. Today | 12 | 5.1 | **8.1** | 13.8 | 1,699 | 0 | $0.0026 |
| B. `reasoning_effort: "low"` | 12 | 5.7 | 8.2 | 12.0 | 1,744 | 0 | $0.0024 |
| C. Thinking off, same prompt | 12 | 0.5 | **3.4** | 3.9 | 628 | 2 | $0.0012 |
| D. C + two-sentence text, minified JSON | 12 | 0.5 | **1.9** | 2.6 | 375 | 1 | $0.0009 |
| E. C + small intent (malts, hops, yeast, targets, intro) | 12 | 0.5 | **1.2** | 1.4 | 160 | 1 | $0.0005 |
| **G. E, with the app setting hop bitterness shares and no colour target** | 24 | 0.4 | **1.1** | 1.5 | 147 | 0 | $0.0004 |
| F. Pick one of the six starters, write an intro | 12 | 0.4 | 0.9 | 1.0 | 70 | not assembled | $0.0002 |

Limits of this benchmark:

- It ran from a laptop in Finland on a Sunday, outside DeepSeek's peak hours (01:00 to 04:00 and 06:00 to 10:00 UTC on weekdays). Weekday peak speed and speed from Vercel are not measured.
- 12 calls per variant show the size of the effect, not a reliable 95th percentile.
- No clone, reference-text, freezer-hops or refusal prompts were included.

## Options, ranked

| # | Option | Saves (median) | Effort | Cost | Quality risk | How to measure |
|---|---|---|---|---|---|---|
| 1 | Turn thinking off (`thinking: { type: "disabled" }`) | 4.7 s | one line and its test | halves it | Medium: 2 of 12 drafts rejected, all for one fixable reason (below) | eval harness, before and after |
| 2 | Cut the text: a two-sentence intro, no separate rationale | 1.4 s | small | lower | Low; the owner asked for it | intro length and output tokens per draft |
| 3 | Small intent: the model chooses, the app fills in the process | 0.8 s | medium: new schema, expander, tests | lower | Medium: process rules become ours | eval harness; findings per draft |
| 4 | Run functions in London (`"regions": ["lhr1"]` in `vercel.json`) | 0.3 to 0.5 s, estimate | one line | none on Hobby (one region allowed) | None for recipes. Affects every route; DeepSeek speed from London is unmeasured | step timings, before and after |
| 5 | Avoid the retry: repair known faults in code | about one model call, on the drafts that retry | small | lower | Low | `retry_count` and rejection rate |
| 6 | Stream the intro first | Total unchanged; the intro could show at about 0.8 s of model time instead of 1.1 s | medium: route, client, partial JSON | none | Low, but adds failure states | time to first text |
| 7 | Pick a starter and adapt it | 0.2 s more than option 3 | medium, plus many more starters | lowest | **High today**: the six starters include no stout or bitter, so those prompts got a brown porter | share of picks in the right style |
| 8 | Prompt caching | about 0 | none; already automatic | input up to 50 times cheaper on a hit | None | `prompt_cache_hit_tokens` |

Not recommended:

- **`reasoning_effort: "low"`** (B): no faster than today.
- **`deepseek-v4-pro`**: the only other chat model on DeepSeek's price list, at over three times the output price. Not timed.
- **Options 6 and 7 now**: once the whole recipe takes under 2 s, streaming saves about 0.3 s, and starters need a much larger set.

## Quality

All four rejected drafts (C, D and E) failed the same way: the model gave a hop stand a bitterness share of 0, which the validator refuses. A rejected draft returns an error with no retry, so **option 1 must not ship without a fix for this**. G fixes it by having the app assign the shares from each addition's time.

G's 24 clean drafts are not proof of better recipes:

- G sets no colour target, so it cannot miss one. Impossible colour targets caused most of the findings in A to E.
- G uses one fixed mash (67 °C, 60 min) and one boil time (60 min), and leaves fermentation empty. The real version must fill these in.
- Nobody has judged the drafts as beer. One pils came back with 5 % crystal malt, which a brewer may question.

## Recommended path

**Step 0. Record timings.** Add `duration_ms` and `model_ms` to `recipe_generation` and set them in `complete_generation`. Record DeepSeek's reasoning and cached tokens in the same change. Applying the migration to the hosted database needs the owner's OK.

**Step 1. Quick win: thinking off and short text (options 1, 2, 5).** Tell the model that every hop except a dry hop needs a share above 0, and repair a 0 in code before validation. Lower `max_tokens` to about 1,500 and the timeout to about 10 s. Expected model time: about 1.9 s. This can ship before the creator is reworked.

**Step 2. Small intent, together with the reworked creator (option 3).** The brewer's selections replace the number inputs and do part of the model's work:

| Selection (example) | Used by |
|---|---|
| Beer style | model: malts, hops, yeast |
| Dry-hopped: yes or no | app: "no" removes dry-hop lines, "yes" applies the default rate for the style family |
| Bitterness: soft, balanced, firm | model, in words |
| Strength: light, standard, strong | model, in words |
| Body: dry, medium, full | app: mash temperature |

The model returns a name, a two-sentence intro, style, malts with percentages, hops with role and time, yeast, and OG and IBU aims. The app adds the boil time, mash steps, fermentation steps by yeast type, and hop bitterness shares. The full intent is then built in code and goes through today's `validateIntent` and `assembleRecipe`. Expected model time: about 1.1 s.

Ask the selections in the form, before the model call. A clarifying question from the model would add a second call.

**Step 3. Move functions to London (option 4).** Test on a preview first, and compare the DeepSeek call as well as the database steps.

| | Today | After step 1 | After steps 2 and 3 |
|---|---|---|---|
| Model call, measured median | 8.1 s | 1.9 s | 1.1 s |
| Everything else, estimate | 0.6 to 0.8 s | 0.6 to 0.8 s | about 0.3 s |
| **On screen, estimate** | **about 9 s** | **about 2.7 s** | **about 1.4 s** |

After step 1 the slowest drafts would still pass 3 s (slowest measured call 2.6 s, plus the rest). Steps 2 and 3 provide the margin.

## The engine still computes every number

Nothing here moves a calculation to the model. As today, it proposes ingredients, proportions and aims for OG and IBU; `brew-calc` computes the amounts and every figure shown.

The new default rules (bitterness share by addition time, mash temperature by body, fermentation steps by yeast) are process choices written by us. They need a decision record in `wiki/decisions/` and a brewer's check, like the dry-hop guidance table.

## Acceptance

1. `npm run eval:recipes -- --model deepseek-flash`, extended to at least 3 runs per prompt: median model time under 1.5 s, 95th percentile under 2.5 s, no validator rejections on the draft prompts. The clone, leftover-hops and impossible-lager prompts still behave as they do today.
2. The same run once in weekday peak hours.
3. In production, over the first 20 drafts: 95th percentile of `duration_ms` under 2.7 s, which leaves 0.3 s for the network.
4. The owner compares six drafts from today's version with six from the new one, without knowing which is which.

If peak-hour results miss the target, add streaming (option 6) next.

## Sources

DeepSeek API docs, read 2026-12-27: [models and prices](https://api-docs.deepseek.com/quick_start/pricing), [thinking mode](https://api-docs.deepseek.com/guides/thinking_mode), [chat completion](https://api-docs.deepseek.com/api/create-chat-completion), [JSON output](https://api-docs.deepseek.com/guides/json_mode), [context caching](https://api-docs.deepseek.com/guides/kv_cache). Vercel: [function regions](https://vercel.com/docs/functions/configuring-functions/region).
