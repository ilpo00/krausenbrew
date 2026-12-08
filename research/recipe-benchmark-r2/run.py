#!/usr/bin/env python3
import argparse
import json
import os
import statistics
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

import score

ROOT = Path(__file__).resolve().parent
DRY_RUN_KEY = "DRY-RUN-NO-KEY"
ASSUMED_OUTPUT_TOKENS = 6000
MAX_OUTPUT_TOKENS = 16000

PROVIDERS = {
    "anthropic": {"env": "ANTHROPIC_API_KEY", "url": "https://api.anthropic.com/v1/messages"},
    "openai": {"env": "OPENAI_API_KEY", "url": "https://api.openai.com/v1/responses"},
    "deepseek": {"env": "DEEPSEEK_API_KEY", "url": "https://api.deepseek.com/chat/completions"},
}

MODELS = {
    "claude-opus-5-5": {"provider": "anthropic", "in": 4.0, "out": 20.0},
    "claude-sonnet-5-5": {"provider": "anthropic", "in": 2.0, "out": 10.0},
    "claude-haiku-5-5": {"provider": "anthropic", "in": 0.10, "out": 0.50},
    "gpt-6.2-astra": {"provider": "openai", "in": 8.0, "out": 40.0},
    "gpt-6.2-sol": {"provider": "openai", "in": 2.0, "out": 10.0},
    "deepseek-v4-pro": {"provider": "deepseek", "in": 1.32, "out": 3.96},
    "deepseek-flash": {"provider": "deepseek", "in": 0.30, "out": 1.20},
}


def load(path):
    return json.loads((ROOT / path).read_text(encoding="utf-8"))


def load_cases(ids=None):
    cases = [json.loads(p.read_text(encoding="utf-8")) for p in sorted((ROOT / "prompts/cases").glob("*.json"))]
    return [c for c in cases if not ids or c["id"] in ids]


def system_prompt(catalogue, schema):
    fermentables = "\n".join(f"- {k}: {v['name']}, {v['ebc']} EBC" for k, v in catalogue["fermentables"].items())
    yeasts = "\n".join(f"- {k}: {v['label']}" for k, v in catalogue["yeasts"].items())
    return ((ROOT / "prompts/system.md").read_text(encoding="utf-8")
            .replace("{{FERMENTABLES}}", fermentables)
            .replace("{{YEAST_TYPES}}", yeasts)
            .replace("{{SCHEMA}}", json.dumps(schema, ensure_ascii=False)))


def build_request(model, system, user, key):
    provider = MODELS[model]["provider"]
    url = PROVIDERS[provider]["url"]
    if provider == "anthropic":
        headers = {"x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json"}
        body = {"model": model, "max_tokens": MAX_OUTPUT_TOKENS, "system": system,
                "messages": [{"role": "user", "content": user}]}
    elif provider == "openai":
        headers = {"authorization": f"Bearer {key}", "content-type": "application/json"}
        body = {"model": model, "instructions": system, "input": user, "max_output_tokens": MAX_OUTPUT_TOKENS}
    else:
        headers = {"authorization": f"Bearer {key}", "content-type": "application/json"}
        body = {"model": model, "max_tokens": MAX_OUTPUT_TOKENS,
                "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}]}
    return {"url": url, "headers": headers, "body": body}


def extract(provider, response):
    if provider == "anthropic":
        text = "".join(b.get("text", "") for b in response.get("content", []) if b.get("type") == "text")
        usage = response.get("usage", {})
        return text, usage.get("input_tokens", 0), usage.get("output_tokens", 0)
    if provider == "openai":
        text = "".join(
            c.get("text", "")
            for item in response.get("output", []) if item.get("type") == "message"
            for c in item.get("content", []) if c.get("type") == "output_text"
        )
        usage = response.get("usage", {})
        return text, usage.get("input_tokens", 0), usage.get("output_tokens", 0)
    usage = response.get("usage", {})
    text = response.get("choices", [{}])[0].get("message", {}).get("content", "") or ""
    return text, usage.get("prompt_tokens", 0), usage.get("completion_tokens", 0)


def wrap_as_provider_response(provider, text):
    if provider == "anthropic":
        return {"content": [{"type": "thinking", "thinking": ""}, {"type": "text", "text": text}],
                "usage": {"input_tokens": 1, "output_tokens": 1}}
    if provider == "openai":
        return {"output": [{"type": "reasoning"}, {"type": "message", "content": [{"type": "output_text", "text": text}]}],
                "usage": {"input_tokens": 1, "output_tokens": 1}}
    return {"choices": [{"message": {"content": text}}], "usage": {"prompt_tokens": 1, "completion_tokens": 1}}


def redacted(request):
    headers = {k: ("<redacted>" if k in ("x-api-key", "authorization") else v) for k, v in request["headers"].items()}
    return {**request, "headers": headers}


def estimate(models, cases, n, system):
    tokens_in = [len(system + c["user_prompt"]) // 4 for c in cases]
    rows = []
    for m in models:
        p = MODELS[m]
        per_call = [(t * p["in"] + ASSUMED_OUTPUT_TOKENS * p["out"]) / 1e6 for t in tokens_in]
        rows.append({"model": m, "calls": len(cases) * n, "usd": sum(per_call) * n})
    return rows, max(tokens_in)


def print_estimate(rows, max_in, n):
    print(f"Cost estimate: N={n}, ~{max_in} input tokens/call (chars/4), {ASSUMED_OUTPUT_TOKENS} output tokens/call assumed (incl. reasoning)")
    for r in rows:
        print(f"  {r['model']:<20} {r['calls']:>3} calls  ${r['usd']:.2f}")
    print(f"  {'TOTAL':<20} {sum(r['calls'] for r in rows):>3} calls  ${sum(r['usd'] for r in rows):.2f}")


def key_status():
    return {p: ("set" if os.environ.get(v["env"]) else "missing") for p, v in PROVIDERS.items()}


def dry_run(models, cases, n, catalogue, schema):
    def no_network(*_a, **_k):
        raise RuntimeError("network call attempted during --dry-run")

    original = urllib.request.urlopen
    urllib.request.urlopen = no_network
    try:
        return _dry_run(models, cases, n, catalogue, schema)
    finally:
        urllib.request.urlopen = original


def _dry_run(models, cases, n, catalogue, schema):
    system = system_prompt(catalogue, schema)
    built = 0
    for m in models:
        for c in cases:
            for _ in range(n):
                req = build_request(m, system, c["user_prompt"], DRY_RUN_KEY)
                json.dumps(req["body"])
                assert req["url"].startswith("https://")
                built += 1
    print(f"Built {built} requests ({len(models)} models x {len(cases)} cases x N={n}); no network call made.")
    print(f"System prompt: {len(system)} chars. Example request (key redacted):")
    example = redacted(build_request(models[0], system, cases[0]["user_prompt"], DRY_RUN_KEY))
    example["body"] = {k: (v if k == "model" else "...") for k, v in example["body"].items()}
    print("  " + json.dumps(example))
    ok = True
    for c in cases:
        sample = (ROOT / "prompts/samples" / f"{c['id']}.json").read_text(encoding="utf-8")
        for provider in PROVIDERS:
            text, _, _ = extract(provider, wrap_as_provider_response(provider, sample))
            result = score.score_response(text, c, catalogue, schema)
            ok &= not result["schema_errors"] and result["total"] > 0
        nums = result["numbers"]
        print(f"Sample {c['id']}: total {result['total']}/100 {result['parts']} | computed "
              + ", ".join(f"{m} {nums[m]['computed']}" for m in score.METRICS)
              + f" | self-estimate hits {result['self_estimate']['hits']}/5")
    print("Dry run OK" if ok else "Dry run FAILED")
    return ok


def call(request, timeout=300):
    data = json.dumps(request["body"]).encode("utf-8")
    req = urllib.request.Request(request["url"], data=data, headers=request["headers"], method="POST")
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def summarise(results):
    by_model = {}
    for r in results:
        by_model.setdefault(r["model"], []).append(r)
    lines = ["| Model | Runs | Schema valid | Mean total | SD | Min | Numbers | Realism | Process | Constraints | All 5 in style | Self-estimate hits | Cost | p50 s |",
             "|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|"]
    for m, rs in by_model.items():
        totals = [r["score"]["total"] for r in rs]
        valid = [r for r in rs if "parts" in r["score"]]
        part = lambda k: statistics.mean(r["score"]["parts"][k] for r in valid) if valid else 0
        in_style = sum(all(r["score"]["numbers"]["in_style"].values()) for r in valid)
        hits = statistics.mean(r["score"]["self_estimate"]["hits"] for r in valid) if valid else 0
        lines.append(
            f"| {m} | {len(rs)} | {len(valid)}/{len(rs)} | {statistics.mean(totals):.1f} | "
            f"{statistics.pstdev(totals):.1f} | {min(totals):.1f} | {part('numbers'):.1f} | {part('realism'):.1f} | "
            f"{part('process'):.1f} | {part('constraints'):.1f} | {in_style}/{len(rs)} | {hits:.1f}/5 | "
            f"${sum(r['usd'] for r in rs):.3f} | {statistics.median(r['seconds'] for r in rs):.0f} |")
    return "\n".join(lines)


def real_run(models, cases, n, catalogue, schema, out_dir):
    system = system_prompt(catalogue, schema)
    raw_dir = out_dir / "raw"
    raw_dir.mkdir(parents=True, exist_ok=True)
    results = []
    for m in models:
        provider = MODELS[m]["provider"]
        key = os.environ[PROVIDERS[provider]["env"]]
        for c in cases:
            for i in range(n):
                request = build_request(m, system, c["user_prompt"], key)
                started = time.time()
                try:
                    response = call(request)
                    error = None
                except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as e:
                    response, error = {}, f"{type(e).__name__}: {getattr(e, 'code', '')} {e}"
                seconds = time.time() - started
                text, tin, tout = extract(provider, response)
                usd = (tin * MODELS[m]["in"] + tout * MODELS[m]["out"]) / 1e6
                result = {"model": m, "case": c["id"], "run": i, "seconds": round(seconds, 1), "input_tokens": tin,
                          "output_tokens": tout, "usd": usd, "error": error, "text": text,
                          "score": score.score_response(text, c, catalogue, schema)}
                (raw_dir / f"{m}--{c['id']}--{i}.json").write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
                results.append(result)
                print(f"{m} {c['id']} #{i}: {result['score']['total']} ({seconds:.0f}s, ${usd:.4f}){' ' + error if error else ''}")
    table = summarise(results)
    (out_dir / "summary.md").write_text(table + "\n", encoding="utf-8")
    print(table)


def main(argv=None):
    ap = argparse.ArgumentParser(description="Krausenbrew recipe-generation benchmark, round 2")
    ap.add_argument("--dry-run", action="store_true", help="build every request and score the hand-written samples; no network")
    ap.add_argument("--estimate", action="store_true", help="print the cost estimate and exit")
    ap.add_argument("--check-keys", action="store_true", help="report set/missing per provider key; never prints values")
    ap.add_argument("--models", nargs="+", default=list(MODELS), choices=list(MODELS))
    ap.add_argument("--cases", nargs="+")
    ap.add_argument("-n", type=int, default=5, help="repeats per model per case")
    ap.add_argument("--confirm-spend", action="store_true", help="required for a real run")
    ap.add_argument("--out", default=None)
    args = ap.parse_args(argv)

    catalogue = load("catalogue.json")
    schema = load("prompts/schema.json")
    cases = load_cases(args.cases)
    if args.check_keys:
        for p, s in key_status().items():
            print(f"{PROVIDERS[p]['env']}: {s}")
        return 0
    rows, max_in = estimate(args.models, cases, args.n, system_prompt(catalogue, schema))
    if args.estimate:
        print_estimate(rows, max_in, args.n)
        return 0
    if args.dry_run:
        print_estimate(rows, max_in, args.n)
        return 0 if dry_run(args.models, cases, args.n, catalogue, schema) else 1
    status = key_status()
    missing = sorted({PROVIDERS[MODELS[m]["provider"]]["env"] for m in args.models if status[MODELS[m]["provider"]] == "missing"})
    if missing:
        print("Missing env vars: " + ", ".join(missing))
        return 2
    print_estimate(rows, max_in, args.n)
    if not args.confirm_spend:
        print("Real run not started: pass --confirm-spend to accept the estimate above.")
        return 3
    out_dir = Path(args.out) if args.out else ROOT / "results" / time.strftime("%Y-%m-%dT%H%M%S")
    real_run(args.models, cases, args.n, catalogue, schema, out_dir)
    return 0


if __name__ == "__main__":
    sys.exit(main())
