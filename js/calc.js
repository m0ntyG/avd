/* Reine Rechenlogik des AVD-Rechners. UMD: Node (module.exports) und Browser (window.AVDCalc). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./data.js'));
  } else {
    root.AVDCalc = factory(root.AVDData);
  }
})(typeof self !== 'undefined' ? self : this, function (DEFAULT_DATA) {
  'use strict';

  var BROKER_KEYS = ['tradeRepublic', 'scalable', 'finanzenInvest'];
  var CONSTELLATIONS = ['bothDirect', 'A_direct_B_indirect', 'B_direct_A_indirect', 'A_direct_only', 'B_direct_only'];
  var PRESET_KEYS = ['empfehlung', 'optimaleZulage', 'minimal', 'besteVerteilung'];
  var STATUS_KEYS = ['direct', 'indirect', 'none'];
  var CHILD_STATUS_KEYS = ['standard', 'suchend', 'ausbildung', 'behinderung'];

  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function num(v, fallback) {
    var n = typeof v === 'number' ? v : Number(v);
    return Number.isFinite(n) ? n : fallback;
  }
  function round2(v) { return Math.round(v * 100) / 100; }
  function toBool(v, fallback) {
    if (typeof v === 'boolean') return v;
    if (typeof v === 'string') return v === 'true' || v === '1' || v === 'on';
    if (typeof v === 'number') return v !== 0;
    return fallback;
  }
  function ensureData(data) { return data || DEFAULT_DATA; }

  // ---------- Steuertarif (§ 32a EStG) ----------

  function tariffTaxSingle(zvE, data) {
    var p = ensureData(data).tax.tariff;
    var x = Math.floor(Math.max(0, num(zvE, 0)));
    if (x <= p.grundfreibetrag) return 0;
    if (x <= p.z2End) {
      var y = (x - p.grundfreibetrag) / 10000;
      return Math.floor((p.z2.a * y + p.z2.b) * y);
    }
    if (x <= p.z3End) {
      var z = (x - p.z2End) / 10000;
      return Math.floor((p.z3.a * z + p.z3.b) * z + p.z3.c);
    }
    if (x <= p.z4End) return Math.floor(p.z4.rate * x - p.z4.offset);
    return Math.floor(p.z5.rate * x - p.z5.offset);
  }

  function tariffTax(zvE, splitting, data) {
    var d = ensureData(data);
    var x = Math.max(0, num(zvE, 0));
    if (splitting === false) return tariffTaxSingle(x, d);
    return 2 * tariffTaxSingle(x / 2, d);
  }

  function soli(est, splitting, data) {
    var p = ensureData(data).tax.soli;
    var fg = splitting === false ? p.freigrenzeSingle : p.freigrenzeSplitting;
    var e = Math.max(0, num(est, 0));
    if (e <= fg) return 0;
    return Math.min(p.rate * e, p.milderung * (e - fg));
  }

  function totalTaxFromEst(est, splitting, kirchensteuer, data) {
    var e = Math.max(0, num(est, 0));
    var kist = Math.max(0, num(kirchensteuer, 0)) / 100 * e;
    return e + soli(e, splitting, data) + kist;
  }

  function totalTaxOnZvE(zvE, splitting, kirchensteuer, data) {
    var d = ensureData(data);
    var est = tariffTax(zvE, splitting, d);
    var s = soli(est, splitting, d);
    var kist = Math.max(0, num(kirchensteuer, 0)) / 100 * est;
    return { est: est, soli: s, kist: kist, total: est + s + kist };
  }

  // ---------- Brutto -> zvE (Näherung) ----------

  function vorsorgepauschale(brutto, opts, data) {
    var d = ensureData(data);
    var vp = d.tax.vorsorge;
    var o = opts || {};
    var B = Math.max(0, num(brutto, 0));
    var zusatz = Math.max(0, num(o.zusatzbeitrag, d.defaults.zusatzbeitrag));
    var rv = vp.rvRate * Math.min(B, vp.rvBbg);
    var kv = (vp.kvRate + vp.kvZusatzTeil * zusatz / 100) * Math.min(B, vp.kvBbg);
    var pvRate = (o.sachsen ? vp.pvSachsenRate : vp.pvRate) + (o.kinderlos ? vp.pvKinderlosRate : 0);
    var pv = pvRate * Math.min(B, vp.pvBbg);
    var av = vp.avRate * Math.min(B, vp.avBbg);
    // AV nur anteilig ansetzen, soweit KV + PV + AV die Grenze (1.900 €) nicht übersteigen
    var avIncludedAmount = Math.min(av, Math.max(0, vp.avLimit - (kv + pv)));
    var sum = rv + kv + pv + avIncludedAmount;
    return { rv: rv, kv: kv, pv: pv, av: av, avIncludedAmount: avIncludedAmount, avIncluded: avIncludedAmount > 0, sum: sum };
  }

  function zvEFromBrutto(brutto, opts, data) {
    var d = ensureData(data);
    var B = Math.max(0, num(brutto, 0));
    var vp = vorsorgepauschale(B, opts, d);
    return Math.max(0, B - d.tax.werbungskosten - d.tax.sonderausgaben - vp.sum);
  }

  function hasChildrenBornBy(children, year) {
    if (!Array.isArray(children)) return Number(children) > 0;
    for (var i = 0; i < children.length; i++) {
      var bd = parseDateParts(children[i] && children[i].birthDate);
      if (bd && bd.y <= year) return true;
    }
    return false;
  }

  function householdZvE(state, data) {
    var d = ensureData(data);
    var s = state || {};
    var children = Array.isArray(s.children) ? s.children : (typeof s.children === 'number' ? s.children : d.defaults.children);
    var opts = {
      zusatzbeitrag: num(s.zusatzbeitrag, d.defaults.zusatzbeitrag),
      sachsen: !!s.sachsen,
      kinderlos: !hasChildrenBornBy(children, d.firstYear)
    };
    var zvEA = zvEFromBrutto(s.bruttoA, opts, d);
    var zvEB = zvEFromBrutto(s.bruttoB, opts, d);
    return { zvEA: zvEA, zvEB: zvEB, total: zvEA + zvEB };
  }

  // ---------- Kinder: Kindergeld-Eligibility ----------

  function parseDateParts(str) {
    if (typeof str !== 'string') return null;
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str.trim());
    if (!m) return null;
    var y = Number(m[1]), mo = Number(m[2]), day = Number(m[3]);
    if (y < 1900 || y > 2100 || mo < 1 || mo > 12 || day < 1 || day > 31) return null;
    var dt = new Date(Date.UTC(y, mo - 1, day));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== day) return null;
    return { y: y, m: mo, d: day };
  }

  function childStatusLimit(status, data) {
    var list = ensureData(data).childStatuses || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].key === status) return list[i].limit;
    }
    return 18;
  }

  /* Kindergeld-berechtigt im Kalenderjahr, wenn in mindestens einem Monat berechtigt.
   * Maßgeblich ist das Alter am Monatsersten (y-m-01); Geburtstag am 1. → kein Anspruch in dem Monat.
   * Noch nicht geborene Kinder: ab Geburtsmonat. */
  function isChildEligible(child, year, data) {
    var ch = child || {};
    var bd = parseDateParts(ch.birthDate);
    if (!bd) return false;
    var y = Math.round(num(year, 0));
    if (y < bd.y) return false;
    var limit = childStatusLimit(ch.status, data);
    if (limit === Infinity) return true;
    for (var m = 1; m <= 12; m++) {
      if (y === bd.y && m < bd.m) continue; // noch nicht geboren
      var age = y - bd.y;
      if (m < bd.m || (m === bd.m && 1 < bd.d)) age -= 1;
      if (age < limit) return true;
    }
    return false;
  }

  // ---------- Zulagen ----------

  function grundzulageDirect(C, data) {
    var ded = ensureData(data).deduction;
    var c = Math.max(0, num(C, 0));
    if (c < ded.minContribution) return 0;
    var raw = ded.directMatchRate * Math.min(c, ded.directMatchThreshold) +
      ded.directMatchRateAbove * Math.max(0, Math.min(c, ded.maxContribution) - ded.directMatchThreshold);
    return Math.min(ded.directBaseZulage, raw);
  }

  function grundzulageIndirect(Cdirect, Cindirect, data) {
    var ded = ensureData(data).deduction;
    var ci = Math.max(0, num(Cindirect, 0));
    if (ci < ded.indirectMaxContribution) return 0;
    return Math.min(ded.indirectBaseZulage, grundzulageDirect(Cdirect, data));
  }

  function kinderzulageDirect(C, nChildren, data) {
    var ded = ensureData(data).deduction;
    var c = Math.max(0, num(C, 0));
    var n = Math.max(0, Math.round(num(nChildren, 0)));
    if (c < ded.minContribution) return 0;
    return n * Math.min(ded.childZulage, c);
  }

  function kinderzulageIndirect(Cdirect, Cindirect, nChildren, data) {
    var ded = ensureData(data).deduction;
    var cd = Math.max(0, num(Cdirect, 0));
    var ci = Math.max(0, num(Cindirect, 0));
    var n = Math.max(0, Math.round(num(nChildren, 0)));
    if (ci < ded.indirectMaxContribution || cd < ded.minContribution) return 0;
    return n * Math.min(ded.childZulage, cd);
  }

  function roleForPerson(constellation, person) {
    if (constellation === 'bothDirect') return 'direct';
    if (constellation === 'A_direct_B_indirect') return person === 'A' ? 'direct' : 'indirect';
    if (constellation === 'B_direct_A_indirect') return person === 'A' ? 'indirect' : 'direct';
    if (constellation === 'A_direct_only') return person === 'A' ? 'direct' : 'none';
    if (constellation === 'B_direct_only') return person === 'B' ? 'direct' : 'none';
    return 'none';
  }

  /* Erwartet effektive Beiträge (direkt <= 1800, mittelbar 0/120), Kinder mit Geburtsdatum/Status,
   * assignments je Kind 'A'|'B' und Kalenderjahr. Bonus nur, wenn isFirstYear true. */
  function computeZulagen(input, data) {
    var d = ensureData(data);
    var ded = d.deduction;
    var v = input || {};
    var constellation = v.constellation;
    var roleA = roleForPerson(constellation, 'A');
    var roleB = roleForPerson(constellation, 'B');
    var cA = Math.max(0, num(v.cA, 0));
    var cB = Math.max(0, num(v.cB, 0));
    var ageA = num(v.ageA, 99), ageB = num(v.ageB, 99);
    var children = Array.isArray(v.children) ? v.children : [];
    var assignments = Array.isArray(v.assignments)
      ? v.assignments
      : children.map(function (c) { return c && c.assign === 'B' ? 'B' : 'A'; });
    var year = v.year !== undefined && v.year !== null ? Math.round(num(v.year, d.firstYear)) : d.firstYear;
    var isFirstYear = v.isFirstYear !== false;

    var gA = roleA === 'direct' ? grundzulageDirect(cA, d) : (roleA === 'indirect' ? grundzulageIndirect(cB, cA, d) : 0);
    var gB = roleB === 'direct' ? grundzulageDirect(cB, d) : (roleB === 'indirect' ? grundzulageIndirect(cA, cB, d) : 0);

    function childAmountFor(person) {
      var role = person === 'A' ? roleA : roleB;
      var own = person === 'A' ? cA : cB;
      if (role === 'direct') return kinderzulageDirect(own, 1, d);
      if (role === 'indirect') {
        var directC = person === 'A' ? cB : cA;
        return kinderzulageIndirect(directC, own, 1, d);
      }
      return 0;
    }
    var amtA = childAmountFor('A');
    var amtB = childAmountFor('B');
    var kA = 0, kB = 0, kidsAssignedA = 0, kidsAssignedB = 0, kidsEligibleA = 0, kidsEligibleB = 0, paidKidsA = 0, paidKidsB = 0;
    for (var i = 0; i < children.length; i++) {
      var ch = children[i] || {};
      var assign = assignments[i] === 'B' ? 'B' : 'A';
      if (assign === 'A') kidsAssignedA++; else kidsAssignedB++;
      if (!isChildEligible(ch, year, d)) continue;
      if (assign === 'A') {
        kidsEligibleA++;
        if (amtA > 0) { kA += amtA; paidKidsA++; }
      } else {
        kidsEligibleB++;
        if (amtB > 0) { kB += amtB; paidKidsB++; }
      }
    }

    var bonusA = 0, bonusB = 0;
    if (isFirstYear) {
      if (roleA === 'direct' && ageA < ded.entryBonusAge && cA >= ded.minContribution) bonusA = ded.entryBonus;
      if (roleB === 'direct' && ageB < ded.entryBonusAge && cB >= ded.minContribution) bonusB = ded.entryBonus;
    }

    var zA = gA + kA, zB = gB + kB;
    return {
      constellation: constellation,
      year: year,
      kidsAssignedA: kidsAssignedA, kidsAssignedB: kidsAssignedB,
      kidsEligibleA: kidsEligibleA, kidsEligibleB: kidsEligibleB,
      paidKidsA: paidKidsA, paidKidsB: paidKidsB,
      gA: gA, gB: gB, kA: kA, kB: kB,
      zA: zA, zB: zB, zTotal: zA + zB,
      bonusA: bonusA, bonusB: bonusB, bonusTotal: bonusA + bonusB
    };
  }

  /* § 10a Sonderausgabenabzug (ohne Berufseinsteigerbonus). */
  function sonderausgabenabzug(v, zul, data) {
    var ded = ensureData(data).deduction;
    var constellation = v.constellation;
    var rawA = clamp(num(v.cA, 0), 0, ded.maxContribution);
    var rawB = clamp(num(v.cB, 0), 0, ded.maxContribution);
    var cA = rawA >= ded.minContribution ? rawA : 0;
    var cB = rawB >= ded.minContribution ? rawB : 0;
    var z = num(zul && zul.zTotal, 0);
    if (constellation === 'bothDirect') return (cA + zul.zA) + (cB + zul.zB);
    if (constellation === 'A_direct_B_indirect') {
      var ownA = Math.min(cA, ded.maxContribution);
      var room = Math.min(cB, ded.maxContribution + ded.indirectRoomExtra - ownA);
      return ownA + room + z;
    }
    if (constellation === 'B_direct_A_indirect') {
      var ownB = Math.min(cB, ded.maxContribution);
      var roomB = Math.min(cA, ded.maxContribution + ded.indirectRoomExtra - ownB);
      return ownB + roomB + z;
    }
    if (constellation === 'A_direct_only') return cA + z;
    if (constellation === 'B_direct_only') return cB + z;
    return cA + cB + z;
  }

  // ---------- Günstigerprüfung & Jahressteuer ----------

  function annualAvdTax(input, data) {
    var d = ensureData(data);
    var zvE = Math.max(0, num(input.zvE, 0));
    var D = Math.max(0, num(input.D, 0));
    var Z = Math.max(0, num(input.Z, 0));
    var splitting = input.splitting !== false;
    var kistPct = Math.max(0, num(input.kirchensteuer, 0));

    var E0 = tariffTax(zvE, splitting, d);
    var E1 = tariffTax(Math.max(0, zvE - D), splitting, d);
    var saving = E0 - E1;
    var finalEst, refundEst;
    if (saving > Z + 1e-9) {
      finalEst = E1 + Z;
      refundEst = saving - Z;
    } else {
      finalEst = E0;
      refundEst = 0;
    }
    var soli0 = soli(E0, splitting, d);
    var soliFinal = soli(finalEst, splitting, d);
    var kist0 = kistPct / 100 * E0;
    var kistFinal = kistPct / 100 * finalEst;
    var taxWithout = E0 + soli0 + kist0;
    var taxWith = finalEst + soliFinal + kistFinal;
    return {
      E0: E0, E1: E1, D: D, Z: Z, saving: saving,
      finalEst: finalEst, refundEst: refundEst,
      soli0: soli0, soliFinal: soliFinal,
      kist0: kist0, kistFinal: kistFinal,
      taxWithout: taxWithout, taxWith: taxWith,
      refundTotal: taxWithout - taxWith,
      taxBenefit: taxWithout - taxWith
    };
  }

  /* Auszahlungssteuer eines Jahres auf Haushaltsebene:
   * taxTotal(tariff(baseExcl + max(0, payout - 102))) - taxTotal(tariff(baseExcl)), ohne D. */
  function payoutTax(input, data) {
    var d = ensureData(data);
    var baseExcl = Math.max(0, num(input.baseExcl, 0));
    var gross = Math.max(0, num(input.payoutGross, 0));
    var splitting = input.splitting !== false;
    var kistPct = Math.max(0, num(input.kirchensteuer, 0));
    if (gross <= 0) return 0;
    var taxable = Math.max(0, gross - d.tax.wkPauschbetragPayout);
    if (taxable <= 0) return 0;
    var excl = totalTaxOnZvE(baseExcl, splitting, kistPct, d).total;
    var incl = totalTaxOnZvE(baseExcl + taxable, splitting, kistPct, d).total;
    return Math.max(0, incl - excl);
  }

  // ---------- Statusse & Konstellationen ----------

  function hasDirectStatus(statusA, statusB) {
    return statusA === 'direct' || statusB === 'direct';
  }

  function feasibleConstellations(statusA, statusB) {
    var aD = statusA === 'direct', bD = statusB === 'direct';
    var aI = statusA === 'indirect', bI = statusB === 'indirect';
    var list = [];
    if (aD && bD) list = ['bothDirect', 'A_direct_only', 'B_direct_only'];
    else if (aD && bI) list = ['A_direct_B_indirect', 'A_direct_only'];
    else if (aD) list = ['A_direct_only'];
    else if (bD && aI) list = ['B_direct_A_indirect', 'B_direct_only'];
    else if (bD) list = ['B_direct_only'];
    return list;
  }

  function availableBrokerKeys(state) {
    var s = state || {};
    if (s.useEtf210) {
      return BROKER_KEYS.filter(function (k) { return DEFAULT_DATA.etf210.availableBrokers.indexOf(k) >= 0; });
    }
    return BROKER_KEYS.slice();
  }

  // ---------- Broker-Kosten ----------

  function effectiveTer(broker, year, options) {
    if (options && options.useEtf210) return DEFAULT_DATA.etf210.ter;
    var b = broker || {};
    var ter = Math.max(0, num(b.ter, 0));
    var refundPct = clamp(num(b.refundPct, 0), 0, 100);
    var until = num(b.refundUntilYear, 0);
    if (until > 0 && year <= until) return ter * (1 - refundPct / 100);
    return ter;
  }

  function yearlyFeeRatePct(broker, year, options) {
    var b = broker || {};
    return Math.max(0, num(b.depotFee, 0)) + effectiveTer(b, year, options);
  }

  // ---------- Normalisierung ----------

  function copyChild(c) {
    return { birthDate: c && c.birthDate, status: c && c.status, assign: c && c.assign };
  }

  function normalizeChildren(raw, data) {
    var d = ensureData(data);
    var defChildren = (d.defaults && Array.isArray(d.defaults.children)) ? d.defaults.children : [];
    if (!Array.isArray(raw)) return defChildren.map(copyChild);
    return raw.slice(0, 6).map(function (c) {
      c = c || {};
      var birthDate = (typeof c.birthDate === 'string' && parseDateParts(c.birthDate)) ? c.birthDate.trim() : '';
      var status = CHILD_STATUS_KEYS.indexOf(c.status) >= 0 ? c.status : 'standard';
      var assign = c.assign === 'B' ? 'B' : 'A';
      return { birthDate: birthDate, status: status, assign: assign };
    });
  }

  function normalizeState(partial, data) {
    var d = ensureData(data);
    var def = d.defaults;
    var ded = d.deduction;
    var src = partial || {};
    var s = {};

    var ageARaw = src.ageA !== undefined ? src.ageA : (src.age !== undefined ? src.age : def.ageA);
    var ageBRaw = src.ageB !== undefined ? src.ageB : (src.age !== undefined ? src.age : def.ageB);
    s.ageA = clamp(Math.round(num(ageARaw, def.ageA)), 18, 65);
    s.ageB = clamp(Math.round(num(ageBRaw, def.ageB)), 18, 65);
    var retARaw = src.retirementAgeA !== undefined ? src.retirementAgeA : (src.retirementAge !== undefined ? src.retirementAge : def.retirementAgeA);
    var retBRaw = src.retirementAgeB !== undefined ? src.retirementAgeB : (src.retirementAge !== undefined ? src.retirementAge : def.retirementAgeB);
    s.retirementAgeA = clamp(Math.round(num(retARaw, def.retirementAgeA)), 65, 70);
    s.retirementAgeB = clamp(Math.round(num(retBRaw, def.retirementAgeB)), 65, 70);
    if (s.retirementAgeA <= s.ageA) s.retirementAgeA = Math.min(70, s.ageA + 1);
    if (s.retirementAgeB <= s.ageB) s.retirementAgeB = Math.min(70, s.ageB + 1);

    s.statusA = STATUS_KEYS.indexOf(src.statusA) >= 0 ? src.statusA : def.statusA;
    s.statusB = STATUS_KEYS.indexOf(src.statusB) >= 0 ? src.statusB : def.statusB;
    s.children = normalizeChildren(src.children !== undefined ? src.children : def.children, d);

    s.bruttoA = clamp(num(src.bruttoA, def.bruttoA), 0, 10000000);
    s.bruttoB = clamp(num(src.bruttoB, def.bruttoB), 0, 10000000);
    s.zusatzbeitrag = clamp(num(src.zusatzbeitrag, def.zusatzbeitrag), 0, 10);
    var kist = Math.round(num(src.kirchensteuer, def.kirchensteuer));
    s.kirchensteuer = d.tax.kistRates.indexOf(kist) >= 0 ? kist : 0;
    s.sachsen = toBool(src.sachsen, def.sachsen);
    // Neue Sparrate gesamt; alte Zustände mit etfMonthly/monthlyBudget gnädig übernehmen
    var savingsRaw = src.savingsRate !== undefined ? src.savingsRate
      : (src.etfMonthly !== undefined ? src.etfMonthly
        : (src.monthlyBudget !== undefined ? src.monthlyBudget : def.savingsRate));
    s.savingsRate = clamp(num(savingsRaw, def.savingsRate), 0, 1000000);
    var etfName = (src.etfName !== undefined ? String(src.etfName) : def.etfName).trim().slice(0, 160);
    s.etfName = etfName || def.etfName;
    s.useEtf210 = toBool(src.useEtf210, def.useEtf210);
    s.dynamic = clamp(num(src.dynamic, def.dynamic), 0, 20);
    s.returnRate = clamp(num(src.returnRate, def.returnRate), -5, 25);
    s.inflation = clamp(num(src.inflation, def.inflation), -5, 20);
    s.retirementOtherFactor = clamp(num(src.retirementOtherFactor, def.retirementOtherFactor), 0, 100);
    s.lumpSum30 = toBool(src.lumpSum30, def.lumpSum30);
    s.payoutForm = src.payoutForm === 'leibrente' ? 'leibrente' : 'auszahlplan';
    s.leibrenteRate = clamp(num(src.leibrenteRate, def.leibrenteRate), 0.1, 20);
    var minLeibAge = Math.max(s.retirementAgeA, s.retirementAgeB) + 1;
    s.leibrenteUntilAge = clamp(Math.round(num(src.leibrenteUntilAge, def.leibrenteUntilAge)), minLeibAge, 110);

    s.brokers = {};
    var srcBrokers = src.brokers || {};
    BROKER_KEYS.forEach(function (key) {
      var defB = d.brokers[key];
      var sb = srcBrokers[key] || {};
      s.brokers[key] = {
        depotFee: clamp(num(sb.depotFee, defB.depotFee), 0, 10),
        ter: clamp(num(sb.ter, defB.ter), 0, 10),
        refundPct: clamp(num(sb.refundPct, defB.refundPct), 0, 100),
        refundUntilYear: clamp(Math.round(num(sb.refundUntilYear, defB.refundUntilYear)), 0, 2100),
        orderFeeYear: clamp(num(sb.orderFeeYear, defB.orderFeeYear), 0, 10000)
      };
    });

    s.selectedBroker = BROKER_KEYS.indexOf(src.selectedBroker) >= 0 ? src.selectedBroker : def.selectedBroker;
    if (s.useEtf210 && s.selectedBroker === 'finanzenInvest') s.selectedBroker = 'tradeRepublic';

    var feasible = feasibleConstellations(s.statusA, s.statusB);
    s.constellation = CONSTELLATIONS.indexOf(src.constellation) >= 0 ? src.constellation : def.constellation;
    if (feasible.length && feasible.indexOf(s.constellation) < 0) s.constellation = feasible[0];

    s.cA = clamp(num(src.cA, def.cA), 0, ded.maxContribution);
    s.cB = clamp(num(src.cB, def.cB), 0, ded.maxContribution);
    s.preset = PRESET_KEYS.indexOf(src.preset) >= 0 || src.preset === 'manual' ? src.preset : def.preset;
    return s;
  }

  function validateRaw(partial, data) {
    var d = ensureData(data);
    var ded = d.deduction;
    var src = partial || {};
    var errors = [];
    var n = function (k) { return num(src[k], NaN); };
    var finite = function (v) { return Number.isFinite(v); };

    // Pflicht-Zahlenfelder: leere/ungültige Eingaben nicht still auf Defaults abbilden
    [
      ['ageA', 'Alter A'], ['ageB', 'Alter B'],
      ['retirementAgeA', 'Renteneintrittsalter A'], ['retirementAgeB', 'Renteneintrittsalter B'],
      ['bruttoA', 'Bruttoeinkommen A'], ['bruttoB', 'Bruttoeinkommen B'],
      ['savingsRate', 'Sparrate'], ['zusatzbeitrag', 'Zusatzbeitrag KV'],
      ['dynamic', 'Dynamik'], ['returnRate', 'Rendite'], ['inflation', 'Inflation'],
      ['retirementOtherFactor', 'Ruhestands-Einkommensfaktor'],
      ['leibrenteRate', 'Leibrentenrate'], ['leibrenteUntilAge', 'Leibrente bis Alter'],
      ['cA', 'Beitrag A'], ['cB', 'Beitrag B']
    ].forEach(function (pair) {
      var k = pair[0];
      if (src[k] !== undefined && !Number.isFinite(Number(src[k]))) {
        errors.push(pair[1] + ' muss eine gültige Zahl sein.');
      } else if (src[k] === '') {
        errors.push(pair[1] + ' muss eine gültige Zahl sein.');
      }
    });

    if (STATUS_KEYS.indexOf(src.statusA) < 0) errors.push('Status A ist ungültig.');
    if (STATUS_KEYS.indexOf(src.statusB) < 0) errors.push('Status B ist ungültig.');
    if (STATUS_KEYS.indexOf(src.statusA) >= 0 && STATUS_KEYS.indexOf(src.statusB) >= 0 && !hasDirectStatus(src.statusA, src.statusB)) {
      errors.push('Mindestens ein Ehegatte muss direkt förderberechtigt sein (Status A oder B).');
    }
    if (finite(n('ageA')) && (n('ageA') < 18 || n('ageA') > 65)) errors.push('Alter A muss zwischen 18 und 65 Jahren liegen.');
    if (finite(n('ageB')) && (n('ageB') < 18 || n('ageB') > 65)) errors.push('Alter B muss zwischen 18 und 65 Jahren liegen.');
    if (finite(n('retirementAgeA')) && (n('retirementAgeA') < 65 || n('retirementAgeA') > 70)) errors.push('Renteneintrittsalter A muss zwischen 65 und 70 Jahren liegen.');
    if (finite(n('retirementAgeB')) && (n('retirementAgeB') < 65 || n('retirementAgeB') > 70)) errors.push('Renteneintrittsalter B muss zwischen 65 und 70 Jahren liegen.');
    if (finite(n('ageA')) && finite(n('retirementAgeA')) && n('retirementAgeA') <= n('ageA')) errors.push('Renteneintrittsalter A muss über Alter A liegen (Ansparphase mindestens 1 Jahr).');
    if (finite(n('ageB')) && finite(n('retirementAgeB')) && n('retirementAgeB') <= n('ageB')) errors.push('Renteneintrittsalter B muss über Alter B liegen (Ansparphase mindestens 1 Jahr).');

    if (src.children !== undefined && !Array.isArray(src.children)) {
      errors.push('Kinder müssen als Liste mit Geburtsdatum, Status und Zuordnung vorliegen.');
    } else if (Array.isArray(src.children)) {
      if (src.children.length > 6) errors.push('Höchstens 6 Kinder.');
      src.children.forEach(function (ch, i) {
        ch = ch || {};
        if (!parseDateParts(ch.birthDate)) errors.push('Kind ' + (i + 1) + ': Geburtsdatum ungültig (JJJJ-MM-TT).');
        if (CHILD_STATUS_KEYS.indexOf(ch.status) < 0) errors.push('Kind ' + (i + 1) + ': Kindergeld-Status ungültig.');
        if (ch.assign !== 'A' && ch.assign !== 'B') errors.push('Kind ' + (i + 1) + ': Zuordnung muss A oder B sein.');
      });
    }

    if (finite(n('bruttoA')) && n('bruttoA') < 0) errors.push('Bruttoeinkommen A darf nicht negativ sein.');
    if (finite(n('bruttoB')) && n('bruttoB') < 0) errors.push('Bruttoeinkommen B darf nicht negativ sein.');
    if (finite(n('savingsRate')) && n('savingsRate') < 0) errors.push('Sparrate darf nicht negativ sein.');
    if (finite(n('zusatzbeitrag')) && (n('zusatzbeitrag') < 0 || n('zusatzbeitrag') > 10)) errors.push('Zusatzbeitrag KV muss zwischen 0 % und 10 % liegen.');
    if (finite(n('dynamic')) && (n('dynamic') < 0 || n('dynamic') > 20)) errors.push('Dynamik muss zwischen 0 % und 20 % liegen.');
    if (finite(n('returnRate')) && (n('returnRate') < -5 || n('returnRate') > 25)) errors.push('Rendite muss zwischen −5 % und 25 % liegen.');
    if (finite(n('inflation')) && (n('inflation') < -5 || n('inflation') > 20)) errors.push('Inflation muss zwischen −5 % und 20 % liegen.');
    if (finite(n('retirementOtherFactor')) && (n('retirementOtherFactor') < 0 || n('retirementOtherFactor') > 100)) errors.push('Ruhestands-Einkommensfaktor muss zwischen 0 % und 100 % liegen.');
    if (finite(n('leibrenteRate')) && (n('leibrenteRate') < 0.1 || n('leibrenteRate') > 20)) errors.push('Leibrentenrate muss zwischen 0,1 % und 20 % liegen.');
    if (finite(n('leibrenteUntilAge'))) {
      var maxRet = Math.max(finite(n('retirementAgeA')) ? n('retirementAgeA') : 0, finite(n('retirementAgeB')) ? n('retirementAgeB') : 0);
      if (n('leibrenteUntilAge') > 110 || n('leibrenteUntilAge') <= maxRet) errors.push('Leibrente bis Alter muss über beiden Renteneintrittsaltern und höchstens 110 liegen.');
    }
    if (finite(n('cA')) && (n('cA') < 0 || n('cA') > ded.maxContribution)) errors.push('Beitrag A muss zwischen 0 € und ' + ded.maxContribution + ' € liegen.');
    if (finite(n('cB')) && (n('cB') < 0 || n('cB') > ded.maxContribution)) errors.push('Beitrag B muss zwischen 0 € und ' + ded.maxContribution + ' € liegen.');
    if (src.useEtf210 === true || src.useEtf210 === 'true' || src.useEtf210 === '1') {
      if (src.selectedBroker === 'finanzenInvest') errors.push('Finanzen invest ist im ETF210-Modus nicht verfügbar (nur Trade Republic/Scalable-Selbstentscheider).');
    }
    if (src.brokers) {
      BROKER_KEYS.forEach(function (key) {
        var b = src.brokers[key] || {};
        ['depotFee', 'ter', 'refundPct', 'refundUntilYear', 'orderFeeYear'].forEach(function (f) {
          if (num(b[f], 0) < 0) errors.push('Broker-Konditionen dürfen nicht negativ sein.');
        });
      });
    }
    return errors;
  }

  function normalizeVariant(variant, state, data) {
    var d = ensureData(data);
    var ded = d.deduction;
    var v = variant || {};
    var s = state || {};
    var children = Array.isArray(s.children) ? s.children : [];
    var feasible = feasibleConstellations(s.statusA, s.statusB);
    var constellation = CONSTELLATIONS.indexOf(v.constellation) >= 0 ? v.constellation : 'bothDirect';
    if (feasible.length && feasible.indexOf(constellation) < 0) constellation = feasible[0];
    var roleA = roleForPerson(constellation, 'A');
    var roleB = roleForPerson(constellation, 'B');

    var cA = clamp(num(v.cA, 0), 0, ded.maxContribution);
    var cB = clamp(num(v.cB, 0), 0, ded.maxContribution);
    // Nur geförderte Beiträge: 0 oder mindestens 120 € (mittelbar genau 120 €)
    if (roleA === 'none') cA = 0;
    else if (roleA === 'indirect') cA = cA >= ded.indirectMaxContribution ? ded.indirectMaxContribution : 0;
    else if (cA > 0 && cA < ded.minContribution) cA = 0;
    if (roleB === 'none') cB = 0;
    else if (roleB === 'indirect') cB = cB >= ded.indirectMaxContribution ? ded.indirectMaxContribution : 0;
    else if (cB > 0 && cB < ded.minContribution) cB = 0;

    var assignments = children.map(function (ch, i) {
      var a;
      if (Array.isArray(v.assignments)) a = v.assignments[i];
      else a = ch && ch.assign;
      return a === 'B' ? 'B' : 'A';
    });

    var broker = BROKER_KEYS.indexOf(v.broker) >= 0 ? v.broker
      : (BROKER_KEYS.indexOf(s.selectedBroker) >= 0 ? s.selectedBroker : 'tradeRepublic');
    if (s.useEtf210 && broker === 'finanzenInvest') broker = 'tradeRepublic';

    return {
      constellation: constellation,
      cA: round2(cA),
      cB: round2(cB),
      assignments: assignments,
      broker: broker
    };
  }

  function variantKey(variant) {
    return [variant.constellation, round2(variant.cA), round2(variant.cB), variant.assignments.join(''), variant.broker].join('|');
  }

  // ---------- Simulation (zwei Depots, eigene Horizonte) ----------

  function directContribForYear(initial, growth, maxContribution) {
    if (initial <= 0) return 0;
    return Math.min(maxContribution, initial * growth);
  }

  function simulateVariant(stateInput, variantInput, options) {
    var opts = options || {};
    var d = ensureData(opts.data);
    var ded = d.deduction;
    var state = normalizeState(stateInput, d);
    var v = normalizeVariant(variantInput, state, d);
    var originBroker = state.brokers[v.broker] || d.brokers[v.broker];
    var zeroCosts = !!opts.zeroCosts;
    var costBroker = zeroCosts ? { depotFee: 0, ter: 0, refundPct: 0, refundUntilYear: 0, orderFeeYear: 0 } : originBroker;
    var costOpts = { useEtf210: zeroCosts ? false : !!state.useEtf210 };

    var nA = Math.max(1, state.retirementAgeA - state.ageA);
    var nB = Math.max(1, state.retirementAgeB - state.ageB);
    var T = Math.max(nA, nB);

    var roleA = roleForPerson(v.constellation, 'A');
    var roleB = roleForPerson(v.constellation, 'B');
    var contractA = roleA !== 'none';
    var contractB = roleB !== 'none';

    var children = state.children;
    function zvEOpts(kinderlos) {
      return { zusatzbeitrag: state.zusatzbeitrag, sachsen: state.sachsen, kinderlos: kinderlos };
    }
    var zvEA = zvEFromBrutto(state.bruttoA, zvEOpts(!hasChildrenBornBy(children, d.firstYear)), d);
    var zvEB = zvEFromBrutto(state.bruttoB, zvEOpts(!hasChildrenBornBy(children, d.firstYear)), d);
    var anyChildEver = hasChildrenBornBy(children, 9999);
    var zvEARetire = zvEFromBrutto(state.bruttoA, zvEOpts(!anyChildEver), d);
    var zvEBRetire = zvEFromBrutto(state.bruttoB, zvEOpts(!anyChildEver), d);
    var factor = state.retirementOtherFactor / 100;
    var splitting = true;
    var kistPct = state.kirchensteuer;
    var g = state.dynamic / 100;
    var gross = state.returnRate / 100;

    // Payout-Spannen je Vertrag
    var spanA = contractA ? Math.max(1, state.payoutForm === 'auszahlplan' ? 85 - state.retirementAgeA : state.leibrenteUntilAge - state.retirementAgeA) : 0;
    var spanB = contractB ? Math.max(1, state.payoutForm === 'auszahlplan' ? 85 - state.retirementAgeB : state.leibrenteUntilAge - state.retirementAgeB) : 0;
    var Tsim = Math.max(T, contractA ? nA + spanA : 0, contractB ? nB + spanB : 0);

    function feePartsFor(balance, year) {
      if (balance <= 0) return { depot: 0, product: 0, order: 0, total: 0 };
      var depot = balance * Math.max(0, num(costBroker.depotFee, 0)) / 100;
      var product = balance * effectiveTer(costBroker, year, costOpts) / 100;
      var order = Math.max(0, num(costBroker.orderFeeYear, 0));
      return { depot: depot, product: product, order: order, total: depot + product + order };
    }

    // Jahres-Arrays für Beiträge, Zulagen, D, Z*
    var contribA = [], contribB = [], zulA = [], zulB = [], bonusAArr = [], bonusBArr = [];
    var Darr = [], Zarr = [];
    var zulagenTotal = 0, grundTotal = 0, kinderTotal = 0, bonusTotal = 0;
    var grundTotalA = 0, grundTotalB = 0, kinderTotalA = 0, kinderTotalB = 0, bonusTotalA = 0, bonusTotalB = 0;
    var totalOwn = 0;
    var firstYear = null;

    for (var t = 0; t < T; t++) {
      var yearT = d.firstYear + t;
      var growth = Math.pow(1 + g, t);
      var cA_t = 0, cB_t = 0;
      if (roleA === 'direct' && t < nA) cA_t = directContribForYear(v.cA, growth, ded.maxContribution);
      else if (roleA === 'indirect' && t < nA) cA_t = v.cA;
      if (roleB === 'direct' && t < nB) cB_t = directContribForYear(v.cB, growth, ded.maxContribution);
      else if (roleB === 'indirect' && t < nB) cB_t = v.cB;

      var zul = computeZulagen({
        constellation: v.constellation, cA: cA_t, cB: cB_t,
        ageA: state.ageA, ageB: state.ageB,
        children: children, assignments: v.assignments,
        year: yearT, isFirstYear: t === 0
      }, d);
      var D_t = sonderausgabenabzug({ constellation: v.constellation, cA: cA_t, cB: cB_t }, zul, d);

      contribA[t] = cA_t; contribB[t] = cB_t;
      zulA[t] = zul.gA + zul.kA; zulB[t] = zul.gB + zul.kB;
      bonusAArr[t] = zul.bonusA; bonusBArr[t] = zul.bonusB;
      Darr[t] = D_t; Zarr[t] = zul.zTotal;

      totalOwn += cA_t + cB_t;
      zulagenTotal += zul.zTotal;
      grundTotal += zul.gA + zul.gB; kinderTotal += zul.kA + zul.kB; bonusTotal += zul.bonusA + zul.bonusB;
      grundTotalA += zul.gA; grundTotalB += zul.gB;
      kinderTotalA += zul.kA; kinderTotalB += zul.kB;
      bonusTotalA += zul.bonusA; bonusTotalB += zul.bonusB;

      if (t === 0) {
        firstYear = {
          year: yearT,
          zulagen: zul.zTotal, grund: zul.gA + zul.gB, kinder: zul.kA + zul.kB,
          bonus: zul.bonusTotal,
          grundA: zul.gA, grundB: zul.gB, kinderA: zul.kA, kinderB: zul.kB,
          bonusA: zul.bonusA, bonusB: zul.bonusB,
          zA: zul.zA, zB: zul.zB,
          kidsAssignedA: zul.kidsAssignedA, kidsAssignedB: zul.kidsAssignedB,
          kidsEligibleA: zul.kidsEligibleA, kidsEligibleB: zul.kidsEligibleB,
          D: D_t, Z: zul.zTotal, cA: cA_t, cB: cB_t,
          contractA: contractA, contractB: contractB
        };
      }
    }

    // Kostenstruktur
    var costs = {
      accum: { depot: 0, product: 0, order: 0 },
      payout: { depot: 0, product: 0, order: 0 },
      contractA: { accum: 0, payout: 0, total: 0 },
      contractB: { accum: 0, payout: 0, total: 0 }
    };

    var balA = new Array(Tsim).fill(0), balB = new Array(Tsim).fill(0);
    var balANoC = new Array(Tsim).fill(0), balBNoC = new Array(Tsim).fill(0);
    var payoutGrossA = new Array(Tsim).fill(0), payoutGrossB = new Array(Tsim).fill(0);
    var feesByYearA = new Array(Tsim).fill(0), feesByYearB = new Array(Tsim).fill(0);

    // Ansparphase Vertrag A
    var capA = 0, capANoC = 0;
    if (contractA) {
      for (var ta = 0; ta < nA; ta++) {
        var ya = d.firstYear + ta;
        var bsA = capA + contribA[ta];
        var feeA = feePartsFor(bsA, ya);
        capA = Math.max(0, bsA * (1 + gross) - feeA.total) + zulA[ta] + bonusAArr[ta];
        capANoC = (capANoC + contribA[ta]) * (1 + gross) + zulA[ta] + bonusAArr[ta];
        balA[ta] = capA; balANoC[ta] = capANoC;
        costs.accum.depot += feeA.depot; costs.accum.product += feeA.product; costs.accum.order += feeA.order;
        var costAccA = feeA.total;
        costs.contractA.accum += costAccA; costs.contractA.total += costAccA;
      }
    }
    // Ansparphase Vertrag B
    var capB = 0, capBNoC = 0;
    if (contractB) {
      for (var tb = 0; tb < nB; tb++) {
        var yb = d.firstYear + tb;
        var bsB = capB + contribB[tb];
        var feeB = feePartsFor(bsB, yb);
        capB = Math.max(0, bsB * (1 + gross) - feeB.total) + zulB[tb] + bonusBArr[tb];
        capBNoC = (capBNoC + contribB[tb]) * (1 + gross) + zulB[tb] + bonusBArr[tb];
        balB[tb] = capB; balBNoC[tb] = capBNoC;
        costs.accum.depot += feeB.depot; costs.accum.product += feeB.product; costs.accum.order += feeB.order;
        var costAccB = feeB.total;
        costs.contractB.accum += costAccB; costs.contractB.total += costAccB;
      }
    }

    var endCapitalA = contractA ? capA : 0;
    var endCapitalB = contractB ? capB : 0;
    var endCapitalNoCostsA = contractA ? capANoC : 0;
    var endCapitalNoCostsB = contractB ? capBNoC : 0;
    var endCapital = endCapitalA + endCapitalB;
    var endCapitalNoCostsTrack = endCapitalNoCostsA + endCapitalNoCostsB;

    // Auszahlphase je Vertrag (Brutto-Ströme; Steuern später auf Haushaltsebene)
    function runPayoutContract(person, startCapital, nPers, retAge, span, balArr, grossArr, feesArr) {
      var lump = 0, terminal = 0;
      if (startCapital <= 1e-9) return { lump: 0, terminal: 0 };
      if (state.payoutForm === 'auszahlplan') {
        var K = startCapital;
        if (state.lumpSum30 && K > 0) {
          lump = K * d.payout.lumpSumShare;
          K = K - lump;
        }
        for (var j = 1; j <= span; j++) {
          if (K <= 1e-9 && !(j === 1 && lump > 0)) break;
          var tt = nPers + j - 1;
          var pyear = d.firstYear + tt;
          var m = span - j + 1;
          var pDepot = K * Math.max(0, num(costBroker.depotFee, 0)) / 100;
          var pProduct = K * effectiveTer(costBroker, pyear, costOpts) / 100;
          var pOrder = K > 0 ? Math.max(0, num(costBroker.orderFeeYear, 0)) : 0;
          var pFee = pDepot + pProduct + pOrder;
          var pFeeRate = yearlyFeeRatePct(costBroker, pyear, costOpts) / 100;
          var r = gross - pFeeRate;
          var available = K * (1 + gross) - pFee;
          var annuity;
          if (Math.abs(r) < 1e-12) annuity = K / m;
          else {
            var denom = 1 - Math.pow(1 + r, -m);
            annuity = denom === 0 ? K / m : K * r / denom;
          }
          annuity = clamp(annuity, 0, Math.max(0, available));
          var grossPayout;
          if (annuity >= available - 1e-9) {
            grossPayout = Math.max(0, available);
            K = 0;
          } else {
            grossPayout = annuity;
            K = Math.max(0, available - annuity);
          }
          if (j === 1) grossPayout += lump;
          grossArr[tt] += grossPayout;
          balArr[tt] = K;
          feesArr[tt] += pFee;
          addPayoutCosts(person, pDepot, pProduct, pOrder, pFee);
          if (K <= 1e-9) { K = 0; break; }
        }
        terminal = K > 1e-6 ? K : 0;
      } else {
        var grossFixed = startCapital * state.leibrenteRate / 100;
        var KL = startCapital;
        for (var q = 1; q <= span; q++) {
          if (KL <= 1e-9) break;
          var tq = nPers + q - 1;
          var lyear = d.firstYear + tq;
          var lDepot = KL * Math.max(0, num(costBroker.depotFee, 0)) / 100;
          var lProduct = KL * effectiveTer(costBroker, lyear, costOpts) / 100;
          var lOrder = Math.max(0, num(costBroker.orderFeeYear, 0));
          var lFee = lDepot + lProduct + lOrder;
          var lAvailable = KL * (1 + gross) - lFee;
          if (lAvailable <= 0) { KL = 0; break; }
          var lGross = Math.min(grossFixed, lAvailable);
          var lExhausted = grossFixed >= lAvailable - 1e-9;
          var lNext = lExhausted ? 0 : lAvailable - lGross;
          if (lGross > 0) {
            grossArr[tq] += lGross;
            balArr[tq] = lNext;
            feesArr[tq] += lFee;
            addPayoutCosts(person, lDepot, lProduct, lOrder, lFee);
          }
          KL = lNext;
          if (lExhausted) { KL = 0; break; }
        }
        terminal = KL > 1e-6 ? KL : 0;
      }
      return { lump: lump, terminal: terminal };
    }

    function addPayoutCosts(person, depot, product, order, total) {
      costs.payout.depot += depot; costs.payout.product += product; costs.payout.order += order;
      var c = person === 'A' ? costs.contractA : costs.contractB;
      c.payout += total; c.total += total;
    }

    var resA = runPayoutContract('A', endCapitalA, nA, state.retirementAgeA, spanA, balA, payoutGrossA, feesByYearA);
    var resB = runPayoutContract('B', endCapitalB, nB, state.retirementAgeB, spanB, balB, payoutGrossB, feesByYearB);
    var lumpA = resA.lump, lumpB = resB.lump, terminalA = resA.terminal, terminalB = resB.terminal;

    // Haushaltssteuer je Kalenderjahr (Splitting, Übergangsjahre)
    var payouts = [];
    var refundPot = 0, totalRefund = 0, totalRefundEst = 0;
    var payoutGrossTotal = 0, payoutTaxTotal = 0, payoutNetTotal = 0;

    for (var tt = 0; tt < Tsim; tt++) {
      var year = d.firstYear + tt;
      var grossPayout = (payoutGrossA[tt] || 0) + (payoutGrossB[tt] || 0);
      var baseA = tt < nA ? zvEFromBrutto(state.bruttoA, zvEOpts(!hasChildrenBornBy(children, year)), d) : zvEARetire * factor;
      var baseB = tt < nB ? zvEFromBrutto(state.bruttoB, zvEOpts(!hasChildrenBornBy(children, year)), d) : zvEBRetire * factor;
      var baseExcl = baseA + baseB;
      var taxablePayout = grossPayout > 0 ? Math.max(0, grossPayout - d.tax.wkPauschbetragPayout) : 0;
      var baseIncl = baseExcl + taxablePayout;
      var Dt = tt < T ? Darr[tt] : 0;
      var Zt = tt < T ? Zarr[tt] : 0;

      var taxRes = annualAvdTax({ zvE: baseIncl, D: Dt, Z: Zt, splitting: splitting, kirchensteuer: kistPct }, d);
      var pTax = payoutTax({ baseExcl: baseExcl, payoutGross: grossPayout, splitting: splitting, kirchensteuer: kistPct }, d);

      if (tt === 0) {
        firstYear.tax = taxRes;
        firstYear.baseExcl = baseExcl;
        firstYear.baseIncl = baseIncl;
      }
      if (tt < T) {
        var netReturn = gross - yearlyFeeRatePct(costBroker, year, costOpts) / 100;
        refundPot = refundPot * (1 + netReturn) + taxRes.taxBenefit;
        totalRefund += taxRes.taxBenefit;
        totalRefundEst += taxRes.refundEst;
      }
      if (grossPayout > 1e-9) {
        payoutTaxTotal += pTax;
        payoutGrossTotal += grossPayout;
        payoutNetTotal += grossPayout - pTax;
        payouts.push({
          year: year,
          ageA: state.ageA + tt,
          ageB: state.ageB + tt,
          grossA: payoutGrossA[tt] || 0,
          grossB: payoutGrossB[tt] || 0,
          gross: grossPayout,
          tax: pTax,
          net: grossPayout - pTax,
          capitalEndA: balA[tt] || 0,
          capitalEndB: balB[tt] || 0
        });
      }
    }

    var terminalCapital = terminalA + terminalB;
    var terminalTax = 0;
    if (terminalCapital > 1e-9) {
      var terminalBase = zvEARetire * factor + zvEBRetire * factor;
      terminalTax = payoutTax({ baseExcl: terminalBase, payoutGross: terminalCapital, splitting: splitting, kirchensteuer: kistPct }, d);
    }
    var terminalNet = terminalCapital - terminalTax;

    var gains = Math.max(0, refundPot - totalRefund);
    var refundGainsTax = gains * d.tax.capitalGainsTax;
    var refundPotAfterTax = refundPot - refundGainsTax;

    // ETF-Rest: nicht ins AVD fließender Teil der Sparrate wächst außerhalb des AVD bis zum Rentenbeginn;
    // Gewinne werden am Ende mit Abgeltungsteuer (inkl. 30 % Teilfreistellung) besteuert.
    var etfRestValue = 0, etfRestContributions = 0;
    for (var te = 0; te < T; te++) {
      var etfYear = Math.max(0, state.savingsRate * 12 - (contribA[te] + contribB[te]));
      etfRestValue = etfRestValue * (1 + gross) + etfYear;
      etfRestContributions += etfYear;
    }
    var etfRestGains = Math.max(0, etfRestValue - etfRestContributions);
    var etfRestTax = etfRestGains * d.tax.capitalGainsTax;
    var etfRestNet = etfRestValue - etfRestTax;

    var costAccum = costs.accum.depot + costs.accum.product + costs.accum.order;
    var costPayout = costs.payout.depot + costs.payout.product + costs.payout.order;
    var totalCost = costAccum + costPayout;
    var costQuote = totalOwn > 0 ? totalCost / totalOwn * 100 : 0;
    var netWealth = payoutNetTotal + terminalNet + refundPotAfterTax + etfRestNet;
    var realNetWealth = netWealth / Math.pow(1 + state.inflation / 100, T);

    var snapshots = [{ year: d.firstYear - 1, capital: 0, capitalNoCosts: 0 }];
    for (var ts = 0; ts < T; ts++) {
      snapshots.push({
        year: d.firstYear + ts,
        capital: (balA[ts] || 0) + (balB[ts] || 0),
        capitalNoCosts: (balANoC[ts] || 0) + (balBNoC[ts] || 0)
      });
    }

    return {
      variant: v,
      years: T,
      horizonA: nA,
      horizonB: nB,
      contractA: contractA,
      contractB: contractB,
      firstYear: firstYear,
      zvEA: zvEA,
      zvEB: zvEB,
      zvE: zvEA + zvEB,
      retirementOtherA: zvEARetire * factor,
      retirementOtherB: zvEBRetire * factor,
      otherTaxableA: zvEARetire * factor,
      otherTaxableB: zvEBRetire * factor,
      zulagenTotal: zulagenTotal,
      grundTotal: grundTotal,
      kinderTotal: kinderTotal,
      bonusTotal: bonusTotal,
      subsidiesTotal: zulagenTotal + bonusTotal,
      grundTotalA: grundTotalA, grundTotalB: grundTotalB,
      kinderTotalA: kinderTotalA, kinderTotalB: kinderTotalB,
      bonusTotalA: bonusTotalA, bonusTotalB: bonusTotalB,
      totalOwnContributions: totalOwn,
      taxBenefitTotal: totalRefund,
      refundEstTotal: totalRefundEst,
      endCapitalA: endCapitalA,
      endCapitalB: endCapitalB,
      endCapital: endCapital,
      startCapitalA: endCapitalA,
      startCapitalB: endCapitalB,
      endCapitalNoCostsA: endCapitalNoCostsA,
      endCapitalNoCostsB: endCapitalNoCostsB,
      endCapitalNoCosts: endCapitalNoCostsTrack,
      refundPotAtRetirement: refundPot,
      refundGainsTax: refundGainsTax,
      refundPotAfterTax: refundPotAfterTax,
      lumpSumA: lumpA,
      lumpSumB: lumpB,
      lumpSum: lumpA + lumpB,
      payouts: payouts,
      payoutGross: payoutGrossTotal,
      payoutTax: payoutTaxTotal,
      payoutNet: payoutNetTotal,
      terminalCapitalA: terminalA,
      terminalCapitalB: terminalB,
      terminalCapital: terminalCapital,
      terminalTax: terminalTax,
      terminalNet: terminalNet,
      etfRestContributions: etfRestContributions,
      etfRestValue: etfRestValue,
      etfRestTax: etfRestTax,
      etfRestNet: etfRestNet,
      netWealth: netWealth,
      realNetWealth: realNetWealth,
      costs: {
        accum: costs.accum,
        payout: costs.payout,
        accumulation: costAccum,
        payoutTotal: costPayout,
        total: totalCost,
        contractA: { accum: costs.contractA.accum, payout: costs.contractA.payout, total: costs.contractA.total },
        contractB: { accum: costs.contractB.accum, payout: costs.contractB.payout, total: costs.contractB.total }
      },
      totalCost: totalCost,
      costQuote: costQuote,
      snapshots: snapshots,
      // Platzhalter, von evaluateVariant gefüllt
      costEffect: 0,
      netWealthNoCosts: netWealth,
      netWealthCostEffect: 0
    };
  }

  function evaluateVariant(stateInput, variantInput, options) {
    var opts = options || {};
    var d = ensureData(opts.data);
    var state = normalizeState(stateInput, d);
    var res = simulateVariant(state, variantInput, { data: d });
    if (!opts.skipZeroCost) {
      var zero = simulateVariant(state, variantInput, { data: d, zeroCosts: true });
      res.endCapitalNoCosts = zero.endCapital;
      res.costEffect = zero.endCapital - res.endCapital;
      res.netWealthNoCosts = zero.netWealth;
      res.netWealthCostEffect = zero.netWealth - res.netWealth;
      res.snapshotsNoCosts = zero.snapshots;
    }
    return res;
  }

  // ---------- Optimierer & Presets ----------

  function candidateContributions(budget, data) {
    var ded = ensureData(data).deduction;
    var b = Math.max(0, num(budget, 0));
    var cap = Math.min(ded.maxContribution, b);
    var base = [0, ded.minContribution, ded.childZulage, ded.directMatchThreshold, ded.maxContribution];
    var set = {};
    function add(x) {
      if (!Number.isFinite(x) || x < -1e-9 || x > cap + 1e-9) return;
      if (x > 1e-9 && x < ded.minContribution) return; // unter Mindestbeitrag nicht förderfähig
      var val = round2(Math.max(0, Math.min(cap, x)));
      set[val] = true;
    }
    base.forEach(function (x) { add(x); add(b - x); });
    add(b);
    add(0);
    return Object.keys(set).map(Number).sort(function (a, b2) { return a - b2; });
  }

  /* Zuordnungsmuster für Optimierer: Einzel-Direkt alle zum Direktberechtigten;
   * sonst volle 2^n-Enumeration bis n<=6 (maximal 6 Kinder laut Eingabe). */
  function assignmentPatterns(state, constellation) {
    var children = Array.isArray(state.children) ? state.children : [];
    var n = children.length;
    var roleA = roleForPerson(constellation, 'A');
    var roleB = roleForPerson(constellation, 'B');
    if (roleA === 'direct' && roleB === 'none') return [children.map(function () { return 'A'; })];
    if (roleB === 'direct' && roleA === 'none') return [children.map(function () { return 'B'; })];
    if (n === 0) return [[]];
    var pats = [];
    for (var mask = 0; mask < (1 << n); mask++) {
      var arr = [];
      for (var i = 0; i < n; i++) arr.push((mask & (1 << i)) ? 'B' : 'A');
      pats.push(arr);
    }
    return pats;
  }

  function generateCandidateVariants(stateInput, data) {
    var d = ensureData(data);
    var state = normalizeState(stateInput, d);
    var feasible = feasibleConstellations(state.statusA, state.statusB);
    if (!feasible.length) return [];
    var budget = state.savingsRate * 12;
    var S = candidateContributions(budget, d);
    var brokers = availableBrokerKeys(state);
    var eps = 1e-6;
    var list = [];
    var seen = {};

    function add(constellation, cA, cB, assignments, broker) {
      var v = normalizeVariant({ constellation: constellation, cA: cA, cB: cB, assignments: assignments, broker: broker }, state, d);
      if (v.cA + v.cB > budget + eps) return;
      var key = variantKey(v);
      if (seen[key]) return;
      seen[key] = true;
      list.push(v);
    }

    brokers.forEach(function (broker) {
      feasible.forEach(function (constellation) {
        var pats = assignmentPatterns(state, constellation);
        if (constellation === 'bothDirect') {
          S.forEach(function (cA) {
            S.forEach(function (cB) {
              if (cA + cB > budget + eps) return;
              pats.forEach(function (p) { add(constellation, cA, cB, p, broker); });
            });
          });
        } else if (constellation === 'A_direct_B_indirect') {
          S.forEach(function (cA) {
            if (cA + 120 > budget + eps) return;
            pats.forEach(function (p) { add(constellation, cA, 120, p, broker); });
          });
        } else if (constellation === 'B_direct_A_indirect') {
          S.forEach(function (cB) {
            if (cB + 120 > budget + eps) return;
            pats.forEach(function (p) { add(constellation, 120, cB, p, broker); });
          });
        } else if (constellation === 'A_direct_only') {
          S.forEach(function (cA) { pats.forEach(function (p) { add(constellation, cA, 0, p, broker); }); });
        } else if (constellation === 'B_direct_only') {
          S.forEach(function (cB) { pats.forEach(function (p) { add(constellation, 0, cB, p, broker); }); });
        }
      });
    });
    return list;
  }

  function cmpDesc(a, b) {
    var diff = a - b;
    if (Math.abs(diff) < 1e-6) return 0;
    return diff > 0 ? -1 : 1;
  }
  function cmpAsc(a, b) {
    var diff = a - b;
    if (Math.abs(diff) < 1e-6) return 0;
    return diff < 0 ? -1 : 1;
  }
  function cmpNet(a, b) {
    return cmpDesc(a.result.netWealth, b.result.netWealth) ||
      cmpAsc(a.result.totalCost, b.result.totalCost) ||
      cmpDesc(a.result.subsidiesTotal, b.result.subsidiesTotal) ||
      (a.order - b.order);
  }
  function cmpZulage(a, b) {
    return cmpDesc(a.result.subsidiesTotal, b.result.subsidiesTotal) ||
      cmpDesc(a.result.netWealth, b.result.netWealth) ||
      cmpAsc(a.result.totalCost, b.result.totalCost) ||
      (a.order - b.order);
  }
  function cmpCheapest(a, b) {
    return cmpAsc(a.result.totalCost, b.result.totalCost) ||
      cmpDesc(a.result.netWealth, b.result.netWealth) ||
      (a.order - b.order);
  }

  function fullFundingTarget(state, data) {
    var ded = ensureData(data).deduction;
    var maxC = ded.maxContribution;
    var indC = ded.indirectMaxContribution;
    var jointThreshold = maxC + ded.indirectRoomExtra;
    var aD = state.statusA === 'direct', bD = state.statusB === 'direct';
    var aI = state.statusA === 'indirect', bI = state.statusB === 'indirect';
    if (aD && bD) return { constellation: 'bothDirect', cA: maxC, cB: maxC, threshold: maxC + maxC };
    if (aD && bI) return { constellation: 'A_direct_B_indirect', cA: maxC, cB: indC, threshold: jointThreshold };
    if (bD && aI) return { constellation: 'B_direct_A_indirect', cA: indC, cB: maxC, threshold: jointThreshold };
    if (aD) return { constellation: 'A_direct_only', cA: maxC, cB: 0, threshold: maxC };
    if (bD) return { constellation: 'B_direct_only', cA: 0, cB: maxC, threshold: maxC };
    return null;
  }

  function analyze(stateInput, data) {
    var d = ensureData(data);
    var ded = d.deduction;
    var state = normalizeState(stateInput, d);
    var budget = state.savingsRate * 12;

    if (!hasDirectStatus(state.statusA, state.statusB)) {
      return {
        valid: false,
        error: 'Mindestens ein Ehegatte muss direkt förderberechtigt sein (Status A oder B). Bitte den Status anpassen.',
        state: state,
        budget: budget,
        presets: null,
        activeKey: null,
        active: null,
        rows: []
      };
    }

    var entries = [];
    var byKey = {};
    var counter = 0;

    function addEntry(variant, fullEval) {
      var v = normalizeVariant(variant, state, d);
      var key = variantKey(v);
      if (byKey[key]) {
        var existing = byKey[key];
        if (fullEval && !existing.full) {
          existing.result = evaluateVariant(state, v, { data: d });
          existing.full = true;
        }
        return existing;
      }
      var result = evaluateVariant(state, v, { data: d, skipZeroCost: !fullEval });
      var entry = { key: key, variant: v, result: result, order: counter++, full: !!fullEval };
      byKey[key] = entry;
      entries.push(entry);
      return entry;
    }

    generateCandidateVariants(state, d).forEach(function (variant) { addEntry(variant, false); });
    if (!entries.length) {
      addEntry({ constellation: state.constellation || 'A_direct_only', cA: 0, cB: 0, assignments: state.children.map(function () { return 'A'; }), broker: state.selectedBroker }, false);
    }

    var beste = entries.reduce(function (best, e) { return cmpNet(e, best) < 0 ? e : best; }, entries[0]);
    var optimale = entries.reduce(function (best, e) { return cmpZulage(e, best) < 0 ? e : best; }, entries[0]);

    // Empfehlung: volle Förderung der besten machbaren Konstellation, sonst bestes Netto-Endvermögen im Budget
    var target = fullFundingTarget(state, d);
    var empfehlung = null;
    if (target && budget >= target.threshold - 1e-9) {
      var pats = assignmentPatterns(state, target.constellation);
      var brokers = availableBrokerKeys(state);
      var bestEmp = null;
      brokers.forEach(function (broker) {
        pats.forEach(function (p) {
          var e = addEntry({ constellation: target.constellation, cA: target.cA, cB: target.cB, assignments: p, broker: broker }, false);
          if (!bestEmp || cmpNet(e, bestEmp) < 0) bestEmp = e;
        });
      });
      empfehlung = bestEmp;
    } else {
      empfehlung = beste;
    }

    // Minimaler Invest: ein direkter Elternteil, alle Kinder dort, 300 € bei Kind im 1. Jahr, sonst 120 €
    var parent = state.statusA === 'direct' ? 'A' : 'B';
    var minConstellation = parent === 'A' ? 'A_direct_only' : 'B_direct_only';
    var anyEligibleFirstYear = state.children.some(function (ch) { return isChildEligible(ch, d.firstYear, d); });
    var cMinRaw = Math.min(budget, anyEligibleFirstYear ? ded.childZulage : ded.minContribution);
    var cMin = cMinRaw >= ded.minContribution ? round2(cMinRaw) : 0;
    var minAssign = state.children.map(function () { return parent; });
    var minimal = null;
    availableBrokerKeys(state).forEach(function (broker) {
      var e = addEntry({
        constellation: minConstellation,
        cA: parent === 'A' ? cMin : 0,
        cB: parent === 'B' ? cMin : 0,
        assignments: minAssign,
        broker: broker
      }, false);
      if (!minimal || cmpCheapest(e, minimal) < 0) minimal = e;
    });

    var presetsRaw = {
      empfehlung: empfehlung,
      optimaleZulage: optimale,
      minimal: minimal,
      besteVerteilung: beste
    };

    if (state.preset !== 'manual') {
      var chosen = presetsRaw[state.preset] || empfehlung;
      state = Object.assign({}, state, {
        constellation: chosen.variant.constellation,
        cA: chosen.variant.cA,
        cB: chosen.variant.cB,
        selectedBroker: chosen.variant.broker,
        children: state.children.map(function (ch, i) {
          return Object.assign({}, ch, { assign: chosen.variant.assignments[i] === 'B' ? 'B' : 'A' });
        })
      });
    }

    var activeEntry;
    if (state.preset === 'manual') {
      activeEntry = addEntry({
        constellation: state.constellation,
        cA: state.cA,
        cB: state.cB,
        assignments: state.children.map(function (ch) { return ch.assign; }),
        broker: state.selectedBroker
      }, false);
    } else {
      activeEntry = presetsRaw[state.preset] || empfehlung;
    }
    if (!activeEntry.full) {
      activeEntry.result = evaluateVariant(state, activeEntry.variant, { data: d });
      activeEntry.full = true;
    }

    var sorted = entries.slice().sort(cmpNet);
    var activeKey = activeEntry.key;
    var rows = sorted.map(function (e, i) {
      return {
        key: e.key, variant: e.variant, result: e.result,
        rank: i + 1, isTop: i === 0, isActive: e.key === activeKey
      };
    });

    return {
      valid: true,
      state: state,
      budget: budget,
      presets: {
        empfehlung: empfehlung,
        optimaleZulage: optimale,
        minimal: minimal,
        besteVerteilung: beste
      },
      activeKey: activeKey,
      active: { key: activeEntry.key, variant: activeEntry.variant, result: activeEntry.result },
      rows: rows
    };
  }

  // ---------- URL-Zustand ----------

  var QUERY_FIELDS = [
    ['ageA', 'ageA', 'int'],
    ['ageB', 'ageB', 'int'],
    ['retAgeA', 'retirementAgeA', 'int'],
    ['retAgeB', 'retirementAgeB', 'int'],
    ['statusA', 'statusA', 'str'],
    ['statusB', 'statusB', 'str'],
    ['bruttoA', 'bruttoA', 'num'],
    ['bruttoB', 'bruttoB', 'num'],
    ['zusatz', 'zusatzbeitrag', 'num'],
    ['kist', 'kirchensteuer', 'int'],
    ['sachsen', 'sachsen', 'bool'],
    ['spar', 'savingsRate', 'num'],
    ['etfName', 'etfName', 'str'],
    ['etf210', 'useEtf210', 'bool'],
    ['dyn', 'dynamic', 'num'],
    ['rendite', 'returnRate', 'num'],
    ['inflation', 'inflation', 'num'],
    ['ruheFaktor', 'retirementOtherFactor', 'num'],
    ['lump', 'lumpSum30', 'bool'],
    ['payout', 'payoutForm', 'str'],
    ['leibRente', 'leibrenteRate', 'num'],
    ['leibBis', 'leibrenteUntilAge', 'int'],
    ['broker', 'selectedBroker', 'str'],
    ['constellation', 'constellation', 'str'],
    ['cA', 'cA', 'num'],
    ['cB', 'cB', 'num'],
    ['preset', 'preset', 'str']
  ];

  function serializeChildren(children) {
    return (children || []).map(function (c) {
      return [c.birthDate, c.status, c.assign].join('|');
    }).join(';');
  }

  function parseChildren(str) {
    if (!str) return [];
    return str.split(';').filter(function (s) { return s.length > 0; }).map(function (part) {
      var p = part.split('|');
      return { birthDate: p[0] || '', status: p[1] || '', assign: p[2] || '' };
    });
  }

  function serializeQuery(stateInput, data) {
    var s = normalizeState(stateInput, ensureData(data));
    var params = new URLSearchParams();
    params.set('kids', serializeChildren(s.children));
    QUERY_FIELDS.forEach(function (f) {
      var val = s[f[1]];
      if (f[2] === 'bool') params.set(f[0], val ? '1' : '0');
      else params.set(f[0], String(val));
    });
    return params.toString();
  }

  function parseQuery(search) {
    var out = {};
    if (!search) return out;
    var str = typeof search === 'string' ? search : String(search);
    var qIndex = str.indexOf('?');
    if (qIndex >= 0) str = str.slice(qIndex + 1);
    var hashIndex = str.indexOf('#');
    if (hashIndex >= 0) str = str.slice(0, hashIndex);
    var params = new URLSearchParams(str);
    if (params.has('kids')) out.children = parseChildren(params.get('kids'));
    // Alte Links mit etf/budget weiter akzeptieren (Gesamtsparrate hat Vorrang vor AVD-Budget)
    if (!params.has('spar')) {
      if (params.has('etf') && Number.isFinite(Number(params.get('etf')))) out.savingsRate = Number(params.get('etf'));
      else if (params.has('budget') && Number.isFinite(Number(params.get('budget')))) out.savingsRate = Number(params.get('budget'));
    }
    QUERY_FIELDS.forEach(function (f) {
      if (!params.has(f[0])) return;
      var raw = params.get(f[0]);
      if (raw === null || raw === '') return;
      if (f[2] === 'bool') {
        out[f[1]] = raw === '1' || raw === 'true';
      } else if (f[2] === 'int' || f[2] === 'num') {
        var n = Number(raw);
        if (Number.isFinite(n)) out[f[1]] = f[2] === 'int' ? Math.round(n) : n;
      } else {
        out[f[1]] = raw;
      }
    });
    return out;
  }

  return {
    BROKER_KEYS: BROKER_KEYS,
    CONSTELLATIONS: CONSTELLATIONS,
    PRESET_KEYS: PRESET_KEYS,
    STATUS_KEYS: STATUS_KEYS,
    CHILD_STATUS_KEYS: CHILD_STATUS_KEYS,
    // Steuer
    tariffTaxSingle: tariffTaxSingle,
    tariffTax: tariffTax,
    soli: soli,
    totalTaxFromEst: totalTaxFromEst,
    totalTaxOnZvE: totalTaxOnZvE,
    vorsorgepauschale: vorsorgepauschale,
    zvEFromBrutto: zvEFromBrutto,
    householdZvE: householdZvE,
    // Zulagen & § 10a
    grundzulageDirect: grundzulageDirect,
    grundzulageIndirect: grundzulageIndirect,
    kinderzulageDirect: kinderzulageDirect,
    kinderzulageIndirect: kinderzulageIndirect,
    computeZulagen: computeZulagen,
    sonderausgabenabzug: sonderausgabenabzug,
    annualAvdTax: annualAvdTax,
    payoutTax: payoutTax,
    // Kinder
    parseDateParts: parseDateParts,
    isChildEligible: isChildEligible,
    childStatusLimit: childStatusLimit,
    // Status / Konstellationen
    hasDirectStatus: hasDirectStatus,
    feasibleConstellations: feasibleConstellations,
    availableBrokerKeys: availableBrokerKeys,
    roleForPerson: roleForPerson,
    // Broker
    effectiveTer: effectiveTer,
    yearlyFeeRatePct: yearlyFeeRatePct,
    // Zustand & Varianten
    normalizeState: normalizeState,
    normalizeChildren: normalizeChildren,
    validateRaw: validateRaw,
    normalizeVariant: normalizeVariant,
    variantKey: variantKey,
    assignmentPatterns: assignmentPatterns,
    // Simulation
    simulateVariant: simulateVariant,
    evaluateVariant: evaluateVariant,
    // Optimierer
    candidateContributions: candidateContributions,
    generateCandidateVariants: generateCandidateVariants,
    analyze: analyze,
    // URL
    serializeQuery: serializeQuery,
    parseQuery: parseQuery
  };
});
