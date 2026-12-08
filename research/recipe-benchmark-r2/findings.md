# Round 2 findings: Haiku 5.5, DeepSeek V4-Pro, DeepSeek Flash

Run 2026-12-08, `results/2026-12-08T145648/`. 3 models × 3 cases × N=3 = 27 calls, all succeeded. Total spend: **$0.44**. Opus, Sonnet and the GPT models were not run.

## Ranking

| Model | Mean / 100 | SD | Min | Paulaner | Pils | APA | All 5 in style | $/call | p50 latency |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| deepseek-v4-pro | 89.6 | 7.9 | 79.0 | 80.8 | 88.7 | 99.2 | 2/9 | $0.041 | 123 s |
| claude-haiku-5-5 | 89.5 | 8.6 | 77.5 | 80.5 | 88.1 | 99.8 | 0/9 | $0.002 | 17 s |
| deepseek-flash | 88.9 | 5.8 | 81.4 | 85.5 | 85.7 | 95.6 | 0/9 | $0.006 | 19 s |

**The scores are a tie.** The models are 0.7 points apart and the SD is 6–9 with n=9. The real differences are cost and latency: Pro costs 20× as much as Haiku and takes 7× as long, and gains nothing on score.

All 27 responses were strict, schema-valid JSON. All three models scored full process marks, and realism was full except for one Pro run. The liesi bake-off saw a well-formedness failure; it did not happen here.

## Computed vs self-estimated numbers

Mean absolute error of each model's own estimate against `brewcalc.py`:

| Model | OG | FG | ABV (%-pts) | IBU | SRM | Hits /5 |
|---|---:|---:|---:|---:|---:|---:|
| claude-haiku-5-5 | 0.0066 | 0.0011 | 1.03 | 1.5 | 0.76 | 2.6 |
| deepseek-v4-pro | 0.0040 | 0.0024 | 0.75 | 2.4 | 0.58 | 2.1 |
| deepseek-flash | 0.0046 | 0.0026 | 0.94 | 2.2 | 0.51 | 2.3 |

Each model's own ABV figure is off by 0.75–1.0 points on average. That is enough to put a beer out of style without the recipe text showing it. This is direct evidence for [[calc-engine-owns-the-numbers]]: shown as product numbers, the LLMs' own figures would be wrong about half the time.

## Notable failures

1. **OG and ABV overshoot in every model and every case.** This is the main reason the Paulaner and Pils scores are low. The cause is partly the benchmark itself: `prompts/system.md` names the Brew Monk but never states its **79.4 % efficiency**. The models build grists for a more typical ~72 % and land 0.004–0.008 SG high. The Numbers part therefore measures the missing equipment data as much as model skill.
2. **Pils FG too low (DeepSeek, both sizes).** The models chose low saccharification rests (≈63 °C). Under the lowest-step attenuation rule these give FG 1.005–1.006, which pushes ABV above the 5D range. The hand-written sample made the same mistake.
3. **Paulaner knowledge was weak.** No model picked Herkules. Haiku never named the dark wheat or Munich malt (knowledge 0/3). The DeepSeek models got it right in 5 of 6 runs. One Haiku run fell below 50 % wheat.
4. **One Pro Pils run used a hop variety missing from the catalogue** (realism −).
5. **Flash's APA came out too dry** in all 3 runs (FG 1.007–1.009, ABV 6.4–6.6). Its recipes were valid but overshot the target.

## Decision (user, 2026-12-08)

**DeepSeek Flash is the v2 recipe-suggestion model.** Its job is to suggest ingredients and methods only. The calc engine computes every number. The benchmark is paused; round 2b below is optional.

## Recommendation for the v2 AI recipe generator (ADR 0006)

- **Shortlist Claude Haiku 5.5 and DeepSeek Flash; drop DeepSeek V4-Pro.** Pro scores no higher at roughly 20× the cost and 2 minutes per answer, which is too slow for an interactive "design a recipe" flow. Haiku is the cheapest and fastest and produces strictly valid JSON. Flash has the tightest spread and better style knowledge (Paulaner).
- **Have the engine fit the grist; don't make the model hit OG.** The OG overshoot is systematic, so the v2 flow should be: the LLM proposes grain *proportions*, hops and process, then the calc engine scales the grist to the target OG on the user's own equipment profile. That makes the efficiency problem go away and keeps every number deterministic. If the prompt still gives kilograms, it must include the user's efficiency and boil-off.
- **Lint process choices that move the numbers** (mash step temperature vs target FG) in the engine, and show them to the user. Don't trust the model to reason about them.
- **Before choosing, run round 2b** with the efficiency added to the prompt (≈$0.30 for these three models), plus Sonnet 5.5 at N=3 (≈$0.55) as a quality reference. The current data can't separate Haiku and Flash.

## Limits

n=9 per model ranks cost and latency, not quality. The Paulaner IBU and colour windows are judgement calls. No human tasting read has been done yet. The README asks for one on the top responses.
