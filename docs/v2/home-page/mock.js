/* Shared mockup behaviour. Numbers come from window.BrewCalc (generated from packages/brew-calc). */
(function () {
  var EQUIPMENT = { lossesL: 0.2, boilOffLPerHour: 3.6, mashDeadSpaceL: 7, mashRatioLPerKg: 2.7, grainAbsorptionLPerKg: 1.043 };
  var BATCH_L = 23;
  var EFFICIENCY = 0.794;
  var byId = function (list, id) { return list.find(function (x) { return x.id === id; }); };

  function lines(starter) {
    return {
      fermentables: starter.fermentables.map(function (f, i) {
        var c = byId(Catalog.fermentables, f[0]);
        return { key: "f" + i, item: c, amount: f[1] };
      }),
      hops: starter.hops.map(function (h, i) {
        var c = byId(Catalog.hops, h[0]);
        return { key: "h" + i, item: c, amount: h[1], use: h[2], timeMin: h[3] };
      }),
      yeast: byId(Catalog.yeasts, starter.yeast),
      mashC: starter.mashC,
    };
  }

  function compute(l, batchL) {
    var recipe = {
      batchSizeL: batchL || BATCH_L,
      boilTimeMin: 60,
      efficiency: EFFICIENCY,
      fermentables: l.fermentables.map(function (f) {
        return { massKg: f.amount, potentialPpg: f.item.potentialPpg, colourLovibond: f.item.colourLovibond, use: "mash", fermentable: f.item.fermentable };
      }),
      hops: l.hops.map(function (h) {
        return { form: "pellet", massG: h.amount, alphaAcidPercent: h.item.alphaAcidPercent, use: h.use, timeMin: h.timeMin, temperatureC: h.use === "hopStand" ? 80 : null };
      }),
      yeasts: [{ attenuation: l.yeast.attenuation }],
      mashSteps: [{ temperatureC: l.mashC }],
    };
    return BrewCalc.calculateRecipe(recipe, EQUIPMENT);
  }

  var SRM_HEX = ["#FFE699", "#FFD878", "#FFCA5A", "#FFBF42", "#FBB123", "#F8A600", "#F39C00", "#EA8F00", "#E58500", "#DE7C00", "#D77200", "#CF6900", "#CB6200", "#C35900", "#BB5100", "#B54C00", "#B04500", "#A63E00", "#A13700", "#9B3200", "#952D00", "#8E2900", "#882300", "#821E00", "#7B1A00", "#771900", "#701400", "#6A0E00", "#660D00", "#5E0B00", "#5A0A02", "#600903", "#520907", "#4C0505", "#470606", "#440607", "#3F0708", "#3B0607", "#3A070B", "#36080A"];
  function srmHex(srm) { var i = Math.max(1, Math.min(40, Math.round(srm))); return SRM_HEX[i - 1]; }

  var fmt = {
    og: function (r) { return r.og.toFixed(3); },
    fg: function (r) { return r.fg.toFixed(3); },
    abv: function (r) { return r.abv.toFixed(1) + " %"; },
    ibu: function (r) { return Math.round(r.ibu).toString(); },
    ebc: function (r) { return Math.round(r.ebc).toString(); },
  };
  var USE = { boil: "boil", hopStand: "whirlpool", dryHop: "dry hop" };

  function numbersHtml(r, opts) {
    opts = opts || {};
    var cells = [["OG", fmt.og(r)], ["FG est.", fmt.fg(r)], ["ABV", fmt.abv(r)], ["IBU", fmt.ibu(r)], ["EBC", fmt.ebc(r)]];
    return '<dl class="numbers' + (opts.small ? " numbers--small" : "") + '">' +
      cells.map(function (c) { return '<div><dt>' + c[0] + '</dt><dd>' + c[1] + '</dd></div>'; }).join("") +
      '<div class="glass" aria-hidden="true" style="--beer:' + srmHex(r.srm) + '"></div></dl>';
  }

  function card(starter) {
    var r = compute(lines(starter));
    var hops = Array.from(new Set(starter.hops.map(function (h) { return byId(Catalog.hops, h[0]).name; }))).join(", ");
    return '<article class="starter">' +
      '<div class="starter__swatch" style="--beer:' + srmHex(r.srm) + '"></div>' +
      '<p class="starter__style">' + starter.style + '</p>' +
      '<h3><a href="starter.html#' + starter.slug + '">' + starter.name + '</a></h3>' +
      '<p class="starter__blurb">' + starter.blurb + '</p>' +
      '<p class="starter__stats"><span>' + fmt.abv(r) + '</span><span>' + fmt.ibu(r) + ' IBU</span><span>' + fmt.ebc(r) + ' EBC</span></p>' +
      '<p class="starter__hops">' + hops + '</p>' +
      '</article>';
  }

  function workbench(el, starter, opts) {
    opts = opts || {};
    var l = lines(starter);
    var base = compute(l);
    function row(kind, x) {
      var max = kind === "f" ? 8 : 150;
      var step = kind === "f" ? 0.05 : 1;
      var unit = kind === "f" ? " kg" : " g";
      var sub = kind === "h" ? '<span class="wb__when">' + USE[x.use] + (x.use === "dryHop" ? "" : " " + x.timeMin + " min") + "</span>" : "";
      return '<li class="wb__row"><label for="' + x.key + '"><span class="wb__name">' + x.item.name + "</span>" + sub + '</label>' +
        '<input type="range" id="' + x.key + '" data-key="' + x.key + '" min="0" max="' + max + '" step="' + step + '" value="' + x.amount + '">' +
        '<output for="' + x.key + '">' + (kind === "f" ? x.amount.toFixed(2) : x.amount) + unit + "</output></li>";
    }
    var targets = opts.targets
      ? '<fieldset class="wb__targets"><legend>Or set the result <span class="tag">slice 2</span></legend>' +
        '<label>IBU <input type="range" data-target="ibu" min="5" max="90" step="1" value="' + Math.round(base.ibu) + '"></label>' +
        '<label>OG <input type="range" data-target="og" min="1.030" max="1.090" step="0.001" value="' + base.og.toFixed(3) + '"></label>' +
        "</fieldset>"
      : "";
    el.innerHTML =
      '<div class="wb">' +
      '<header class="wb__head"><div><p class="eyebrow">Try it · ' + BATCH_L + ' L on a 30 L all-in-one</p><h3>' + starter.name + "</h3></div>" +
      '<button type="button" class="link wb__reset">Reset</button></header>' +
      '<div class="wb__numbers" aria-live="polite"></div>' +
      '<ul class="wb__list"><li class="wb__group">Malt</li>' + l.fermentables.map(function (f) { return row("f", f); }).join("") +
      '<li class="wb__group">Hops</li>' + l.hops.map(function (h) { return row("h", h); }).join("") + "</ul>" +
      targets +
      '<p class="wb__foot">Yeast: ' + l.yeast.name + " · mash " + l.mashC + ' °C. Numbers from the Krausenbrew calc engine, as you drag.</p>' +
      "</div>";
    var numbersEl = el.querySelector(".wb__numbers");
    var all = l.fermentables.concat(l.hops);
    function find(key) { return all.find(function (x) { return x.key === key; }); }
    function render() {
      var r = compute(l);
      numbersEl.innerHTML = numbersHtml(r);
      el.querySelectorAll("[data-target]").forEach(function (t) {
        if (document.activeElement !== t) t.value = t.dataset.target === "ibu" ? Math.round(r.ibu) : r.og.toFixed(3);
      });
    }
    function sync() {
      all.forEach(function (x) {
        var input = el.querySelector("#" + x.key);
        input.value = x.amount;
        input.nextElementSibling.textContent = x.key[0] === "f" ? x.amount.toFixed(2) + " kg" : Math.round(x.amount) + " g";
      });
    }
    el.addEventListener("input", function (e) {
      var t = e.target;
      if (t.dataset.key) {
        var x = find(t.dataset.key);
        x.amount = Number(t.value);
        sync();
      } else if (t.dataset.target) {
        var r = compute(l);
        var want = Number(t.value);
        if (t.dataset.target === "ibu" && r.ibu > 0) {
          var k = want / r.ibu;
          l.hops.forEach(function (h) { if (h.use !== "dryHop") h.amount = Math.min(150, h.amount * k); });
        } else if (t.dataset.target === "og") {
          var k2 = (want - 1) / (r.og - 1);
          l.fermentables.forEach(function (f) { f.amount = Math.min(8, f.amount * k2); });
        }
        sync();
      }
      render();
    });
    el.querySelector(".wb__reset").addEventListener("click", function () {
      l = lines(starter);
      all = l.fermentables.concat(l.hops);
      sync();
      render();
    });
    render();
  }

  window.Mock = { lines: lines, compute: compute, card: card, workbench: workbench, numbersHtml: numbersHtml, srmHex: srmHex, fmt: fmt, byId: byId };
})();
