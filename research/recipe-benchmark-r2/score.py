import json
import re

import brewcalc

METRICS = ("og", "fg", "abv", "ibu", "srm")
ESTIMATE_TOLERANCE = {"og": 0.002, "fg": 0.002, "abv": 0.3, "srm": 1.0}
WEIGHTS = {"numbers": 40, "realism": 20, "process": 20, "constraints": 20}
TYPES = {"object": dict, "array": list, "string": str, "null": type(None)}


def type_ok(value, expected):
    for t in expected if isinstance(expected, list) else [expected]:
        if t == "number" and isinstance(value, (int, float)) and not isinstance(value, bool):
            return True
        if t in TYPES and isinstance(value, TYPES[t]):
            return True
    return False


def validate(value, schema, path="$"):
    if not type_ok(value, schema["type"]):
        return [f"{path}: expected {schema['type']}"]
    errors = []
    if isinstance(value, dict):
        props = schema.get("properties", {})
        errors += [f"{path}: missing {k}" for k in schema.get("required", []) if k not in value]
        if schema.get("additionalProperties") is False:
            errors += [f"{path}: unexpected {k}" for k in value if k not in props]
        for k, v in value.items():
            if k in props:
                errors += validate(v, props[k], f"{path}.{k}")
    elif isinstance(value, list):
        if len(value) < schema.get("minItems", 0):
            errors.append(f"{path}: fewer than {schema['minItems']} items")
        for i, item in enumerate(value):
            errors += validate(item, schema["items"], f"{path}[{i}]")
    elif isinstance(value, (int, float)):
        if "minimum" in schema and value < schema["minimum"]:
            errors.append(f"{path}: below {schema['minimum']}")
        if "exclusiveMinimum" in schema and value <= schema["exclusiveMinimum"]:
            errors.append(f"{path}: not above {schema['exclusiveMinimum']}")
    if "enum" in schema and value not in schema["enum"]:
        errors.append(f"{path}: not one of {schema['enum']}")
    return errors


def parse(text):
    try:
        return json.loads(text), True
    except (json.JSONDecodeError, TypeError):
        pass
    match = re.search(r"\{.*\}", text or "", re.S)
    if match:
        try:
            return json.loads(match.group(0)), False
        except json.JSONDecodeError:
            pass
    return None, False


def closeness(x, target):
    if "range" in target:
        lo, hi = target["range"]
        if lo <= x <= hi:
            return 1.0
        return max(0.0, 1 - min(abs(x - lo), abs(x - hi)) / (hi - lo))
    miss = abs(x - target["value"]) - target["tol"]
    return 1.0 if miss <= 0 else max(0.0, 1 - miss / (2 * target["tol"]))


def fraction(checks):
    return sum(checks) / len(checks) if checks else 1.0


def canonical_hop(name, catalogue):
    name = name.strip()
    if name in catalogue["hops"]:
        return name
    return catalogue["hop_aliases"].get(name)


def product_known(product, type_id, catalogue):
    norm = product.lower().replace(" ", "")
    return any(p.lower().replace(" ", "") in norm for p in catalogue["yeasts"][type_id]["products"])


def score_realism(recipe, catalogue):
    hops = recipe["hops"]
    known = [canonical_hop(h["variety"], catalogue) for h in hops]
    alpha_ok = [
        catalogue["hops"][k][0] - 1 <= h["alpha_acid_pct"] <= catalogue["hops"][k][1] + 1
        for h, k in zip(hops, known) if k
    ]
    yeast_type = recipe["yeast"]["type"]
    checks = {
        "fermentables_known": fraction([f["id"] in catalogue["fermentables"] for f in recipe["fermentables"]]),
        "hops_known": fraction([k is not None for k in known]),
        "hop_alpha_plausible": fraction(alpha_ok),
        "yeast_product_known": float(yeast_type in catalogue["yeasts"] and product_known(recipe["yeast"]["product"], yeast_type, catalogue)),
    }
    return fraction(list(checks.values())), checks


def score_process(recipe, computed, catalogue):
    eq = catalogue["equipment"]
    mash = recipe["mash_steps"]
    ferm = recipe["fermentation"]
    lo, hi = catalogue["yeasts"][recipe["yeast"]["type"]]["temp_c"]
    hop_g = sum(h["grams"] for h in recipe["hops"] if h["use"] != "dry_hop")
    checks = {
        "mash_temps_sane": all(35 <= s["temp_c"] <= 80 for s in mash),
        "saccharification_step": any(62 <= s["temp_c"] <= 72.5 for s in mash),
        "mash_time_sane": 30 <= sum(s["minutes"] for s in mash) <= 150,
        "boil_time_sane": 45 <= recipe["boil_minutes"] <= 120,
        "primary_temp_in_yeast_range": lo <= ferm[0]["temp_c"] <= hi,
        "no_step_too_hot": all(s["temp_c"] <= hi + 6 for s in ferm),
        "cold_crash_only_at_end": all(s["temp_c"] > 4 for s in ferm[:-1]),
        "fermentation_days_sane": 7 <= sum(s["days"] for s in ferm) <= 70,
        "whirlpool_temp_given": all(60 <= (h["whirlpool_temp_c"] or 0) <= 100 for h in recipe["hops"] if h["use"] == "whirlpool"),
        "grain_fits_mash_tun": computed["mash_l"] + computed["grain_kg"] * 0.67 <= eq["mash_tun_max_l"],
        "kettle_hops_sane": hop_g <= 250,
    }
    return fraction(list(checks.values())), checks


def score_constraints(recipe, case, catalogue):
    c = case.get("constraints", {})
    k = case.get("knowledge", {})
    checks = {}
    if "yeast_types" in c:
        checks["yeast_type_allowed"] = recipe["yeast"]["type"] in c["yeast_types"]
    if "yeast_products_any" in c:
        checks["yeast_from_inventory"] = any(p.lower().replace(" ", "") in recipe["yeast"]["product"].lower().replace(" ", "") for p in c["yeast_products_any"])
    if "min_wheat_share" in c:
        total = sum(f["kg"] for f in recipe["fermentables"])
        wheat = sum(f["kg"] for f in recipe["fermentables"] if "wheat" in f["id"])
        checks["wheat_share"] = total > 0 and wheat / total >= c["min_wheat_share"]
    if "fermentable_inventory_kg" in c:
        inv = c["fermentable_inventory_kg"]
        used = {}
        for f in recipe["fermentables"]:
            used[f["id"]] = used.get(f["id"], 0) + f["kg"]
        checks["fermentables_in_stock"] = all(i in inv and kg <= inv[i] + 1e-9 for i, kg in used.items())
    if "hop_inventory" in c:
        inv = c["hop_inventory"]
        used = {}
        alpha_ok = []
        for h in recipe["hops"]:
            name = canonical_hop(h["variety"], catalogue) or h["variety"]
            used[name] = used.get(name, 0) + h["grams"]
            if name in inv:
                alpha_ok.append(abs(h["alpha_acid_pct"] - inv[name]["alpha"]) <= 0.05)
        checks["hops_in_stock"] = all(n in inv and g <= inv[n]["g"] + 1e-9 for n, g in used.items())
        checks["lot_alpha_copied"] = fraction(alpha_ok) == 1.0
    knowledge = []
    if "hops_any" in k:
        knowledge.append(any(canonical_hop(h["variety"], catalogue) in k["hops_any"] for h in recipe["hops"]))
    if "fermentables_any" in k:
        knowledge.append(any(f["id"] in k["fermentables_any"] for f in recipe["fermentables"]))
    constraint_part = fraction(list(checks.values()))
    checks["knowledge"] = fraction(knowledge)
    return 0.75 * constraint_part + 0.25 * checks["knowledge"], checks


def score_numbers(computed, case):
    detail = {}
    for m in METRICS:
        target = case["targets"].get(m) or {"range": case["style"][m]}
        detail[m] = {"computed": round(computed[m], 4), "target": target, "score": round(closeness(computed[m], target), 3)}
    detail["in_style"] = {m: case["style"][m][0] <= computed[m] <= case["style"][m][1] for m in METRICS}
    return fraction([detail[m]["score"] for m in METRICS]), detail


def score_estimates(estimate, computed):
    out = {}
    for m in METRICS:
        err = abs(estimate[m] - computed[m])
        tol = max(3.0, 0.1 * computed[m]) if m == "ibu" else ESTIMATE_TOLERANCE[m]
        out[m] = {"self": estimate[m], "computed": round(computed[m], 4), "abs_error": round(err, 4), "within_tolerance": err <= tol}
    out["hits"] = sum(out[m]["within_tolerance"] for m in METRICS)
    return out


def score_response(text, case, catalogue, schema):
    recipe, strict = parse(text)
    result = {"case": case["id"], "json_parsed": recipe is not None, "json_strict": strict, "total": 0.0}
    if recipe is None:
        result["schema_errors"] = ["not JSON"]
        return result
    errors = validate(recipe, schema)
    result["schema_errors"] = errors
    if errors:
        return result
    unknown = [f["id"] for f in recipe["fermentables"] if f["id"] not in catalogue["fermentables"]]
    if recipe["yeast"]["type"] not in catalogue["yeasts"]:
        unknown.append(recipe["yeast"]["type"])
    if unknown:
        result["unknown_ids"] = unknown
        return result
    computed = brewcalc.calculate_recipe(recipe, catalogue)
    parts = {}
    parts["numbers"], result["numbers"] = score_numbers(computed, case)
    parts["realism"], result["realism"] = score_realism(recipe, catalogue)
    parts["process"], result["process"] = score_process(recipe, computed, catalogue)
    parts["constraints"], result["constraints"] = score_constraints(recipe, case, catalogue)
    result["parts"] = {k: round(v * WEIGHTS[k], 2) for k, v in parts.items()}
    total = sum(result["parts"].values())
    result["total"] = round(total if strict else total * 0.9, 2)
    result["self_estimate"] = score_estimates(recipe["self_estimate"], computed)
    result["computed"] = {k: round(v, 4) for k, v in computed.items() if k != "per_hop_ibu"}
    return result
