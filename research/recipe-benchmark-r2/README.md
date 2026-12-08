# Recipe-generation benchmark, round 2

> Status: **partial run done** (2026-12-08): Haiku 5.5, DeepSeek V4-Pro and Flash, N=3, $0.44. Results in [`findings.md`](findings.md). Opus, Sonnet and GPT not run. **Decision: DeepSeek Flash** suggests ingredients and methods; the calc engine computes every number. Paused.

## Goal

Find out which LLM is worth using for Krausenbrew's deferred v2 AI features ([ADR 0006](../../docs/phase-3/adr/0006-ai-pipeline-deferred.md)): "design a recipe" and "recipe from leftover hops". The question is not "which model writes the nicest prose". It is: **given the invariant that the calc engine owns every number, which model proposes ingredients and process that land on target once the numbers are computed?**

## About round 1

No round-1 brewing benchmark was found. Searched on 2026-12-02: this repo (`wiki/`, `docs/`, `docs/phase-2/`, all files), `git log --all`, the sibling project `/Users/ilmariv/liesi` (read-only), and `~/.claude/projects/*/memory`. The repo mentions "benchmark" only as "Grainfather is the benchmark" and as a calc-engine performance test.

The closest prior work is liesi's **cooking** bake-off (`liesi/docs/model-bakeoff-pad-see-ew.md`, 2026-08-06): one brief ("pad see ew with chicken"), n=1 per model, DeepSeek V4-Pro/V4-Flash, GPT-5.6 Terra/Luna and Claude Haiku 4.5, scored by hand on format, readability, clearness, inspiration and correctness. DeepSeek V4-Pro wrote the best recipe; Haiku 4.5 failed on well-formedness. Its own conclusion: "One brief is not a rate." If round 1 was a chat-based comparison outside the repo, its prompts and results aren't recorded anywhere a session can read ([[docs-in-repo]]), so round 2 can't be compared with it directly.

What round 2 takes from that bake-off:
- **Repeat each case** (N=5 by default), so the result is a rate with a spread, not one sample.
- **Put the same constraints on every vendor.** No vendor gets JSON mode or constrained decoding. Schema validity measures prompt-following, and liesi showed that it separates models.
- **Score deterministically wherever possible**, and keep hand-reading for what code can't judge.

## The invariant, applied to the benchmark

[[calc-engine-owns-the-numbers]]: an LLM may propose ingredients and process, never a number. So:

1. The model returns ingredients (catalogue ids + kg; hop variety, lot alpha acid, grams, use, time), yeast and process as JSON ([`prompts/schema.json`](prompts/schema.json)).
2. [`brewcalc.py`](brewcalc.py) computes OG, FG, ABV, IBU (Tinseth), colour and mash/sparge volumes for the Brew Monk 30 L profile.
3. Only computed values are scored against the targets.
4. The model also returns `self_estimate` (OG, FG, ABV, IBU, SRM). It is **never scored as a result**. It is used only to measure how far the model's own numbers are from the computed ones, which is the evidence for the invariant. The product prompt will not ask for it.

`brewcalc.py` is a **benchmark tool, not the product engine**. The product engine is `packages/brew-calc` (#7, TypeScript). It was written clean-room from [`formula-catalogue.md`](../../docs/phase-2/formula-catalogue.md) and the fixture README. Nothing came from `grainfather-engine.md`, which wasn't opened. Three calibrations came from testing against the golden fixtures: Tinseth pellets ×1.1 and first-wort hops at full boil time ×1.1 (both listed in catalogue §2.1 and §2.6 as variants; the fixtures show Grainfather applies them), and the FG mash window **59–72.5 °C** with the lowest step (fixture README). The catalogue's §1.5 still says 62.5–72.5 °C; **that line is stale** and should be corrected when #7 is built.

## Models

Model IDs and prices were looked up on 2026-12-02. Prices are USD per million tokens.

| Model | Provider | Endpoint | In / Out | Source |
|---|---|---|---|---|
| `claude-opus-5-5` | Anthropic | `POST https://api.anthropic.com/v1/messages` (`anthropic-version: 2023-06-01`) | 4 / 20 | [Models overview](https://platform.claude.com/docs/en/about-claude/models/overview) |
| `claude-sonnet-5-5` | Anthropic | same | 2 / 10 | same |
| `claude-haiku-5-5` | Anthropic | same | 0.10 / 0.50 | same; added 2026-12-08 |
| `gpt-6.2-astra` | OpenAI | `POST https://api.openai.com/v1/responses` | 8 / 40 | [OpenAI models](https://developers.openai.com/api/docs/models) |
| `gpt-6.2-sol` | OpenAI | same | 2 / 10 | same |
| `deepseek-v4-pro` | DeepSeek | `POST https://api.deepseek.com/chat/completions` | 1.32 / 3.96 (peak; off-peak half) | [DeepSeek pricing](https://api-docs.deepseek.com/quick_start/pricing) |
| `deepseek-flash` | DeepSeek | same | 0.30 / 1.20 (peak) | same; `deepseek-v4-flash` is retired and aliased to this model |

Every model runs with its provider's default reasoning. Opus 5.5 has adaptive thinking that is always on, and DeepSeek has thinking on by default. No temperature is sent, because reasoning models may reject it. `max_tokens` is 16,000 everywhere. The family mix matches liesi's bake-off, so the two can be read side by side.

## Cases ([`prompts/cases/`](prompts/cases))

| Case | What it stresses | Targets |
|---|---|---|
| `mimic-paulaner-hefe`: clone Paulaner Hefe-Weissbier Naturtrüb | Recall of a real beer; ≥ 50 % wheat; a wheat yeast at the right temperature; low bitterness | **Brewery-published:** original wort 12.5 % → OG 1.0505 ± 0.002; ABV 5.5 ± 0.3 ([paulaner.com](https://paulaner.com/our-products/weissbier); retail labels agree). IBU 10–16 and SRM 3–6 are **judgement calls**: the brewery publishes neither, and third-party IBU figures disagree (12, 16, 18). BJCP 10A ranges for the rest. Knowledge bonus: Herkules hop; dark wheat or Munich malt (both named by the brewery). |
| `design-german-pils`: BJCP 5D from the style alone | Narrow OG and colour window, real bitterness, a lager yeast fermented cold | BJCP 5D vital statistics ([bjcp.org](https://www.bjcp.org/style/2021/5/5D/german-pils/)) |
| `constrained-leftover-apa`: 18B from the freezer | Hop and malt inventory limits; lot alpha acids that must be copied, not invented; the crystal malt is missing and must be substituted | BJCP 18B ([bjcp.org](https://www.bjcp.org/style/2021/18/18B/american-pale-ale/)); inventory in the case file |

BJCP vital statistics are used under the BJCP's excerpt allowance (names, numbers, parameters; see `docs/phase-2/standards.md` §2), and no style text is copied. No round-1 cases could be repeated, because none were found.

## Prompts

- [`prompts/system.md`](prompts/system.md): one shared system prompt for all vendors. `run.py` fills in the fermentable ids (from [`catalogue.json`](catalogue.json)), the yeast type ids and the JSON schema. About 4,800 characters.
- The user message is the case's `user_prompt`, written the way the brewer would type it.
- The catalogue is generic and benchmark-only. Fermentables use rounded textbook-typical extract and colour; hops and yeasts use typical ranges. None of it comes from Grainfather's database or a supplier sheet ([ingredient-data-sources.md](../../docs/phase-2/ingredient-data-sources.md) §6.7). Equipment is the user's own Brew Monk 30L profile from `gf-user-recipes.json`: 23 L, 0.2 L losses, 3.6 L/h boil-off, 79.4 % efficiency, 2.7 L/kg, 7 L dead space, 35 L mash tun.

## Scoring rubric ([`score.py`](score.py)), 100 points per response

| Part | Points | How |
|---|---:|---|
| **Schema gate** | 0 or continue | Must parse as JSON and match the schema exactly. Unknown fermentable or yeast-type id → 0, because the engine can't compute it. JSON wrapped in prose or fences is parsed, but the total is ×0.9. |
| **Numbers** | 40 | Computed OG, FG, ABV, IBU, SRM, 8 points each. Inside the target or style range = full marks. Outside, marks fall linearly to 0 at one range-width away (2×tol for point targets). `in_style` records whether all five are in the BJCP range. |
| **Realism** | 20 | Fermentable ids exist; hop varieties exist (with aliases); hop alpha within the variety's typical range ±1; yeast product is a real strain of the declared type. |
| **Process** | 20 | Mash temps 35–80 °C with a 62–72.5 °C step, total 30–150 min; boil 45–120 min; primary fermentation inside the yeast type's range, no step more than 6 °C above it, cold crash only at the end, 7–70 days; whirlpool temperature given; grain fits the 35 L mash tun; kettle hops ≤ 250 g. |
| **Constraints** | 20 | 75 % case rules (allowed yeast types, ≥ 50 % wheat, malt and hop inventory amounts, lot alpha copied ±0.05, yeast from stock), 25 % knowledge (expected hops and malts present). |
| **Self-estimate** | reported, not scored | Absolute error of the model's own OG/FG/ABV/IBU/SRM against the computed values. A hit is within ±0.002 SG, ±0.3 % ABV, ±max(3, 10 %) IBU, ±1 SRM. |

Per model, `summary.md` reports: runs, schema-valid rate, mean / SD / min total, mean per part, all-five-in-style rate, mean self-estimate hits, cost and p50 latency. Raw responses and per-response scores go to `results/<timestamp>/raw/`.

**What the rubric can't judge**, and so needs a human read of the top responses: whether the beer would taste like Paulaner, whether the `notes` are useful, and whether a substitution is clever or merely legal.

## How to run

```sh
cd research/recipe-benchmark-r2
python3 -m unittest -v test_benchmark   # calculator vs golden fixtures, scorer, runner (offline)
python3 run.py --dry-run                # builds every request, scores the hand-written samples, no network
python3 run.py --estimate               # cost estimate for the selected models / cases / N
python3 run.py --check-keys             # set/missing per provider; never prints values
python3 run.py --confirm-spend          # the real run: all 6 models x 3 cases x N=5
python3 run.py --models claude-sonnet-5-5 deepseek-v4-pro -n 3 --confirm-spend   # a subset
```

Only Python 3 stdlib (`urllib`) is used, with no installs. Keys are read only from `ANTHROPIC_API_KEY`, `OPENAI_API_KEY` and `DEEPSEEK_API_KEY`, sent only in request headers, redacted in all printed output, and never written to disk. The real run refuses to start (exit 2) if a selected provider's key is missing, and (exit 3) without `--confirm-spend`.

## Cost estimate

The assumptions are deliberately pessimistic: about 1,350 input tokens per call (characters ÷ 4) and **6,000 output tokens per call including reasoning**. That output figure is a guess; reasoning length is the main unknown.

| Model | Calls (N=5) | USD |
|---|---:|---:|
| claude-opus-5-5 | 15 | 1.88 |
| claude-sonnet-5-5 | 15 | 0.94 |
| gpt-6.2-astra | 15 | 3.75 |
| gpt-6.2-sol | 15 | 0.94 |
| deepseek-v4-pro | 15 | 0.38 |
| deepseek-flash | 15 | 0.11 |
| **Total** | **90** | **≈ 8.00** |

The worst plausible case, at 16,000 output tokens on every call, is about $21. DeepSeek off-peak (outside 01–04 and 06–10 UTC on weekdays) halves its share. The actual cost is computed from the returned usage and written per call.

## Proof

```text
$ python3 -m unittest test_benchmark
Ran 23 tests ... OK
golden OG: 43/43 within ±0.001
golden FG: 43/43 within ±0.002
golden colour: 43/43 within ±1 EBC
golden IBU: 42/43 within ±1 or ±3 %; misses [561365]
```

The calculator is checked against all 43 of the user's Grainfather recipes (expected values = live web engine, with `live-engine-overrides.json` applied), plus the catalogue's `GF-DOC-IBU-01` and `GF-DOC-VOL-01/02` oracles. The one IBU miss (561365, Winter Strong Ale, about 6 % low) is unexplained. It is a reason why `brewcalc.py` stays a benchmark tool and isn't a reference for #7.

```text
$ python3 run.py --dry-run
Built 90 requests (6 models x 3 cases x N=5); no network call made.
Sample constrained-leftover-apa: total 100.0/100 | computed og 1.0564, fg 1.0111, abv 5.9459, ibu 30.1896, srm 5.0685 | self-estimate hits 2/5
Sample design-german-pils: total 91.58/100 | computed og 1.0493, fg 1.0059, abv 5.6986, ibu 35.9512, srm 3.3003 | self-estimate hits 3/5
Sample mimic-paulaner-hefe: total 99.34/100 | computed og 1.0521, fg 1.0078, abv 5.8246, ibu 14.967, srm 4.4642 | self-estimate hits 3/5
Dry run OK
```

The dry run replaces `urllib.request.urlopen` with a function that raises, so any network call would fail it. Each sample is wrapped in each provider's response shape and passed through that provider's parser before scoring. The hand-written samples already show the point of the benchmark. The Pils sample's FG comes out at 1.0059: its 63 °C rest raises attenuation under the lowest-step rule, so ABV lands at 5.7, above the 5D range. That is invisible from inside the recipe text, and the sample's own self-estimate (5.0 %) misses it.

## Limits

- Three cases, about 15 calls per model. That is enough to rank, not to quote a pass rate with confidence.
- Hop alpha and yeast attenuation come from a generic catalogue. A real brewer's lot values would move the numbers.
- The Paulaner IBU and colour windows are judgement calls; only OG, ABV and the grist names are published.
- The real run hasn't happened. The "set" credential status only means the variables exist, not that the keys are valid or funded.
