"""Benchmark reference calculator. Not the product calc engine (that is packages/brew-calc, issue #7).

Formulas: docs/phase-2/formula-catalogue.md sections 1.2, 1.5, 1.6, 2.1, 2.6, 3.1, 4.1-4.3.
Calibration (FG mash window 59-72.5 °C, lowest step; volume basis batch + losses): docs/phase-2/fixtures/README.md.
"""
import math

LB_PER_KG = 2.20462262185
GAL_PER_L = 0.264172052358
SUCROSE_PPG = 46.0


def ebc_to_lovibond(ebc):
    return (ebc * 0.508 + 0.76) / 1.3546


def tinseth_ibu(grams, alpha_pct, minutes, volume_l, gravity, factor=1.0):
    bigness = 1.65 * 0.000125 ** (gravity - 1)
    time_factor = (1 - math.exp(-0.04 * minutes)) / 4.15
    return bigness * time_factor * factor * (alpha_pct / 100) * grams * 1000 / volume_l


def whirlpool_factor(temp_c):
    return 2.39e11 * math.exp(-9773 / (temp_c + 273.15))


def calculate(fermentables, hops, attenuation, mash_temps_c, boil_min, batch_l, losses_l, efficiency, boil_off_l_per_h):
    volume_l = batch_l + losses_l
    volume_gal = volume_l * GAL_PER_L
    points = 0.0
    mcu = 0.0
    for f in fermentables:
        eff = efficiency if f["usage"] == "mash" else 1.0
        lb = f["kg"] * LB_PER_KG
        points += f["ppg"] * lb * eff
        mcu += lb * f["lovibond"]
    og = 1 + points / volume_gal / 1000
    in_window = [t for t in mash_temps_c if 59 <= t <= 72.5]
    if attenuation is None:
        a = 0.75
    else:
        a = attenuation - (0.0225 * (min(in_window) - 67.5) if in_window else 0)
    fg = og - (og - 1) * a
    srm = 1.4922 * (mcu / volume_gal) ** 0.6859 if mcu > 0 else 0.0
    ibu = 0.0
    per_hop = []
    for h in hops:
        pellet = 1.1 if h.get("form", "pellet") == "pellet" else 1.0
        use = h["use"]
        if use == "boil":
            v = tinseth_ibu(h["g"], h["alpha_pct"], h["minutes"], volume_l, og, pellet)
        elif use == "first_wort":
            v = tinseth_ibu(h["g"], h["alpha_pct"], boil_min, volume_l, og, pellet * 1.1)
        elif use == "whirlpool":
            temp = h.get("temp_c") or 90
            v = tinseth_ibu(h["g"], h["alpha_pct"], h["minutes"], volume_l, og, pellet * whirlpool_factor(temp))
        else:
            v = 0.0
        per_hop.append(v)
        ibu += v
    pre_boil_l = volume_l + boil_off_l_per_h * boil_min / 60
    return {
        "og": og,
        "fg": fg,
        "abv": (og - fg) * 131.25,
        "ibu": ibu,
        "per_hop_ibu": per_hop,
        "srm": srm,
        "ebc": srm * 1.97,
        "pre_boil_l": pre_boil_l,
        "pre_boil_gravity": 1 + (og - 1) * volume_l / pre_boil_l,
    }


def volumes(grain_kg, pre_boil_l, equipment):
    mash = grain_kg * equipment["mash_thickness_l_per_kg"] + equipment["mash_tun_deadspace_l"]
    sparge = pre_boil_l - mash + grain_kg * equipment["grain_absorption_l_per_kg"]
    return {"mash_l": mash, "sparge_l": sparge}


def calculate_recipe(recipe, catalogue):
    eq = catalogue["equipment"]
    fermentables = []
    grain_kg = 0.0
    for f in recipe["fermentables"]:
        item = catalogue["fermentables"][f["id"]]
        fermentables.append({
            "kg": f["kg"],
            "ppg": item["extract"] * SUCROSE_PPG,
            "lovibond": ebc_to_lovibond(item["ebc"]) if item["ebc"] > 0 else 0.0,
            "usage": item["usage"],
        })
        if item["usage"] == "mash":
            grain_kg += f["kg"]
    hops = [{
        "g": h["grams"], "alpha_pct": h["alpha_acid_pct"], "use": h["use"],
        "minutes": h["minutes"], "temp_c": h.get("whirlpool_temp_c"), "form": h.get("form", "pellet"),
    } for h in recipe["hops"]]
    yeast = catalogue["yeasts"][recipe["yeast"]["type"]]
    result = calculate(
        fermentables, hops, yeast["attenuation"], [s["temp_c"] for s in recipe["mash_steps"]],
        recipe["boil_minutes"], eq["batch_size_l"], eq["post_boil_losses_l"], eq["efficiency"], eq["boil_off_l_per_h"],
    )
    result.update(volumes(grain_kg, result["pre_boil_l"], eq))
    result["grain_kg"] = grain_kg
    return result
