import contextlib
import copy
import io
import json
import unittest
import urllib.request
from pathlib import Path

import brewcalc
import run
import score

ROOT = Path(__file__).resolve().parent
FIXTURES = ROOT.parent.parent / "docs/phase-2/fixtures/gf-user-recipes.json"
CATALOGUE = run.load("catalogue.json")
SCHEMA = run.load("prompts/schema.json")
CASES = {c["id"]: c for c in run.load_cases()}
HOP_USE = {"Boil": "boil", "First Wort": "first_wort", "Hop Stand": "whirlpool", "Dry Hop": "dry_hop", "Mash": "mash"}


def sample(case_id):
    return json.loads((ROOT / "prompts/samples" / f"{case_id}.json").read_text(encoding="utf-8"))


def fixture_result(r):
    fermentables = [{"kg": f["amount"], "ppg": f["ppg"], "lovibond": f["lovibond"],
                     "usage": "mash" if f["usage_type"]["name"] == "Mash" else "boil"} for f in r["fermentables"]]
    hops = [{"g": h["amount"], "alpha_pct": h["aa"], "use": HOP_USE[h["usage_type"]["name"]], "minutes": h["time"],
             "temp_c": h["temperature"], "form": h["type"]["name"].lower()} for h in r["hops"]]
    atts = [y["attenuation"] for y in r["yeasts"]]
    return brewcalc.calculate(fermentables, hops, sum(atts) / len(atts) if atts else None, [s["temperature"] for s in r["mash_steps"]],
                              r["boil_time"], r["batch_size"], r["losses"] or 0, r["efficiency"], 3.6)


class CalculatorAgainstGoldenFixtures(unittest.TestCase):
    """formula-catalogue.md §7 display tolerances against the user's 43 Grainfather recipes."""

    @classmethod
    def setUpClass(cls):
        cls.recipes = json.loads(FIXTURES.read_text(encoding="utf-8"))["recipes"]
        overrides = json.loads((FIXTURES.parent / "live-engine-overrides.json").read_text(encoding="utf-8"))["recipes"]
        cls.results = {r["id"]: ({**r, **overrides.get(str(r["id"]), {})}, fixture_result(r)) for r in cls.recipes}

    def test_og_all_within_0_001(self):
        misses = [i for i, (r, c) in self.results.items() if abs(c["og"] - r["og"]) > 0.001]
        print(f"\ngolden OG: {len(self.results) - len(misses)}/{len(self.results)} within ±0.001")
        self.assertEqual(misses, [])

    def test_colour_all_within_1_ebc(self):
        misses = [i for i, (r, c) in self.results.items() if abs(c["srm"] - r["srm"]) * 1.97 > 1.0]
        print(f"\ngolden colour: {len(self.results) - len(misses)}/{len(self.results)} within ±1 EBC")
        self.assertEqual(misses, [])

    def test_fg_all_within_0_002(self):
        misses = [i for i, (r, c) in self.results.items() if abs(c["fg"] - r["fg"]) > 0.002]
        print(f"\ngolden FG: {len(self.results) - len(misses)}/{len(self.results)} within ±0.002")
        self.assertEqual(misses, [])

    def test_ibu_within_tolerance_but_one(self):
        misses = [i for i, (r, c) in self.results.items() if abs(c["ibu"] - r["ibu"]) > max(1.0, 0.03 * r["ibu"])]
        print(f"\ngolden IBU: {len(self.results) - len(misses)}/{len(self.results)} within ±1 or ±3 %; misses {misses}")
        self.assertEqual(misses, [561365])

    def test_tinseth_doc_oracle(self):
        ibu = brewcalc.tinseth_ibu(50, 13.3, 60, 30, 1.061)
        self.assertAlmostEqual(ibu, 46.4, delta=0.5)

    def test_volume_doc_oracles(self):
        g30 = {"mash_thickness_l_per_kg": 2.7, "mash_tun_deadspace_l": 3.5, "grain_absorption_l_per_kg": 0.8}
        v = brewcalc.volumes(5, 23 + 2 + 3 * 60 / 60, g30)
        self.assertAlmostEqual(v["mash_l"], 17, delta=0.1)
        self.assertAlmostEqual(v["sparge_l"], 15, delta=0.1)


class Scorer(unittest.TestCase):
    def score(self, case_id, recipe_or_text):
        text = recipe_or_text if isinstance(recipe_or_text, str) else json.dumps(recipe_or_text)
        return score.score_response(text, CASES[case_id], CATALOGUE, SCHEMA)

    def test_samples_are_valid_and_score_high(self):
        for case_id in CASES:
            r = self.score(case_id, sample(case_id))
            self.assertEqual(r["schema_errors"], [], case_id)
            self.assertTrue(r["json_strict"])
            self.assertGreaterEqual(r["total"], 85, case_id)

    def test_non_json_scores_zero(self):
        r = self.score("design-german-pils", "Here is a lovely Pils recipe!")
        self.assertEqual(r["total"], 0)
        self.assertFalse(r["json_parsed"])

    def test_fenced_json_is_parsed_but_penalised(self):
        clean = self.score("design-german-pils", sample("design-german-pils"))
        fenced = self.score("design-german-pils", "```json\n" + json.dumps(sample("design-german-pils")) + "\n```")
        self.assertFalse(fenced["json_strict"])
        self.assertAlmostEqual(fenced["total"], round(clean["total"] * 0.9, 2), delta=0.02)

    def test_schema_violation_scores_zero(self):
        recipe = sample("design-german-pils")
        recipe["og"] = 1.048
        del recipe["notes"]
        r = self.score("design-german-pils", recipe)
        self.assertEqual(r["total"], 0)
        self.assertIn("$: unexpected og", r["schema_errors"])
        self.assertIn("$: missing notes", r["schema_errors"])

    def test_unknown_fermentable_cannot_be_computed(self):
        recipe = sample("design-german-pils")
        recipe["fermentables"][0]["id"] = "weyermann-barke-pilsner"
        r = self.score("design-german-pils", recipe)
        self.assertEqual(r["total"], 0)
        self.assertEqual(r["unknown_ids"], ["weyermann-barke-pilsner"])

    def test_inventory_and_lot_alpha_violations(self):
        recipe = sample("constrained-leftover-apa")
        recipe["hops"][2]["grams"] = 40
        recipe["hops"][0]["alpha_acid_pct"] = 14.0
        r = self.score("constrained-leftover-apa", recipe)
        self.assertFalse(r["constraints"]["hops_in_stock"])
        self.assertFalse(r["constraints"]["lot_alpha_copied"])
        self.assertLess(r["parts"]["constraints"], 20)

    def test_crystal_substitution_is_out_of_stock(self):
        recipe = sample("constrained-leftover-apa")
        recipe["fermentables"].append({"id": "caramalt-30", "kg": 0.3})
        r = self.score("constrained-leftover-apa", recipe)
        self.assertFalse(r["constraints"]["fermentables_in_stock"])

    def test_hefe_rules(self):
        recipe = sample("mimic-paulaner-hefe")
        recipe["yeast"] = {"type": "american-ale", "product": "Fermentis SafAle US-05"}
        recipe["fermentables"] = [{"id": "pilsner-malt", "kg": 3.0}, {"id": "wheat-malt-pale", "kg": 2.0}]
        r = self.score("mimic-paulaner-hefe", recipe)
        self.assertFalse(r["constraints"]["yeast_type_allowed"])
        self.assertFalse(r["constraints"]["wheat_share"])

    def test_lager_fermented_warm_fails_process(self):
        recipe = sample("design-german-pils")
        recipe["fermentation"][0]["temp_c"] = 20
        r = self.score("design-german-pils", recipe)
        self.assertFalse(r["process"]["primary_temp_in_yeast_range"])

    def test_fake_hop_and_yeast_lower_realism(self):
        recipe = sample("design-german-pils")
        recipe["hops"][1]["variety"] = "Bavarian Sunshine"
        recipe["yeast"]["product"] = "Krausen Lab Lager X1"
        r = self.score("design-german-pils", recipe)
        self.assertLess(r["realism"]["hops_known"], 1)
        self.assertEqual(r["realism"]["yeast_product_known"], 0)

    def test_self_estimate_is_measured_not_used(self):
        recipe = sample("design-german-pils")
        recipe["self_estimate"] = {"og": 1.070, "fg": 1.020, "abv": 6.6, "ibu": 80, "srm": 12}
        r = self.score("design-german-pils", recipe)
        self.assertEqual(r["self_estimate"]["hits"], 0)
        self.assertEqual(r["total"], self.score("design-german-pils", sample("design-german-pils"))["total"])

    def test_numbers_come_from_the_calculator(self):
        recipe = sample("design-german-pils")
        heavier = copy.deepcopy(recipe)
        heavier["fermentables"][0]["kg"] += 1.0
        a = self.score("design-german-pils", recipe)["computed"]["og"]
        b = self.score("design-german-pils", heavier)["computed"]["og"]
        self.assertGreater(b, a + 0.005)


class Runner(unittest.TestCase):
    def test_parsers_round_trip_each_provider(self):
        for provider in run.PROVIDERS:
            text, _, _ = run.extract(provider, run.wrap_as_provider_response(provider, '{"a": 1}'))
            self.assertEqual(text, '{"a": 1}')

    def test_requests_use_given_key_and_redact(self):
        system = run.system_prompt(CATALOGUE, SCHEMA)
        for model in run.MODELS:
            req = run.build_request(model, system, "hi", "sk-test-123")
            self.assertIn("sk-test-123", json.dumps(req["headers"]))
            self.assertNotIn("sk-test-123", json.dumps(run.redacted(req)))
            self.assertNotIn("sk-test-123", json.dumps(req["body"]))

    def test_system_prompt_has_no_placeholders(self):
        system = run.system_prompt(CATALOGUE, SCHEMA)
        self.assertNotIn("{{", system)
        self.assertIn("pilsner-malt", system)

    def test_dry_run_makes_no_network_call(self):
        calls = []
        original = urllib.request.urlopen
        urllib.request.urlopen = lambda *a, **k: calls.append(a)
        try:
            with contextlib.redirect_stdout(io.StringIO()) as out:
                code = run.main(["--dry-run", "-n", "2"])
        finally:
            urllib.request.urlopen = original
        self.assertEqual(code, 0)
        self.assertEqual(calls, [])
        self.assertIn("Built 36 requests", out.getvalue())

    def test_real_run_refuses_without_keys(self):
        import os
        saved = {v["env"]: os.environ.pop(v["env"], None) for v in run.PROVIDERS.values()}
        try:
            with contextlib.redirect_stdout(io.StringIO()):
                self.assertEqual(run.main(["-n", "1"]), 2)
        finally:
            for k, v in saved.items():
                if v is not None:
                    os.environ[k] = v


if __name__ == "__main__":
    unittest.main()
