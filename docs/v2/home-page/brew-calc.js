/* Generated from packages/brew-calc/src (tsc, CommonJS) for the static mockups in this folder. Do not edit; regenerate. */
(function () {
  var m = {};
  function r(n) { n = n.replace(/^\.\//, ""); var e = m[n]; if (e.x) return e.x; e.x = {}; e.f(e.x, r); return e.x; }
  m["bitterness"] = { f: function (exports, require) {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MASH_HOP_FACTOR = exports.FIRST_WORT_FACTOR = exports.PELLET_FACTOR = exports.DEFAULT_HOP_STAND_C = void 0;
exports.hopStandFactor = hopStandFactor;
exports.tinsethHopIbu = tinsethHopIbu;
const units_1 = require("./units");
exports.DEFAULT_HOP_STAND_C = 90;
exports.PELLET_FACTOR = 1.1;
exports.FIRST_WORT_FACTOR = 1.1;
exports.MASH_HOP_FACTOR = 0.2;
const TINSETH_MG_PER_OZ_PER_GAL = 7490;
const GRAMS_PER_OZ = 28.3495;
/**
 * Hop-stand utilisation relative to a 100 C boil.
 *
 * @formula f(T) = 2.39e11 x exp(-9773 / T_K)
 * @catalogue 2.6
 * @source BeerSmith blog, Hop Utilization in the Whirlpool for Beer Brewing (2019)
 */
function hopStandFactor(temperatureC) {
    return 2.39e11 * Math.exp(-9773 / (temperatureC + 273.15));
}
/**
 * IBU contribution of one hop addition. Boil, first-wort, mash and hop-stand additions contribute;
 * dry hops contribute 0. A first-wort hop is timed for the whole boil and gets a 1.1 factor; a mash
 * hop gets a 0.2 factor; pellets get 1.1; a hop stand without a temperature uses 90 C.
 *
 * @formula Tinseth: IBU = bigness x boilTime x pelletFactor x AA x oz x 7490 / gal
 * @catalogue 2.1
 * @source Tinseth, Glenn's Hop Utilization Numbers (1997)
 */
function tinsethHopIbu(hop, gravity, volumeL, boilTimeMin) {
    if (hop.use === "dryHop")
        return 0;
    const bigness = 1.65 * Math.pow(0.000125, gravity - 1);
    const timeMin = hop.use === "firstWort" ? boilTimeMin : hop.timeMin;
    const boilTime = (1 - Math.exp(-0.04 * timeMin)) / 4.15;
    let utilisation = bigness * boilTime * (hop.form === "pellet" ? exports.PELLET_FACTOR : 1);
    if (hop.use === "firstWort")
        utilisation *= exports.FIRST_WORT_FACTOR;
    if (hop.use === "mash")
        utilisation *= exports.MASH_HOP_FACTOR;
    if (hop.use === "hopStand") {
        utilisation *= hopStandFactor(hop.temperatureC ?? exports.DEFAULT_HOP_STAND_C);
    }
    const ounces = hop.massG / GRAMS_PER_OZ;
    return (utilisation * (hop.alphaAcidPercent / 100) * ounces * TINSETH_MG_PER_OZ_PER_GAL) / (volumeL * units_1.GAL_PER_L);
}

} };
  m["colour"] = { f: function (exports, require) {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.srm = srm;
exports.ebc = ebc;
exports.ebcToSrm = ebcToSrm;
const units_1 = require("./units");
/**
 * Beer colour in SRM. Morey's equation with the rounded constants (1.49, 0.69) on malt colour
 * in Lovibond and post-boil volume, as the fixtures confirm; the unrounded 1.4922 and 0.6859
 * and the 1.3546 Lovibond conversion do not reproduce them.
 *
 * @formula Morey: SRM = 1.49 x MCU^0.69, MCU = sum(lb x L) / gal
 * @catalogue 3.1
 * @source Morey, Approximating SRM Beer Color of Homebrew (2015)
 */
function srm(fermentables, postBoilVolumeL) {
    let mcu = 0;
    for (const f of fermentables) {
        mcu += (f.massKg * units_1.LB_PER_KG * f.colourLovibond) / (postBoilVolumeL * units_1.GAL_PER_L);
    }
    return 1.49 * Math.pow(mcu, 0.69);
}
/**
 * Colour in EBC from SRM.
 *
 * @formula EBC = SRM x 1.97
 * @catalogue 3.1
 * @source Grainfather EBC calculation article
 */
function ebc(srmValue) {
    return srmValue * units_1.EBC_PER_SRM;
}
/**
 * SRM from colour in EBC, the inverse of `ebc`.
 *
 * @formula SRM = EBC / 1.97
 * @catalogue 3.1
 * @source Grainfather EBC calculation article
 */
function ebcToSrm(ebcValue) {
    return ebcValue / units_1.EBC_PER_SRM;
}

} };
  m["gravity"] = { f: function (exports, require) {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.STEEP_EFFICIENCY = exports.DEFAULT_ATTENUATION = exports.FG_SLOPE_PER_C = exports.FG_CENTRE_C = exports.MASH_WINDOW_MAX_C = exports.MASH_WINDOW_MIN_C = void 0;
exports.originalGravity = originalGravity;
exports.nonFermentableGravity = nonFermentableGravity;
exports.boilGravity = boilGravity;
exports.preBoilGravity = preBoilGravity;
exports.apparentAttenuation = apparentAttenuation;
exports.finalGravity = finalGravity;
exports.abv = abv;
const units_1 = require("./units");
exports.MASH_WINDOW_MIN_C = 59;
exports.MASH_WINDOW_MAX_C = 72.5;
exports.FG_CENTRE_C = 67.5;
exports.FG_SLOPE_PER_C = 0.0225;
exports.DEFAULT_ATTENUATION = 0.75;
exports.STEEP_EFFICIENCY = 0.5;
function gravityUnits(fermentables, efficiency, volumeL, include) {
    let points = 0;
    for (const f of fermentables) {
        if (!include(f))
            continue;
        const eff = f.use === "mash" ? efficiency : f.use === "steep" ? exports.STEEP_EFFICIENCY : 1;
        points += f.potentialPpg * f.massKg * units_1.LB_PER_KG * eff;
    }
    return points / (volumeL * units_1.GAL_PER_L);
}
/**
 * Original (post-boil) gravity from extract potential, mass, efficiency and post-boil volume.
 * Mashed fermentables use the recipe efficiency, steeped ones 50 %, and extract and late additions
 * 100 % (probe 01).
 *
 * @formula Original gravity: GU = sum(PPG x lb) / gal x efficiency
 * @catalogue 1.2
 * @source Daniels, Designing Great Beers (1996); Palmer, How to Brew 4th ed. (2017)
 */
function originalGravity(fermentables, efficiency, postBoilVolumeL) {
    return 1 + gravityUnits(fermentables, efficiency, postBoilVolumeL, () => true) / 1000;
}
/**
 * Gravity points (as SG - 1) from non-fermentable fermentables such as lactose and maltodextrin.
 * They count in OG but are excluded from attenuation.
 *
 * @formula Non-fermentable gravity: GU = sum(PPG x lb) / gal x efficiency, non-fermentables only
 * @catalogue 1.5
 * @source Grainfather OG/FG calculation article
 */
function nonFermentableGravity(fermentables, efficiency, postBoilVolumeL) {
    return gravityUnits(fermentables, efficiency, postBoilVolumeL, (f) => !f.fermentable) / 1000;
}
/**
 * Gravity of the kettle wort without late additions, on the post-boil volume. The fixtures
 * show this, not the OG or an OG/pre-boil average, is the gravity Tinseth's bigness uses.
 *
 * @formula Boil gravity: GU = sum(PPG x lb) / gal x efficiency, late additions excluded
 * @catalogue 2.1
 * @source Grainfather IBU calculation article; settled by the golden fixtures
 */
function boilGravity(fermentables, efficiency, postBoilVolumeL) {
    return (1 + gravityUnits(fermentables, efficiency, postBoilVolumeL, (f) => f.use !== "late") / 1000);
}
/**
 * Pre-boil gravity by conservation of sugar. Late additions are excluded.
 *
 * @formula Pre-boil gravity: (PreBoilSG - 1) x V_preboil = (OG - 1) x V_postboil
 * @catalogue 1.3
 * @source Daniels, Designing Great Beers (1996)
 */
function preBoilGravity(fermentables, efficiency, postBoilVolumeL, preBoilVolumeL) {
    const gu = gravityUnits(fermentables, efficiency, postBoilVolumeL, (f) => f.use !== "late");
    return 1 + (gu * postBoilVolumeL) / preBoilVolumeL / 1000;
}
/**
 * Apparent attenuation adjusted for mash temperature. Uses the mean yeast attenuation. The
 * adjustment uses the lowest mash step inside the 59 C (inclusive) to 72.5 C (exclusive) window;
 * with no step in the window (probe 04: 58 / 72.5 / 78 C) there is no adjustment. With no yeast the
 * attenuation is a flat 75 % and is not adjusted (probe 05, recipe 1148916).
 *
 * @formula Apparent attenuation: A = A_yeast - 0.0225 x (T_mash - 67.5)
 * @catalogue 1.5
 * @source Grainfather FG calculation article citing Lewis & Young, Brewing 2nd ed. (2002); Palmer (2017)
 */
function apparentAttenuation(yeasts, mashSteps) {
    if (yeasts.length === 0)
        return exports.DEFAULT_ATTENUATION;
    const base = yeasts.reduce((sum, y) => sum + y.attenuation, 0) / yeasts.length;
    const inWindow = mashSteps
        .map((s) => s.temperatureC)
        .filter((t) => t >= exports.MASH_WINDOW_MIN_C && t < exports.MASH_WINDOW_MAX_C);
    if (inWindow.length === 0)
        return base;
    return base - exports.FG_SLOPE_PER_C * (Math.min(...inWindow) - exports.FG_CENTRE_C);
}
/**
 * Final gravity estimate. Not clamped at 1.000. The non-fermentable gravity is held out of the
 * attenuated part (probe 01).
 *
 * @formula Final gravity: FG = OG - (OG - 1 - nonFermentable) x A
 * @catalogue 1.5
 * @source Grainfather FG calculation article citing Lewis & Young, Brewing 2nd ed. (2002); Palmer (2017)
 */
function finalGravity(og, attenuation, nonFermentableGravityPoints = 0) {
    return og - (og - 1 - nonFermentableGravityPoints) * attenuation;
}
/**
 * Alcohol by volume, standard formula.
 *
 * @formula ABV (standard): (OG - FG) x 131.25
 * @catalogue 1.6
 * @source Papazian, The Complete Joy of Homebrewing; Grainfather ABV calculation article
 */
function abv(og, fg) {
    return (og - fg) * 131.25;
}

} };
  m["index"] = { f: function (exports, require) {
"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __exportStar = (this && this.__exportStar) || function(m, exports) {
    for (var p in m) if (p !== "default" && !Object.prototype.hasOwnProperty.call(exports, p)) __createBinding(exports, m, p);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ENGINE_VERSION = void 0;
exports.ENGINE_VERSION = "0.0.0";
__exportStar(require("./types"), exports);
__exportStar(require("./units"), exports);
__exportStar(require("./gravity"), exports);
__exportStar(require("./bitterness"), exports);
__exportStar(require("./colour"), exports);
__exportStar(require("./volumes"), exports);
__exportStar(require("./recipe"), exports);
__exportStar(require("./water"), exports);
__exportStar(require("./validation"), exports);

} };
  m["recipe"] = { f: function (exports, require) {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.calculateRecipe = calculateRecipe;
exports.hopMassForSameIbu = hopMassForSameIbu;
const gravity_1 = require("./gravity");
const bitterness_1 = require("./bitterness");
const colour_1 = require("./colour");
const volumes_1 = require("./volumes");
/**
 * Every core number for a recipe on an equipment profile, at full float precision.
 *
 * @formula Aggregate of OG, pre-boil gravity, FG, ABV, Tinseth IBU, Morey colour and volumes
 * @catalogue 1.2
 * @source Formula catalogue sections 1.2, 1.3, 1.5, 1.6, 2.1, 2.6, 3.1, 4.1-4.3
 */
function calculateRecipe(recipe, equipment) {
    const postBoilL = recipe.batchSizeL + equipment.lossesL;
    const preBoilL = (0, volumes_1.preBoilVolume)(recipe.batchSizeL, equipment.lossesL, equipment.boilOffLPerHour, recipe.boilTimeMin);
    const og = (0, gravity_1.originalGravity)(recipe.fermentables, recipe.efficiency, postBoilL);
    const preBoil = (0, gravity_1.preBoilGravity)(recipe.fermentables, recipe.efficiency, postBoilL, preBoilL);
    const fg = (0, gravity_1.finalGravity)(og, (0, gravity_1.apparentAttenuation)(recipe.yeasts, recipe.mashSteps), (0, gravity_1.nonFermentableGravity)(recipe.fermentables, recipe.efficiency, postBoilL));
    const bigGravity = (0, gravity_1.boilGravity)(recipe.fermentables, recipe.efficiency, postBoilL);
    const hopIbu = recipe.hops.map((h) => (0, bitterness_1.tinsethHopIbu)(h, bigGravity, postBoilL, recipe.boilTimeMin));
    const grainKg = recipe.fermentables
        .filter((f) => f.use === "mash")
        .reduce((sum, f) => sum + f.massKg, 0);
    const mashL = (0, volumes_1.mashVolume)(grainKg, equipment);
    const colour = (0, colour_1.srm)(recipe.fermentables, postBoilL);
    return {
        og,
        preBoilGravity: preBoil,
        fg,
        abv: (0, gravity_1.abv)(og, fg),
        ibu: hopIbu.reduce((a, b) => a + b, 0),
        hopIbu,
        srm: colour,
        ebc: (0, colour_1.ebc)(colour),
        volumes: {
            postBoilL,
            preBoilL,
            mashL,
            spargeL: (0, volumes_1.spargeVolume)(preBoilL, mashL, grainKg, equipment.grainAbsorptionLPerKg),
        },
    };
}
/**
 * Mass in grams of a replacement hop that gives the same IBU as hop line `index` of the recipe, at
 * that line's use, time and temperature and the recipe's boil gravity and post-boil volume. The
 * replacement's own alpha acid and form apply. Returns null for a dry hop, a missing line, or a
 * replacement that adds no bitterness (zero alpha acid or zero utilisation).
 *
 * @formula massG = IBU(old line) / IBU(replacement at 1 g), Tinseth IBU being linear in mass
 * @catalogue 2.1
 * @source Tinseth, Glenn's Hop Utilization Numbers (1997)
 */
function hopMassForSameIbu(recipe, equipment, index, replacement) {
    const old = recipe.hops[index];
    if (!old || old.use === "dryHop")
        return null;
    const postBoilL = recipe.batchSizeL + equipment.lossesL;
    const bigGravity = (0, gravity_1.boilGravity)(recipe.fermentables, recipe.efficiency, postBoilL);
    const target = (0, bitterness_1.tinsethHopIbu)(old, bigGravity, postBoilL, recipe.boilTimeMin);
    const perGram = (0, bitterness_1.tinsethHopIbu)({ ...replacement, massG: 1, use: old.use, timeMin: old.timeMin, temperatureC: old.temperatureC }, bigGravity, postBoilL, recipe.boilTimeMin);
    const massG = target / perGram;
    return perGram > 0 && Number.isFinite(massG) ? massG : null;
}

} };
  m["types"] = { f: function (exports, require) {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });

} };
  m["units"] = { f: function (exports, require) {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.EBC_PER_SRM = exports.GAL_PER_L = exports.LB_PER_KG = void 0;
exports.LB_PER_KG = 2.2046;
exports.GAL_PER_L = 0.264172;
exports.EBC_PER_SRM = 1.97;

} };
  m["validation"] = { f: function (exports, require) {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.INGREDIENT_RANGES = void 0;
exports.validateFermentable = validateFermentable;
exports.validateHop = validateHop;
exports.validateYeast = validateYeast;
exports.INGREDIENT_RANGES = {
    potentialPpg: { min: 0, minInclusive: true, max: 50 },
    colourLovibond: { min: 0, minInclusive: true, max: 600 },
    alphaAcidPercent: { min: 0, minInclusive: false, max: 30 },
    attenuation: { min: 0, minInclusive: false, max: 1 },
};
function isRecord(value) {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}
function checkNumber(source, field) {
    const value = source[field];
    if (typeof value !== "number" || !Number.isFinite(value))
        return [{ field, message: `${field} must be a finite number` }];
    const { min, minInclusive, max } = exports.INGREDIENT_RANGES[field];
    if (value < min || (!minInclusive && value === min) || value > max) {
        return [{ field, message: `${field} must be ${minInclusive ? "from" : "above"} ${min} to ${max}` }];
    }
    return [];
}
/**
 * Problems with a fermentable's ingredient fields (empty means accepted).
 *
 * @formula Input validation, no formula: potentialPpg 0 to 50, colourLovibond 0 to 600, fermentable boolean
 * @catalogue none (input validation)
 * @source Krausenbrew input ranges, ADR 0002
 */
function validateFermentable(value) {
    if (!isRecord(value))
        return [{ field: "", message: "fermentable must be an object" }];
    const problems = [...checkNumber(value, "potentialPpg"), ...checkNumber(value, "colourLovibond")];
    if (typeof value.fermentable !== "boolean")
        problems.push({ field: "fermentable", message: "fermentable must be true or false" });
    return problems;
}
/**
 * Problems with a hop's ingredient fields (empty means accepted).
 *
 * @formula Input validation, no formula: alphaAcidPercent above 0 and at most 30
 * @catalogue none (input validation)
 * @source Krausenbrew input ranges, ADR 0002
 */
function validateHop(value) {
    if (!isRecord(value))
        return [{ field: "", message: "hop must be an object" }];
    return checkNumber(value, "alphaAcidPercent");
}
/**
 * Problems with a yeast's ingredient fields (empty means accepted).
 *
 * @formula Input validation, no formula: attenuation, a fraction, above 0 and at most 1
 * @catalogue none (input validation)
 * @source Krausenbrew input ranges, ADR 0002
 */
function validateYeast(value) {
    if (!isRecord(value))
        return [{ field: "", message: "yeast must be an object" }];
    return checkNumber(value, "attenuation");
}

} };
  m["volumes"] = { f: function (exports, require) {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PALMER_METRIC_CONSTANT = void 0;
exports.preBoilVolume = preBoilVolume;
exports.mashVolume = mashVolume;
exports.spargeVolume = spargeVolume;
exports.strikeTemperature = strikeTemperature;
/**
 * Pre-boil volume: batch size plus post-boil losses plus boil-off. No shrinkage.
 *
 * @formula V_preboil = V_batch + losses + boilOff_L/h x boil_min / 60
 * @catalogue 4.1
 * @source Grainfather, What are the calculations used in the Recipe Creator
 */
function preBoilVolume(batchSizeL, lossesL, boilOffLPerHour, boilTimeMin) {
    return batchSizeL + lossesL + (boilOffLPerHour * boilTimeMin) / 60;
}
/**
 * Mash water volume.
 *
 * @formula V_mash = grain_kg x ratio + dead space
 * @catalogue 4.2
 * @source Grainfather, Calculation - Mash and Sparge Water Volume
 */
function mashVolume(grainKg, equipment) {
    return grainKg * equipment.mashRatioLPerKg + equipment.mashDeadSpaceL;
}
/**
 * Sparge water volume.
 *
 * @formula V_sparge = V_preboil - V_mash + grain_kg x absorption
 * @catalogue 4.3
 * @source Grainfather, Calculation - Mash and Sparge Water Volume
 */
function spargeVolume(preBoilL, mashL, grainKg, grainAbsorptionLPerKg) {
    return preBoilL - mashL + grainKg * grainAbsorptionLPerKg;
}
/**
 * Single-infusion strike water temperature in C. Grainfather is not the oracle for this number;
 * it is tested against the published formula only.
 *
 * @formula Palmer strike water: T_w = (0.41 / r) x (T_target - T_grain) + T_target, r in L/kg
 * @catalogue 4.5
 * @source Palmer, How to Brew
 */
function strikeTemperature(targetC, grainTemperatureC, mashRatioLPerKg) {
    return (exports.PALMER_METRIC_CONSTANT / mashRatioLPerKg) * (targetC - grainTemperatureC) + targetC;
}
exports.PALMER_METRIC_CONSTANT = 0.41;

} };
  m["water"] = { f: function (exports, require) {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CALIBRATED_FRACTIONS = exports.GRAINFATHER_CALIBRATION = exports.SALT_FRACTIONS = exports.CACO3_EQUIVALENT_WEIGHT = exports.HCO3_PER_ALKALINITY = exports.ATOMIC_WEIGHT = void 0;
exports.calculateWater = calculateWater;
exports.bicarbonateToAlkalinity = bicarbonateToAlkalinity;
exports.alkalinityToBicarbonate = alkalinityToBicarbonate;
exports.ATOMIC_WEIGHT = {
    H: 1.01,
    C: 12.011,
    O: 15.999,
    Na: 22.99,
    Mg: 24.31,
    S: 32.06,
    Cl: 35.453,
    Ca: 40.08,
};
exports.HCO3_PER_ALKALINITY = 1.22;
exports.CACO3_EQUIVALENT_WEIGHT = 50.04;
const { H, C, O, Na, Mg, S, Cl, Ca } = exports.ATOMIC_WEIGHT;
const H2O = 2 * H + O;
const SO4 = S + 4 * O;
const HCO3 = H + C + 3 * O;
function fractions(formula, molarMass, gramsPerMole) {
    const f = (key) => (gramsPerMole[key] ?? 0) / molarMass;
    return {
        formula,
        molarMass,
        calcium: f("calcium"),
        magnesium: f("magnesium"),
        sodium: f("sodium"),
        chloride: f("chloride"),
        sulfate: f("sulfate"),
        alkalinityAsCaCO3: f("alkalinityAsCaCO3"),
    };
}
exports.SALT_FRACTIONS = {
    gypsum: fractions("CaSO4.2H2O", Ca + SO4 + 2 * H2O, { calcium: Ca, sulfate: SO4 }),
    calciumChlorideDihydrate: fractions("CaCl2.2H2O", Ca + 2 * Cl + 2 * H2O, { calcium: Ca, chloride: 2 * Cl }),
    calciumChlorideAnhydrous: fractions("CaCl2", Ca + 2 * Cl, { calcium: Ca, chloride: 2 * Cl }),
    epsomSalt: fractions("MgSO4.7H2O", Mg + SO4 + 7 * H2O, { magnesium: Mg, sulfate: SO4 }),
    canningSalt: fractions("NaCl", Na + Cl, { sodium: Na, chloride: Cl }),
    bakingSoda: fractions("NaHCO3", Na + HCO3, {
        sodium: Na,
        alkalinityAsCaCO3: HCO3 / exports.HCO3_PER_ALKALINITY,
    }),
    slakedLime: fractions("Ca(OH)2", Ca + 2 * (O + H), {
        calcium: Ca,
        alkalinityAsCaCO3: 2 * exports.CACO3_EQUIVALENT_WEIGHT,
    }),
};
exports.GRAINFATHER_CALIBRATION = {
    gypsumSulfateFraction: 0.5557,
    bakingSodaAlkalinityFraction: 0.58917,
};
exports.CALIBRATED_FRACTIONS = {
    ...exports.SALT_FRACTIONS,
    gypsum: { ...exports.SALT_FRACTIONS.gypsum, sulfate: exports.GRAINFATHER_CALIBRATION.gypsumSulfateFraction },
    bakingSoda: {
        ...exports.SALT_FRACTIONS.bakingSoda,
        alkalinityAsCaCO3: exports.GRAINFATHER_CALIBRATION.bakingSodaAlkalinityFraction,
    },
};
function round2(v) {
    return Math.round(v * 100) / 100;
}
function target(source, salts, volumeL, caCl2) {
    const parts = [
        [salts.gypsum, exports.CALIBRATED_FRACTIONS.gypsum],
        [salts.calciumChloride, caCl2],
        [salts.epsomSalt, exports.CALIBRATED_FRACTIONS.epsomSalt],
        [salts.canningSalt, exports.CALIBRATED_FRACTIONS.canningSalt],
        [salts.bakingSoda, exports.CALIBRATED_FRACTIONS.bakingSoda],
        [salts.slakedLime, exports.CALIBRATED_FRACTIONS.slakedLime],
    ];
    const add = (key) => parts.reduce((sum, [g, fr]) => sum + (g * fr[key] * 1000) / volumeL, 0);
    const calcium = source.calciumPpm + add("calcium");
    const magnesium = source.magnesiumPpm + add("magnesium");
    const alkalinity = source.alkalinityPpmAsCaCO3 + add("alkalinityAsCaCO3");
    const chloride = source.chloridePpm + add("chloride");
    const sulfate = source.sulfatePpm + add("sulfate");
    return {
        calciumPpm: calcium,
        magnesiumPpm: magnesium,
        sodiumPpm: source.sodiumPpm + add("sodium"),
        chloridePpm: chloride,
        sulfatePpm: sulfate,
        bicarbonatePpm: alkalinity * exports.HCO3_PER_ALKALINITY,
        alkalinityPpmAsCaCO3: alkalinity,
        residualAlkalinityPpmAsCaCO3: alkalinity - calcium / 1.4 - magnesium / 1.7,
        sulfateToChlorideRatio: sulfate / chloride,
        raUnverified: salts.bakingSoda !== 0 || salts.slakedLime !== 0,
    };
}
/**
 * Ion balance of the mash and sparge water after salt additions. Volumes are rounded to 2 decimals
 * before any ion arithmetic. Alkalinity is ppm as CaCO3, HCO3 = alkalinity x 1.22.
 *
 * @formula ion_ppm = source_ppm + sum(salt_g x ion_fraction x 1000 / V_L); RA = alkalinity - Ca/1.4 - Mg/1.7; SO4:Cl = SO4 / Cl
 * @catalogue 6.2
 * @source Grainfather water calculator fixtures (8 of 9 snapshots); molar masses per catalogue 6.2
 */
function calculateWater(input) {
    const caCl2 = input.calciumChlorideForm === "anhydrous"
        ? exports.CALIBRATED_FRACTIONS.calciumChlorideAnhydrous
        : exports.CALIBRATED_FRACTIONS.calciumChlorideDihydrate;
    return {
        mash: target(input.source, input.mashSalts, round2(input.mashVolumeL), caCl2),
        sparge: target(input.source, input.spargeSalts, round2(input.spargeVolumeL), caCl2),
    };
}
/**
 * @formula alkalinity_as_CaCO3 = HCO3 / 1.22
 * @catalogue 6.2
 * @source ADR 0002 stores HCO3; the engine takes alkalinity as CaCO3
 */
function bicarbonateToAlkalinity(hco3Ppm) {
    return hco3Ppm / exports.HCO3_PER_ALKALINITY;
}
/**
 * @formula HCO3 = alkalinity_as_CaCO3 x 1.22
 * @catalogue 6.2
 * @source ADR 0002 stores HCO3; the engine takes alkalinity as CaCO3
 */
function alkalinityToBicarbonate(alkalinityPpmAsCaCO3) {
    return alkalinityPpmAsCaCO3 * exports.HCO3_PER_ALKALINITY;
}

} };
  window.BrewCalc = r("index");
})();
