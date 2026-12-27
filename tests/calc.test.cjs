'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const data = require('../js/data.js');
const calc = require('../js/calc.js');

function approx(actual, expected, eps, msg) {
  if (eps === undefined) eps = 1e-6;
  assert.ok(Math.abs(actual - expected) <= eps, (msg || 'approx') + ': erwartet ' + expected + ', erhalten ' + actual);
}

function clone(obj) { return JSON.parse(JSON.stringify(obj)); }

function baseState(overrides) {
  return Object.assign(clone(data.defaults), overrides || {});
}

function kids(list) {
  return list.map(function (k) {
    return { birthDate: k[0], status: k[1] || 'standard', assign: k[2] || 'A' };
  });
}

// ---------- § 32a EStG ----------

test('Tarif 2026: Grundfreibetrag, Zonengrenzen und Stützstellen', () => {
  assert.equal(calc.tariffTaxSingle(0), 0);
  assert.equal(calc.tariffTaxSingle(12348), 0);
  assert.equal(calc.tariffTaxSingle(12349), 0);
  assert.equal(calc.tariffTaxSingle(15000), 435);
  assert.equal(calc.tariffTaxSingle(17799), 1034);
  assert.equal(calc.tariffTaxSingle(20000), 1570);
  assert.equal(calc.tariffTaxSingle(30000), 4217);
  assert.equal(calc.tariffTaxSingle(40000), 7209);
  assert.equal(calc.tariffTaxSingle(60000), 14233);
  assert.equal(calc.tariffTaxSingle(69878), 18213);
  assert.equal(calc.tariffTaxSingle(100000), 30864);
  assert.equal(calc.tariffTaxSingle(277825), 105550);
  assert.equal(calc.tariffTaxSingle(277826), 105551);
  assert.equal(calc.tariffTaxSingle(300000), 115529);
});

test('Tarif 2026: Monotonie und Stetigkeit an den Zonengrenzen', () => {
  const points = [12347, 12348, 12349, 17798, 17799, 17800, 69877, 69878, 69879, 277824, 277825, 277826];
  let prev = -1;
  for (const p of points) {
    const t = calc.tariffTaxSingle(p);
    assert.ok(t >= prev, 'monoton bei ' + p);
    prev = t;
  }
  assert.ok(calc.tariffTaxSingle(17799) - calc.tariffTaxSingle(17798) < 5);
  assert.ok(calc.tariffTaxSingle(69878) - calc.tariffTaxSingle(69877) < 5);
  assert.ok(calc.tariffTaxSingle(277826) - calc.tariffTaxSingle(277825) < 5);
});

test('Splitting: 2 * T(zvE/2)', () => {
  assert.equal(calc.tariffTax(80000, true), 14418);
  assert.equal(calc.tariffTax(80000, true), 2 * calc.tariffTaxSingle(40000));
  assert.equal(calc.tariffTax(80000, false), calc.tariffTaxSingle(80000));
  assert.ok(calc.tariffTax(80000, true) < calc.tariffTax(80000, false));
  assert.equal(calc.tariffTax(0, true), 0);
  assert.equal(calc.tariffTax(20000, true), 0);
});

test('Solidaritätszuschlag und Kirchensteuer', () => {
  assert.equal(calc.soli(20350, false), 0);
  approx(calc.soli(20351, false), 0.119, 1e-9);
  approx(calc.soli(30000, false), 0.119 * (30000 - 20350), 1e-9);
  approx(calc.soli(100000, false), 5500, 1e-9);
  assert.equal(calc.soli(40700, true), 0);
  approx(calc.soli(50000, true), 0.119 * (50000 - 40700), 1e-9);
  approx(calc.soli(100000, true), 5500, 1e-9);
  approx(calc.totalTaxFromEst(100000, true, 9), 100000 + 5500 + 9000, 1e-9);
  approx(calc.totalTaxFromEst(100000, true, 8), 100000 + 5500 + 8000, 1e-9);
  approx(calc.totalTaxFromEst(100000, true, 0), 100000 + 5500, 1e-9);
});

// ---------- Brutto -> zvE ----------

test('Brutto -> zvE: Vorsorgepauschale und Pauschalen', () => {
  const opts = { zusatzbeitrag: 2.9, sachsen: false, kinderlos: false };
  approx(calc.zvEFromBrutto(60000, opts), 47004, 1e-6);
  approx(calc.zvEFromBrutto(60000, Object.assign({}, opts, { kinderlos: true })), 46464, 1e-6);
  approx(calc.zvEFromBrutto(60000, Object.assign({}, opts, { sachsen: true })), 46704, 1e-6);
  approx(calc.zvEFromBrutto(12000, opts), 12000 - 1230 - 36 - 2502, 1e-6);
  assert.equal(calc.zvEFromBrutto(0, opts), 0);
  approx(calc.zvEFromBrutto(200000, opts), 200000 - 1230 - 36 - (0.093 * 106200 + 0.0845 * 76500 + 0.018 * 76500), 1e-6);
});

test('Haushalts-zvE: Ehepaar mit Hausfrau (B 0 €) und Kinderlosigkeit', () => {
  const h = calc.householdZvE({ bruttoA: 60000, bruttoB: 0, zusatzbeitrag: 2.9, children: kids([['2020-06-15']]), sachsen: false });
  approx(h.zvEA, 47004, 1e-6);
  assert.equal(h.zvEB, 0);
  approx(h.total, 47004, 1e-6);
  const single = calc.householdZvE({ bruttoA: 60000, bruttoB: 0, zusatzbeitrag: 2.9, children: [], sachsen: false });
  approx(single.zvEA, 46464, 1e-6);
});

// ---------- Zulagen ----------

test('Grundzulage direkt und mittelbar', () => {
  assert.equal(calc.grundzulageDirect(0), 0);
  assert.equal(calc.grundzulageDirect(119.99), 0);
  assert.equal(calc.grundzulageDirect(120), 60);
  assert.equal(calc.grundzulageDirect(360), 180);
  assert.equal(calc.grundzulageDirect(600), 240);
  assert.equal(calc.grundzulageDirect(1200), 390);
  assert.equal(calc.grundzulageDirect(1800), 540);
  assert.equal(calc.grundzulageDirect(5000), 540);
  assert.equal(calc.grundzulageIndirect(1800, 120), 175);
  assert.equal(calc.grundzulageIndirect(1800, 0), 0);
  assert.equal(calc.grundzulageIndirect(1800, 119), 0);
  assert.equal(calc.grundzulageIndirect(120, 120), 60);
  assert.equal(calc.grundzulageIndirect(360, 120), 175);
  assert.equal(calc.grundzulageIndirect(300, 120), 150);
  assert.equal(calc.grundzulageIndirect(0, 120), 0);
});

test('Kinderzulage direkt und mittelbar', () => {
  assert.equal(calc.kinderzulageDirect(1800, 2), 600);
  assert.equal(calc.kinderzulageDirect(200, 1), 200);
  assert.equal(calc.kinderzulageDirect(119, 2), 0);
  assert.equal(calc.kinderzulageIndirect(1800, 120, 2), 600);
  assert.equal(calc.kinderzulageIndirect(200, 120, 2), 400);
  assert.equal(calc.kinderzulageIndirect(1800, 119, 2), 0);
  assert.equal(calc.kinderzulageIndirect(119, 120, 2), 0);
});

test('Hausfrau-Konstellation: A direkt 1800 + B mittelbar 120, 2 Kinder → Z 1315, D 3235', () => {
  const children = kids([['2020-06-15', 'standard', 'A'], ['2022-06-15', 'standard', 'A']]);
  const v = { constellation: 'A_direct_B_indirect', cA: 1800, cB: 120, ageA: 35, ageB: 35, children: children, year: 2027, isFirstYear: true };
  const z = calc.computeZulagen(v);
  assert.equal(z.gA, 540);
  assert.equal(z.gB, 175);
  assert.equal(z.kA, 600);
  assert.equal(z.kB, 0);
  assert.equal(z.zTotal, 1315);
  assert.equal(calc.sonderausgabenabzug(v, z), 3235);
  // Kinder bei B (mittelbar): Bemessung nach Beitrag des direkt Berechtigten
  const vB = Object.assign({}, v, { assignments: ['B', 'B'] });
  const zB = calc.computeZulagen(vB);
  assert.equal(zB.kA, 0);
  assert.equal(zB.kB, 600);
  assert.equal(zB.zTotal, 1315);
  assert.equal(calc.sonderausgabenabzug(vB, zB), 3235);
  // aufgeteilt: je Kind 300 unabhängig vom Elternteil
  const zSplit = calc.computeZulagen(Object.assign({}, v, { assignments: ['A', 'B'] }));
  assert.equal(zSplit.kA, 300);
  assert.equal(zSplit.kB, 300);
  assert.equal(zSplit.zTotal, 1315);
});

test('Konstellation beide direkt: 1800+1800, 2 Kinder → Z 1680, D 5280', () => {
  const children = kids([['2020-06-15', 'standard', 'A'], ['2022-06-15', 'standard', 'A']]);
  const v = { constellation: 'bothDirect', cA: 1800, cB: 1800, ageA: 35, ageB: 35, children: children, year: 2027, isFirstYear: true };
  const z = calc.computeZulagen(v);
  assert.equal(z.gA, 540);
  assert.equal(z.gB, 540);
  assert.equal(z.kA + z.kB, 600);
  assert.equal(z.zTotal, 1680);
  assert.equal(calc.sonderausgabenabzug(v, z), 5280);
  const z2 = calc.computeZulagen(Object.assign({}, v, { assignments: ['B', 'B'] }));
  assert.equal(z2.zTotal, 1680);
  assert.equal(calc.sonderausgabenabzug(Object.assign({}, v, { assignments: ['B', 'B'] }), z2), 5280);
});

test('Indirekt: 120 € Beitrag mit direkt 1200 € → D mit 120-€-Raum', () => {
  const children = kids([['2020-06-15', 'standard', 'A'], ['2022-06-15', 'standard', 'A']]);
  const v = { constellation: 'A_direct_B_indirect', cA: 1200, cB: 120, children: children, year: 2027 };
  const z = calc.computeZulagen(v);
  assert.equal(z.gA, 390);
  assert.equal(z.gB, 175);
  assert.equal(z.zTotal, 390 + 175 + 600);
  assert.equal(calc.sonderausgabenabzug(v, z), 1200 + 120 + 390 + 175 + 600);
  // Bei cA=1800 bleibt der Raum auf 120 begrenzt
  const vMax = Object.assign({}, v, { cA: 1800 });
  const zMax = calc.computeZulagen(vMax);
  assert.equal(calc.sonderausgabenabzug(vMax, zMax), 1800 + 120 + zMax.zTotal);
  // Spiegelbild B direkt / A mittelbar
  const vB = { constellation: 'B_direct_A_indirect', cA: 120, cB: 1800, children: children, assignments: ['B', 'B'], year: 2027 };
  const zB = calc.computeZulagen(vB);
  assert.equal(zB.gA, 175);
  assert.equal(zB.gB, 540);
  assert.equal(zB.zTotal, 1315);
  assert.equal(calc.sonderausgabenabzug(vB, zB), 3235);
});

test('Mindestbeitrag 120 €: alles oder nichts je Elternteil; inaktiver Elternteil', () => {
  const children = kids([['2020-06-15', 'standard', 'B'], ['2022-06-15', 'standard', 'B']]);
  // A zahlt 119 €, B 1800 €, Kinder bei B
  const v = { constellation: 'bothDirect', cA: 119, cB: 1800, children: children, year: 2027 };
  const z = calc.computeZulagen(v);
  assert.equal(z.gA, 0);
  assert.equal(z.gB, 540);
  assert.equal(z.kB, 600);
  assert.equal(z.zTotal, 1140);
  // Kinder bei A (119 €) → keine Kinderzulage
  const zA = calc.computeZulagen(Object.assign({}, v, { assignments: ['A', 'A'] }));
  assert.equal(zA.kA, 0);
  assert.equal(zA.kB, 0);
  assert.equal(zA.zTotal, 540);
  // Mittelbar bei direkt 119 €: keine Zulagen
  const zInd = calc.computeZulagen({ constellation: 'A_direct_B_indirect', cA: 119, cB: 120, children: children, year: 2027 });
  assert.equal(zInd.zTotal, 0);
  // Mittelbar eigener Beitrag 119 € (nicht normiert) → keine Zulagen
  const zInd2 = calc.computeZulagen({ constellation: 'A_direct_B_indirect', cA: 1800, cB: 119, children: children, year: 2027 });
  assert.equal(zInd2.gB, 0);
  assert.equal(zInd2.zTotal, 540);
  // Einzel-Direkt: Kind einem nicht berechtigten Elternteil zugeordnet → 0 (manuell)
  const zSingle = calc.computeZulagen({ constellation: 'A_direct_only', cA: 1800, cB: 0, children: children, year: 2027 });
  assert.equal(zSingle.kA, 0);
  assert.equal(zSingle.kB, 0);
  assert.equal(zSingle.zTotal, 540);
  const zSingleOk = calc.computeZulagen({ constellation: 'A_direct_only', cA: 1800, cB: 0, children: children, assignments: ['A', 'A'], year: 2027 });
  assert.equal(zSingleOk.zTotal, 1140);
});

test('Berufseinsteigerbonus je direkt berechtigter Person, unter 25, erster Beitrag, C>=120', () => {
  const children = kids([['2020-06-15'], ['2022-06-15']]);
  const v = { constellation: 'bothDirect', cA: 1800, cB: 1800, ageA: 24, ageB: 35, children: children, year: 2027, isFirstYear: true };
  const z = calc.computeZulagen(v);
  assert.equal(z.bonusA, 200);
  assert.equal(z.bonusB, 0);
  assert.equal(z.bonusTotal, 200);
  assert.equal(z.zTotal, 1680);
  assert.equal(calc.sonderausgabenabzug(v, z), 5280); // Bonus nicht in D/Z*
  // Beide unter 25
  const zBoth = calc.computeZulagen(Object.assign({}, v, { ageB: 24 }));
  assert.equal(zBoth.bonusTotal, 400);
  // Kein Bonus im zweiten Jahr
  const zYear2 = calc.computeZulagen(Object.assign({}, v, { year: 2028, isFirstYear: false }));
  assert.equal(zYear2.bonusTotal, 0);
  // Ab 25 kein Bonus
  assert.equal(calc.computeZulagen(Object.assign({}, v, { ageA: 25 })).bonusA, 0);
  // Unter 120 € Beitrag kein Bonus
  assert.equal(calc.computeZulagen(Object.assign({}, v, { cA: 119, cB: 0 })).bonusA, 0);
  // Direkt + mittelbar: nur direkt Berechtigter bekommt Bonus
  const zInd = calc.computeZulagen({ constellation: 'A_direct_B_indirect', cA: 120, cB: 120, ageA: 24, ageB: 24, children: [], year: 2027, isFirstYear: true });
  assert.equal(zInd.bonusA, 200);
  assert.equal(zInd.bonusB, 0);
  assert.equal(zInd.bonusTotal, 200);
});

// ---------- Kinder: Kindergeld-Eligibility ----------

test('Kindergeld-Grenzen: Standard 18, Geburtstag 1. vs. 2. Januar', () => {
  // Geburtstag 1.1.: im Jahr des 18. Geburtstags am 1.1. bereits 18 → kein Monat berechtigt
  assert.equal(calc.isChildEligible({ birthDate: '2020-01-01', status: 'standard' }, 2037), true);
  assert.equal(calc.isChildEligible({ birthDate: '2020-01-01', status: 'standard' }, 2038), false);
  // Geburtstag 2.1.: am 1.1. noch 17 → ein Monat berechtigt → volles Jahr
  assert.equal(calc.isChildEligible({ birthDate: '2020-01-02', status: 'standard' }, 2038), true);
  assert.equal(calc.isChildEligible({ birthDate: '2020-01-02', status: 'standard' }, 2039), false);
  // Geburtstag im Juni: letztes berechtigtes Jahr ist das Jahr vor dem 18. Geburtstag (Monate Jan–Mai)
  assert.equal(calc.isChildEligible({ birthDate: '2020-06-15', status: 'standard' }, 2038), true);
  assert.equal(calc.isChildEligible({ birthDate: '2020-06-15', status: 'standard' }, 2039), false);
});

test('Kindergeld-Grenzen: arbeitssuchend 21, Ausbildung 25, Behinderung unbegrenzt', () => {
  // suchend bis 21
  assert.equal(calc.isChildEligible({ birthDate: '2006-06-15', status: 'suchend' }, 2027), true);
  assert.equal(calc.isChildEligible({ birthDate: '2006-06-15', status: 'suchend' }, 2028), false);
  assert.equal(calc.isChildEligible({ birthDate: '2006-06-15', status: 'standard' }, 2024), true);
  assert.equal(calc.isChildEligible({ birthDate: '2006-06-15', status: 'standard' }, 2025), false);
  // ausbildung bis 25
  assert.equal(calc.isChildEligible({ birthDate: '2004-06-15', status: 'ausbildung' }, 2029), true);
  assert.equal(calc.isChildEligible({ birthDate: '2004-06-15', status: 'ausbildung' }, 2030), false);
  assert.equal(calc.isChildEligible({ birthDate: '2004-06-15', status: 'suchend' }, 2027), false);
  // 1. vs 2. Januar bei Ausbildung
  assert.equal(calc.isChildEligible({ birthDate: '2004-01-01', status: 'ausbildung' }, 2029), false);
  assert.equal(calc.isChildEligible({ birthDate: '2004-01-02', status: 'ausbildung' }, 2029), true);
  // Behinderung unbegrenzt
  assert.equal(calc.isChildEligible({ birthDate: '1990-01-01', status: 'behinderung' }, 2060), true);
  assert.equal(calc.isChildEligible({ birthDate: '1990-01-01', status: 'behinderung' }, 2027), true);
  assert.equal(calc.isChildEligible({ birthDate: '1990-01-01', status: 'standard' }, 2027), false);
});

test('Kindergeld: noch nicht geboren, Geburtsjahr, ungültige Daten', () => {
  assert.equal(calc.isChildEligible({ birthDate: '2028-06-15', status: 'standard' }, 2027), false);
  assert.equal(calc.isChildEligible({ birthDate: '2028-06-15', status: 'standard' }, 2028), true);
  // Geburt im Dezember: Geburtsmonat zählt, voller Jahresbetrag
  assert.equal(calc.isChildEligible({ birthDate: '2027-12-31', status: 'standard' }, 2027), true);
  assert.equal(calc.parseDateParts('2020-02-31'), null);
  assert.equal(calc.parseDateParts('2020-13-01'), null);
  assert.equal(calc.isChildEligible({ birthDate: '2020-02-31', status: 'standard' }, 2027), false);
  // Volle Jahreszulage trotz Geburt im Dezember
  const z = calc.computeZulagen({ constellation: 'A_direct_only', cA: 300, cB: 0, children: kids([['2027-12-31']]), assignments: ['A'], year: 2027 });
  assert.equal(z.kA, 300);
  // Kinderzulage mit Ausbildung endet mit Erreichen der Altersgrenze
  const ch = kids([['2004-06-15', 'ausbildung']]);
  const z27 = calc.computeZulagen({ constellation: 'A_direct_only', cA: 300, cB: 0, children: ch, assignments: ['A'], year: 2027 });
  const z30 = calc.computeZulagen({ constellation: 'A_direct_only', cA: 300, cB: 0, children: ch, assignments: ['A'], year: 2030 });
  assert.equal(z27.kA, 300);
  assert.equal(z30.kA, 0);
});

// ---------- Günstigerprüfung & Auszahlungssteuer ----------

test('Günstigerprüfung: niedriges Einkommen → Zulagen bleiben, keine Erstattung', () => {
  const state = calc.normalizeState(baseState({ bruttoA: 20000, bruttoB: 20000, statusB: 'direct', children: kids([['2020-06-15'], ['2022-06-15']]) }));
  const zvE = calc.householdZvE(state).total;
  const tax = calc.annualAvdTax({ zvE: zvE, D: 5280, Z: 1680, splitting: true, kirchensteuer: 0 });
  assert.ok(tax.saving < 1680);
  assert.equal(tax.refundEst, 0);
  assert.equal(tax.taxBenefit, 0);
  assert.equal(tax.finalEst, tax.E0);
  assert.equal(tax.E1, 0);
  assert.equal(tax.E0, 804);
});

test('Günstigerprüfung: hohes Einkommen → Erstattung = Ersparnis − Z*, Soli/KiSt-Effekt obendrauf', () => {
  const state = calc.normalizeState(baseState({ bruttoA: 100000, bruttoB: 100000, statusB: 'direct', children: [], kirchensteuer: 9 }));
  const zvE = calc.householdZvE(state).total;
  const tax = calc.annualAvdTax({ zvE: zvE, D: 3600 + 1080, Z: 1080, splitting: true, kirchensteuer: 9 });
  assert.ok(tax.saving > 1080);
  approx(tax.refundEst, tax.E0 - tax.E1 - 1080, 1e-9);
  approx(tax.finalEst, tax.E1 + 1080, 1e-9);
  assert.ok(tax.taxBenefit > tax.refundEst);
  approx(tax.taxBenefit, tax.refundEst + (tax.soli0 - tax.soliFinal) + 0.09 * (tax.E0 - tax.finalEst), 1e-9);
  approx(tax.taxBenefit, tax.taxWithout - tax.taxWith, 1e-9);
});

test('Günstigerprüfung: Grenzfälle Z*=0, Z* sehr groß, saving == Z*', () => {
  const t0 = calc.annualAvdTax({ zvE: 80000, D: 1000, Z: 0, splitting: true, kirchensteuer: 0 });
  assert.ok(t0.saving > 0);
  approx(t0.refundEst, t0.saving, 1e-9);
  approx(t0.finalEst, t0.E1, 1e-9);
  const t1 = calc.annualAvdTax({ zvE: 80000, D: 1000, Z: 1e9, splitting: true, kirchensteuer: 0 });
  assert.equal(t1.refundEst, 0);
  assert.equal(t1.finalEst, t1.E0);
  assert.equal(t1.taxBenefit, 0);
  const t2 = calc.annualAvdTax({ zvE: 80000, D: 1000, Z: t0.saving, splitting: true, kirchensteuer: 0 });
  assert.equal(t2.refundEst, 0);
  assert.equal(t2.finalEst, t2.E0);
  // Kein D/Z → keine Gutschrift
  const t3 = calc.annualAvdTax({ zvE: 80000, D: 0, Z: 0, splitting: true, kirchensteuer: 9 });
  assert.equal(t3.taxBenefit, 0);
});

test('Auszahlungssteuer auf Haushaltsebene: 102 € WK-Pauschbetrag, Splitting, Soli/KiSt', () => {
  assert.equal(calc.payoutTax({ baseExcl: 0, payoutGross: 500, splitting: true, kirchensteuer: 0 }), 0);
  assert.equal(calc.payoutTax({ baseExcl: 60000, payoutGross: 102, splitting: true, kirchensteuer: 0 }), 0);
  assert.equal(calc.payoutTax({ baseExcl: 60000, payoutGross: 0, splitting: true, kirchensteuer: 0 }), 0);
  const baseExcl = 60000, payout = 10000;
  const excl = calc.totalTaxOnZvE(baseExcl, true, 9).total;
  const incl = calc.totalTaxOnZvE(baseExcl + payout - 102, true, 9).total;
  approx(calc.payoutTax({ baseExcl: baseExcl, payoutGross: payout, splitting: true, kirchensteuer: 9 }), incl - excl, 1e-9);
  assert.ok(calc.payoutTax({ baseExcl: 60000, payoutGross: payout, splitting: true, kirchensteuer: 0 }) < payout);
});

// ---------- Statusse, Feasibility, Konstellationen ----------

test('Feasible Konstellationen je Statuskombination', () => {
  assert.deepEqual(calc.feasibleConstellations('direct', 'direct'), ['bothDirect', 'A_direct_only', 'B_direct_only']);
  assert.deepEqual(calc.feasibleConstellations('direct', 'indirect'), ['A_direct_B_indirect', 'A_direct_only']);
  assert.deepEqual(calc.feasibleConstellations('direct', 'none'), ['A_direct_only']);
  assert.deepEqual(calc.feasibleConstellations('indirect', 'direct'), ['B_direct_A_indirect', 'B_direct_only']);
  assert.deepEqual(calc.feasibleConstellations('none', 'direct'), ['B_direct_only']);
  assert.deepEqual(calc.feasibleConstellations('indirect', 'none'), []);
  assert.deepEqual(calc.feasibleConstellations('none', 'none'), []);
  assert.deepEqual(calc.feasibleConstellations('indirect', 'indirect'), []);
  assert.equal(calc.hasDirectStatus('direct', 'none'), true);
  assert.equal(calc.hasDirectStatus('indirect', 'none'), false);
  assert.equal(calc.roleForPerson('A_direct_B_indirect', 'A'), 'direct');
  assert.equal(calc.roleForPerson('A_direct_B_indirect', 'B'), 'indirect');
  assert.equal(calc.roleForPerson('B_direct_A_indirect', 'A'), 'indirect');
  assert.equal(calc.roleForPerson('B_direct_A_indirect', 'B'), 'direct');
  assert.equal(calc.roleForPerson('A_direct_only', 'B'), 'none');
  assert.equal(calc.roleForPerson('B_direct_only', 'A'), 'none');
});

test('Analyse: ohne direkt Berechtigten → Fehler, keine Ergebnisse', () => {
  const a = calc.analyze(baseState({ statusA: 'indirect', statusB: 'none' }));
  assert.equal(a.valid, false);
  assert.match(a.error, /direkt förderberechtigt/);
  assert.equal(a.rows.length, 0);
  assert.equal(a.active, null);
  assert.equal(a.presets, null);
  const b = calc.analyze(baseState({ statusA: 'none', statusB: 'indirect' }));
  assert.equal(b.valid, false);
  const c = calc.analyze(baseState({ statusA: 'none', statusB: 'none' }));
  assert.equal(c.valid, false);
});

test('Analyse bewertet nur machbare Konstellationen je Status', () => {
  const cases = [
    [{ statusA: 'direct', statusB: 'indirect' }, ['A_direct_B_indirect', 'A_direct_only']],
    [{ statusA: 'direct', statusB: 'none' }, ['A_direct_only']],
    [{ statusA: 'direct', statusB: 'direct' }, ['bothDirect', 'A_direct_only', 'B_direct_only']],
    [{ statusA: 'indirect', statusB: 'direct' }, ['B_direct_A_indirect', 'B_direct_only']],
    [{ statusA: 'none', statusB: 'direct' }, ['B_direct_only']]
  ];
  for (const [over, allowed] of cases) {
    const a = calc.analyze(baseState(Object.assign({ savingsRate: 60 }, over)));
    assert.equal(a.valid, true);
    const set = new Set(a.rows.map(r => r.variant.constellation));
    for (const c of set) assert.ok(allowed.includes(c), 'unerlaubte Konstellation ' + c + ' bei ' + JSON.stringify(over));
    for (const c of allowed) assert.ok(set.has(c), 'fehlende Konstellation ' + c + ' bei ' + JSON.stringify(over));
  }
});

// ---------- Normalisierung, Validierung, alte Zustände ----------

test('normalizeState: neue Defaults inkl. Hausfrau, Kinderliste, kein Steuerklassen-Feld', () => {
  const d = calc.normalizeState({});
  assert.equal(d.ageA, 35);
  assert.equal(d.ageB, 35);
  assert.equal(d.retirementAgeA, 67);
  assert.equal(d.retirementAgeB, 67);
  assert.equal(d.statusA, 'direct');
  assert.equal(d.statusB, 'indirect');
  assert.equal(d.bruttoA, 60000);
  assert.equal(d.bruttoB, 0);
  assert.equal(d.cA, 1800);
  assert.equal(d.cB, 120);
  assert.equal(d.constellation, 'A_direct_B_indirect');
  assert.equal(d.useEtf210, false);
  assert.equal(d.returnRate, 5);
  assert.equal('etfName' in d, false);
  assert.equal(d.children.length, 2);
  assert.deepEqual(d.children[0], { birthDate: '2020-06-15', status: 'standard', assign: 'A' });
  assert.deepEqual(d.children[1], { birthDate: '2022-06-15', status: 'standard', assign: 'A' });
  assert.equal(d.selectedBroker, 'tradeRepublic');
  assert.equal(d.preset, 'besteVerteilung');
  assert.equal(d.savingsRate, 2500);
  assert.equal('monthlyBudget' in d, false);
  assert.equal('etfMonthly' in d, false);
  assert.equal(Object.keys(d).some(k => /steuerklasse/i.test(k)), false);
  const withExtra = calc.normalizeState({ steuerklasse: 3, steuerklassen: 'III' });
  assert.equal(Object.keys(withExtra).some(k => /steuerklasse/i.test(k)), false);
});

test('normalizeState: alte/gespeicherte Zustände werden gnädig auf Defaults abgebildet', () => {
  const legacy = calc.normalizeState({ age: 40, retirementAge: 68, children: 2, childrenA: 1, bruttoA: 70000, bruttoB: 50000, constellation: 'bothDirect', cA: 1800, cB: 1800, preset: 'manual' });
  assert.equal(legacy.ageA, 40);
  assert.equal(legacy.ageB, 40);
  assert.equal(legacy.retirementAgeA, 68);
  assert.equal(legacy.retirementAgeB, 68);
  assert.equal(Array.isArray(legacy.children), true);
  assert.equal(legacy.children.length, 2);
  assert.equal(legacy.statusA, 'direct');
  assert.equal(legacy.statusB, 'indirect');
  // Alte bothDirect-Konstellation ist mit Default-Status (A direkt, B mittelbar) nicht machbar → Fallback
  assert.equal(legacy.constellation, 'A_direct_B_indirect');
  assert.equal(legacy.preset, 'manual');
  assert.equal(legacy.savingsRate, 2500);
  // Alte Zustände mit etfMonthly bzw. monthlyBudget werden auf die Sparrate abgebildet
  assert.equal(calc.normalizeState({ monthlyBudget: 300, etfMonthly: 1800 }).savingsRate, 1800);
  assert.equal(calc.normalizeState({ monthlyBudget: 300 }).savingsRate, 300);
  assert.equal(calc.normalizeState({ savingsRate: 777, monthlyBudget: 300, etfMonthly: 1800 }).savingsRate, 777);
  // Kaputte Kinderliste/Objekte
  const broken = calc.normalizeState({ children: [{ birthDate: '2020-02-31', status: 'quatsch', assign: 'C' }, null] });
  assert.equal(broken.children.length, 2);
  assert.equal(broken.children[0].birthDate, ''); // kein erfundenes Geburtsdatum
  assert.equal(broken.children[0].status, 'standard');
  assert.equal(broken.children[0].assign, 'A');
  assert.equal(broken.children[1].status, 'standard');
  const seven = calc.normalizeState({ children: new Array(8).fill({ birthDate: '2020-06-15', status: 'standard', assign: 'A' }) });
  assert.equal(seven.children.length, 6);
  const none = calc.normalizeState({ children: [] });
  assert.deepEqual(none.children, []);
});

test('normalizeState: Grenzen, Status-Fallback, ETF210 schließt Finanzen invest aus', () => {
  const x = calc.normalizeState({
    ageA: 65, ageB: 17, retirementAgeA: 65, retirementAgeB: 99,
    statusA: 'quatsch', statusB: 'none',
    children: kids([['2020-06-15']]),
    savingsRate: -5, kirchensteuer: 7, dynamic: 99, returnRate: 100, inflation: -99,
    retirementOtherFactor: 150, leibrenteRate: 50, leibrenteUntilAge: 50, payoutForm: 'quatsch',
    cA: 5000, cB: -3, useEtf210: true, selectedBroker: 'finanzenInvest',
    brokers: { scalable: { depotFee: -1, ter: 99, orderFeeYear: -2 } }
  });
  assert.equal(x.ageA, 65);
  assert.equal(x.ageB, 18);
  assert.equal(x.retirementAgeA, 66); // > Alter A
  assert.equal(x.retirementAgeB, 70);
  assert.equal(x.statusA, 'direct'); // Fallback Default
  assert.equal(x.statusB, 'none');
  assert.equal(x.savingsRate, 0);
  assert.equal('monthlyBudget' in x, false);
  assert.equal('etfMonthly' in x, false);
  assert.equal(x.kirchensteuer, 0);
  assert.equal(x.dynamic, 20);
  assert.equal(x.returnRate, 25);
  assert.equal(x.inflation, -5);
  assert.equal(x.retirementOtherFactor, 100);
  assert.equal(x.leibrenteRate, 20);
  assert.equal(x.leibrenteUntilAge, 71); // max(retirementAgeA 66, retirementAgeB 70) + 1
  assert.equal(x.payoutForm, 'auszahlplan');
  assert.equal(x.cA, 1800);
  assert.equal(x.cB, 0);
  assert.equal(x.useEtf210, true);
  assert.equal(x.selectedBroker, 'tradeRepublic');
  assert.equal(x.constellation, 'A_direct_only');
  assert.equal(x.brokers.scalable.depotFee, 0);
  assert.equal(x.brokers.scalable.ter, 10);
  assert.equal('refundPct' in x.brokers.scalable, false);
  assert.equal('refundUntilYear' in x.brokers.scalable, false);
  assert.equal(x.brokers.scalable.orderFeeYear, 0);
  // Statuswechsel: unpassende Konstellation wird auf machbare zurückgesetzt
  const s = calc.normalizeState(baseState({ statusA: 'direct', statusB: 'direct', constellation: 'A_direct_B_indirect' }));
  assert.equal(s.constellation, 'bothDirect');
  const s2 = calc.normalizeState(baseState({ statusA: 'indirect', statusB: 'direct', constellation: 'bothDirect' }));
  assert.equal(s2.constellation, 'B_direct_A_indirect');
  // Strings aus URL
  const b = calc.normalizeState({ sachsen: 'true', lumpSum30: '1', useEtf210: '1', payoutForm: 'leibrente' });
  assert.equal(b.sachsen, true);
  assert.equal(b.lumpSum30, true);
  assert.equal(b.useEtf210, true);
  assert.equal(b.payoutForm, 'leibrente');
});

test('validateRaw: Statuspflicht, Kinderdaten, Altersgrenzen, ETF210-Broker', () => {
  assert.equal(calc.validateRaw(baseState()).length, 0);
  const e1 = calc.validateRaw(baseState({ statusA: 'indirect', statusB: 'none' }));
  assert.ok(e1.some(e => e.includes('direkt förderberechtigt')));
  const e2 = calc.validateRaw(baseState({ children: [{ birthDate: '2020-02-31', status: 'quatsch', assign: 'C' }] }));
  assert.ok(e2.some(e => e.includes('Geburtsdatum')));
  assert.ok(e2.some(e => e.includes('Kindergeld-Status')));
  assert.ok(e2.some(e => e.includes('Zuordnung')));
  const e3 = calc.validateRaw(baseState({ children: new Array(7).fill({ birthDate: '2020-06-15', status: 'standard', assign: 'A' }) }));
  assert.ok(e3.some(e => e.includes('6 Kinder')));
  const e4 = calc.validateRaw(baseState({ ageA: 14, ageB: 70, retirementAgeA: 72, retirementAgeB: 65, cA: 2000, cB: -5, savingsRate: -10 }));
  assert.ok(e4.some(e => e.includes('Alter A')));
  assert.ok(e4.some(e => e.includes('Alter B')));
  assert.ok(e4.some(e => e.includes('Renteneintrittsalter A')));
  assert.ok(e4.some(e => e.includes('Beitrag A')));
  assert.ok(e4.some(e => e.includes('Sparrate')));
  const e5 = calc.validateRaw(baseState({ ageA: 65, retirementAgeA: 65 }));
  assert.ok(e5.some(e => e.includes('über Alter A')));
  const e6 = calc.validateRaw(baseState({ useEtf210: true, selectedBroker: 'finanzenInvest' }));
  assert.ok(e6.some(e => e.includes('Finanzen invest')));
  const e7 = calc.validateRaw(baseState({ retirementAgeA: 70, leibrenteUntilAge: 70 }));
  assert.ok(e7.some(e => e.includes('Leibrente bis Alter')));
});

// ---------- Broker-Kosten & ETF210 ----------

test('Regulärer TER: keine befristeten Erstattungsaktionen der Anbieter', () => {
  assert.equal(data.brokers.scalable.ter, 0.15);
  assert.equal(data.brokers.tradeRepublic.ter, 0);
  assert.equal(data.brokers.finanzenInvest.ter, 0.09);
  const tr = data.brokers.tradeRepublic;
  const sc = data.brokers.scalable;
  const fi = data.brokers.finanzenInvest;
  assert.equal('refundPct' in sc, false);
  assert.equal('refundUntilYear' in sc, false);
  assert.equal('refundPct' in fi, false);
  assert.equal('refundUntilYear' in fi, false);
  assert.equal(calc.effectiveTer(tr, 2027), 0);
  assert.equal(calc.effectiveTer(tr, 2040), 0);
  assert.equal(calc.effectiveTer(sc, 2027), 0.15);
  assert.equal(calc.effectiveTer(sc, 2028), 0.15);
  assert.equal(calc.effectiveTer(sc, 2030), 0.15);
  assert.equal(calc.effectiveTer(fi, 2027), 0.09);
  assert.equal(calc.effectiveTer(fi, 2030), 0.09);
  assert.equal(calc.effectiveTer(fi, 2031), 0.09);
  // Evtl. alte refund-Felder werden ignoriert
  const custom = { depotFee: 0.1, ter: 0.3, refundPct: 50, refundUntilYear: 2029, orderFeeYear: 12 };
  approx(calc.effectiveTer(custom, 2029), 0.3, 1e-12);
  approx(calc.effectiveTer(custom, 2030), 0.3, 1e-12);
  approx(calc.yearlyFeeRatePct(custom, 2029), 0.4, 1e-12);
  assert.equal(calc.effectiveTer({ ter: 0.2, refundPct: 100, refundUntilYear: 2027 }, 2027), 0.2);
});

test('ETF210-Modus: 0,05 % TER ignoriert Broker-TER, Finanzen invest nicht verfügbar', () => {
  const tr = data.brokers.tradeRepublic;
  const sc = data.brokers.scalable;
  assert.equal(data.etf210.isin, 'IE0009DRDY20');
  assert.equal(data.etf210.ter, 0.05);
  approx(calc.effectiveTer(tr, 2027, { useEtf210: true }), 0.05, 1e-12);
  approx(calc.effectiveTer(sc, 2028, { useEtf210: true }), 0.05, 1e-12);
  approx(calc.yearlyFeeRatePct({ depotFee: 0.1, ter: 3, refundPct: 100, refundUntilYear: 2099 }, 2027, { useEtf210: true }), 0.15, 1e-12);
  // Ohne ETF210 gilt der reguläre Broker-TER
  assert.equal(calc.effectiveTer({ ter: 0.2, refundPct: 100, refundUntilYear: 2027 }, 2027), 0.2);
  assert.deepEqual(calc.availableBrokerKeys({ useEtf210: true }), ['tradeRepublic', 'scalable']);
  assert.deepEqual(calc.availableBrokerKeys({ useEtf210: false }), ['tradeRepublic', 'scalable', 'finanzenInvest']);
  // ProductNotes vorhanden
  for (const key of calc.BROKER_KEYS) {
    assert.ok(typeof data.brokers[key].productNote === 'string' && data.brokers[key].productNote.length > 20);
  }
  assert.ok(data.payout.allocationNote.includes('70 % Aktien'));
  assert.ok(data.payout.allocationNote.includes('Glidepath'));
});

test('ETF210 in der Simulation: Kosten 0,05 % unabhängig von Broker-TER; Finanzen invest ausgeschlossen', () => {
  const variant = { constellation: 'A_direct_B_indirect', cA: 1800, cB: 120, assignments: ['A', 'A'], broker: 'tradeRepublic' };
  const s = baseState({ useEtf210: true });
  const r1 = calc.evaluateVariant(s, variant);
  assert.ok(r1.totalCost > 0);
  assert.ok(r1.costEffect > 0);
  // Broker-TER künstlich erhöhen → im ETF210-Modus gleiche Kosten
  const sHighTer = baseState({ useEtf210: true, brokers: clone(data.brokers) });
  sHighTer.brokers.tradeRepublic.ter = 3.0;
  sHighTer.brokers.tradeRepublic.refundPct = 0;
  sHighTer.brokers.tradeRepublic.refundUntilYear = 0;
  const r2 = calc.evaluateVariant(sHighTer, variant);
  approx(r2.totalCost, r1.totalCost, 1e-6);
  approx(r2.endCapital, r1.endCapital, 1e-6);
  // Ohne ETF210 wäre der teure Broker deutlich teurer als Trade Republic (0 %)
  const sNormalHigh = baseState({ useEtf210: false, brokers: clone(data.brokers) });
  sNormalHigh.brokers.tradeRepublic.ter = 3.0;
  sNormalHigh.brokers.tradeRepublic.refundPct = 0;
  sNormalHigh.brokers.tradeRepublic.refundUntilYear = 0;
  const rNormal = calc.evaluateVariant(sNormalHigh, variant);
  assert.ok(rNormal.totalCost > r1.totalCost * 2);
  // Analyse im ETF210-Modus: nur TR/Scalable, Finanzen invest ausgeschlossen, bester Broker TR/Scalable
  const a = calc.analyze(baseState({ useEtf210: true }));
  assert.ok(a.rows.length > 0);
  assert.ok(a.rows.every(row => row.variant.broker !== 'finanzenInvest'));
  assert.equal(a.presets.empfehlung.variant.broker, 'tradeRepublic');
  assert.ok(a.presets.empfehlung.result.totalCost > 0);
  // Manuell Finanzen invest + ETF210 wird auf Trade Republic normalisiert
  const a2 = calc.analyze(baseState({ useEtf210: true, preset: 'manual', selectedBroker: 'finanzenInvest' }));
  assert.equal(a2.active.variant.broker, 'tradeRepublic');
  assert.equal(a2.state.selectedBroker, 'tradeRepublic');
});

// ---------- Simulation: zwei Depots, Horizonte, Kinder ----------

test('Simulation Hausfrau-Default: zwei Depots, Zulagen 1315/Jahr, Kinder altern heraus', () => {
  const state = calc.normalizeState(baseState());
  const v = { constellation: 'A_direct_B_indirect', cA: 1800, cB: 120, assignments: ['A', 'A'], broker: 'tradeRepublic' };
  const r = calc.evaluateVariant(state, v);
  assert.equal(r.years, 32);
  assert.equal(r.horizonA, 32);
  assert.equal(r.horizonB, 32);
  assert.equal(r.contractA, true);
  assert.equal(r.contractB, true);
  assert.equal(r.firstYear.zulagen, 1315);
  assert.equal(r.firstYear.grundA, 540);
  assert.equal(r.firstYear.grundB, 175);
  assert.equal(r.firstYear.kinderA, 600);
  assert.equal(r.firstYear.kinderB, 0);
  assert.equal(r.firstYear.D, 3235);
  // Grundzulagen 32 Jahre: (540+175)*32 = 22880
  approx(r.grundTotal, (540 + 175) * 32, 1e-6);
  // Kind 1 (2020-06-15) bis 2038 = 12 Jahre, Kind 2 (2022-06-15) bis 2040 = 14 Jahre → 26 * 300 = 7800
  approx(r.kinderTotal, (12 + 14) * 300, 1e-6);
  assert.equal(r.zulagenTotal, 22880 + 7800);
  assert.equal(r.subsidiesTotal, r.zulagenTotal + r.bonusTotal);
  // Eigene Beiträge: 32 * (1800 + 120)
  approx(r.totalOwnContributions, 32 * 1920, 1e-6);
  approx(r.totalOwnContributionsA, 32 * 1800, 1e-6);
  approx(r.totalOwnContributionsB, 32 * 120, 1e-6);
  approx(r.totalOwnContributions, r.totalOwnContributionsA + r.totalOwnContributionsB, 1e-6);
  // Ausgewiesener erwarteter Gewinn = Endkapital 5 % p.a. − Eingezahlt − Zulagen
  approx(r.investmentGain, r.endCapital - r.totalOwnContributions - r.subsidiesTotal, 1e-6);
  approx(r.investmentGain, r.investmentGainA + r.investmentGainB, 1e-6);
  assert.ok(r.investmentGain > 0);
  // Beide Depots getrennt: A > B, Summe = endCapital
  assert.ok(r.endCapitalA > r.endCapitalB);
  assert.ok(r.endCapitalB > 0);
  approx(r.endCapital, r.endCapitalA + r.endCapitalB, 1e-9);
  assert.equal(r.endCapitalNoCosts, r.endCapital);
  assert.equal(r.totalCost, 0);
  assert.equal(r.costEffect, 0);
  assert.equal(r.payouts.length, 18);
  assert.equal(r.payouts[0].year, 2059);
  assert.equal(r.payouts[0].ageA, 67);
  assert.equal(r.payouts[0].ageB, 67);
  assert.equal(r.payouts[0].grossA > 0, true);
  assert.equal(r.payouts[0].grossB > 0, true);
  approx(r.payouts[17].capitalEndA, 0, 1e-6);
  approx(r.payouts[17].capitalEndB, 0, 1e-6);
  assert.equal(r.terminalCapital, 0);
  approx(r.netWealth, r.payoutNet + r.terminalNet + r.refundPotAfterTax, 1e-6);
  assert.equal('etfRestNet' in r, false);
  approx(r.payoutNet, r.payoutGross - r.payoutTax, 1e-6);
  // Kein Steuervorteil bei 60k Alleinverdiener mit 2 Kindern → Topf 0
  assert.equal(r.taxBenefitTotal, 0);
  assert.equal(r.refundPotAfterTax, 0);
  assert.ok(r.realNetWealth < r.netWealth);
  approx(r.realNetWealth, r.netWealth / Math.pow(1.02, 32), 1e-6);
  // Hausfrau: zvE B 0, Ruhestand B 0
  assert.equal(r.zvEA, 47004);
  assert.equal(r.zvEB, 0);
  assert.equal(r.otherTaxableB, 0);
  approx(r.otherTaxableA, 0.7 * 47004, 1e-6);
});

test('Kinderzuordnung ändert Vertragszuordnung und Zulagen; Kindergeld-Jahre zählen', () => {
  const state = calc.normalizeState(baseState());
  const vA = { constellation: 'A_direct_B_indirect', cA: 1800, cB: 120, assignments: ['A', 'A'], broker: 'tradeRepublic' };
  const vB = { constellation: 'A_direct_B_indirect', cA: 1800, cB: 120, assignments: ['B', 'B'], broker: 'tradeRepublic' };
  const rA = calc.evaluateVariant(state, vA);
  const rB = calc.evaluateVariant(state, vB);
  approx(rA.endCapital, rB.endCapital, 1e-6); // gleiche Alter/Rendite → Summe identisch
  assert.ok(rB.endCapitalB > rA.endCapitalB); // Kinderzulagen fließen in Vertrag B
  assert.ok(rA.endCapitalA > rB.endCapitalA);
  approx(rB.firstYear.kinderB, 600, 1e-6);
  assert.equal(rA.firstYear.kinderB, 0);

  // Ausbildungskind: nur bis 2029 förderfähig (Beitrag 2027: 3 Jahre)
  const s2 = calc.normalizeState(baseState({ children: kids([['2004-06-15', 'ausbildung', 'A']]) }));
  const r2 = calc.evaluateVariant(s2, { constellation: 'A_direct_B_indirect', cA: 1800, cB: 120, assignments: ['A'], broker: 'tradeRepublic' });
  assert.equal(r2.firstYear.zulagen, 540 + 175 + 300);
  approx(r2.kinderTotal, 3 * 300, 1e-6); // 2027, 2028, 2029
  // Behinderung: alle 32 Jahre
  const s3 = calc.normalizeState(baseState({ children: kids([['2004-06-15', 'behinderung', 'A']]) }));
  const r3 = calc.evaluateVariant(s3, { constellation: 'A_direct_B_indirect', cA: 1800, cB: 120, assignments: ['A'], broker: 'tradeRepublic' });
  approx(r3.kinderTotal, 32 * 300, 1e-6);
  // Noch nicht geborenes Kind (2030): 2027 keine Kinderzulage, ab 2030 (2030..2048 = 19 Jahre)
  const s4 = calc.normalizeState(baseState({ children: kids([['2030-06-15', 'standard', 'A']]) }));
  const r4 = calc.evaluateVariant(s4, { constellation: 'A_direct_B_indirect', cA: 1800, cB: 120, assignments: ['A'], broker: 'tradeRepublic' });
  assert.equal(r4.firstYear.zulagen, 540 + 175);
  approx(r4.kinderTotal, 19 * 300, 1e-6); // 2030..2048
});

test('Unterschiedliche Alter/Rentenalter: eigene Horizonte, Payouts starten getrennt', () => {
  // A 35 → 67 (nA=32), B 45 → 65 (nB=20), beide direkt
  const state = calc.normalizeState(baseState({
    statusB: 'direct', bruttoB: 60000, ageA: 35, ageB: 45, retirementAgeA: 67, retirementAgeB: 65,
    children: []
  }));
  const v = { constellation: 'bothDirect', cA: 1800, cB: 1800, assignments: [], broker: 'tradeRepublic' };
  const r = calc.evaluateVariant(state, v);
  assert.equal(r.horizonA, 32);
  assert.equal(r.horizonB, 20);
  assert.equal(r.years, 32);
  // Beiträge: A 32 Jahre, B 20 Jahre
  approx(r.totalOwnContributions, 32 * 1800 + 20 * 1800, 1e-6);
  // B startet Auszahlung 2047 (2027+20) mit Alter 65, während A (55) noch anspart
  assert.equal(r.payouts[0].year, 2047);
  assert.equal(r.payouts[0].ageA, 55);
  assert.equal(r.payouts[0].ageB, 65);
  assert.ok(r.payouts[0].grossB > 0);
  assert.equal(r.payouts[0].grossA, 0);
  assert.ok(r.payouts[0].capitalEndA > 20 * 1800); // A spart weiter (21 Jahre Beiträge)
  assert.ok(r.payouts[0].capitalEndA < r.endCapitalA);
  // A startet 2059 (2027+32) mit Alter 67
  const rowAFirst = r.payouts.find(p => p.year === 2059);
  assert.ok(rowAFirst && rowAFirst.grossA > 0);
  assert.equal(rowAFirst.ageA, 67);
  assert.equal(rowAFirst.ageB, 77);
  // B hat nur 20 Jahre Auszahlungsplan (65 bis 85) → letzte B-Zahlung 2066
  const lastWithB = r.payouts.filter(p => p.grossB > 0).pop();
  assert.equal(lastWithB.year, 2066);
  assert.equal(r.payouts.length, 30); // 2047..2076 (B 20 Jahre + A 18 Jahre, überlappend)
  assert.equal(r.terminalCapital, 0);
  // Zulagen: 1800/1800 keine Kinder: A 540*32, B 540*20
  approx(r.grundTotal, 540 * 32 + 540 * 20, 1e-6);
  assert.equal(r.kinderTotal, 0);
  // Payouts: Haushaltssteuer in Übergangsjahren > 0 und identisch mit Haushaltsbasis inkl. Arbeits-einkommen A
  const trans = rowAFirst || r.payouts.find(p => p.year === 2049);
  assert.ok(trans.tax > 0);
  // Endkapital = Summe der Startkapitalien zum jeweiligen Rentenbeginn
  assert.ok(r.endCapitalA > 0 && r.endCapitalB > 0);
  approx(r.endCapital, r.endCapitalA + r.endCapitalB, 1e-9);
  // Realwert über max. Ansparjahre (32) diskontiert
  approx(r.realNetWealth, r.netWealth / Math.pow(1.02, 32), 1e-6);
});

test('Haushaltsbesteuerung im Übergang: arbeitender Ehegatte erhöht Auszahlungssteuer', () => {
  const variant = { constellation: 'A_direct_B_indirect', cA: 1800, cB: 120, assignments: ['A', 'A'], broker: 'tradeRepublic' };
  // A 60 → 65 (nA=5), B 30 → 70 (nB=40), Kinder keine
  const baseCfg = { ageA: 60, retirementAgeA: 65, ageB: 30, retirementAgeB: 70, children: [] };
  const wife = calc.evaluateVariant(calc.normalizeState(baseState(Object.assign({}, baseCfg, { bruttoB: 0 }))), variant);
  const workingB = calc.evaluateVariant(calc.normalizeState(baseState(Object.assign({}, baseCfg, { bruttoB: 60000 }))), variant);
  // Erste A-Payoutzeile (Jahr 2032) während B noch arbeitet
  const rowWife = wife.payouts.find(p => p.grossA > 0);
  const rowWork = workingB.payouts.find(p => p.grossA > 0);
  assert.equal(rowWife.year, 2032);
  assert.equal(rowWork.year, 2032);
  assert.ok(rowWork.tax > rowWife.tax, 'B arbeitet noch → höhere Haushaltssteuer');
  assert.ok(rowWife.tax >= 0);
  // A zahlt 5 Jahre (bis 65) 1800 €, B mittelbar 120 € bis B mit 70 in Rente geht (nB=40)
  approx(wife.totalOwnContributions, 5 * 1800 + 40 * 120, 1e-6);
  assert.equal(wife.payouts[0].year, 2032);
});

test('Einmalentnahme 30 % je Vertrag und getrennte Startkapitalien', () => {
  const state = calc.normalizeState(baseState({ lumpSum30: true, statusB: 'direct', bruttoB: 60000 }));
  const v = { constellation: 'bothDirect', cA: 1800, cB: 1800, assignments: ['A', 'A'], broker: 'scalable' };
  const r = calc.evaluateVariant(state, v);
  assert.equal(r.payouts.length, 18);
  approx(r.lumpSumA, 0.3 * r.endCapitalA, 1e-6);
  approx(r.lumpSumB, 0.3 * r.endCapitalB, 1e-6);
  approx(r.lumpSum, r.lumpSumA + r.lumpSumB, 1e-6);
  // Erste Auszahlung enthält beide Einmalentnahmen; Steuer darauf höher als Folgejahr
  assert.ok(r.payouts[0].gross > r.lumpSum + 10000);
  assert.ok(r.payouts[0].tax > r.payouts[1].tax);
  approx(r.payouts[17].capitalEndA, 0, 1e-6);
  approx(r.payouts[17].capitalEndB, 0, 1e-6);
  assert.equal(r.terminalCapital, 0);
  approx(r.netWealth, r.payoutNet + r.terminalNet + r.refundPotAfterTax, 1e-6);
});

test('Leibrente: je Vertrag bis Annahmealter, Restkapital als Terminalvermögen', () => {
  const state = calc.normalizeState(baseState({ payoutForm: 'leibrente' }));
  const v = { constellation: 'A_direct_B_indirect', cA: 1800, cB: 120, assignments: ['A', 'A'], broker: 'scalable' };
  const r = calc.evaluateVariant(state, v);
  assert.equal(r.payouts.length, 28); // 67 bis 95
  assert.equal(r.payouts[0].year, 2059);
  assert.equal(r.payouts[0].ageA, 67);
  assert.equal(r.payouts[r.payouts.length - 1].ageA, 94);
  assert.ok(r.terminalCapital > 0);
  approx(r.terminalCapital, r.terminalCapitalA + r.terminalCapitalB, 1e-9);
  assert.ok(r.terminalTax > 0); // Restkapital wird nachgelagert besteuert
  approx(r.terminalNet, r.terminalCapital - r.terminalTax, 1e-9);
  approx(r.payouts[0].grossA, r.endCapitalA * 0.05, 1e-6);
  approx(r.payouts[0].grossB, r.endCapitalB * 0.05, 1e-6);
  approx(r.netWealth, r.payoutNet + r.terminalNet + r.refundPotAfterTax, 1e-6);
  // Hohe Rate: Kapital vorzeitig verbraucht, kein Terminalvermögen
  const stateHigh = calc.normalizeState(baseState({ payoutForm: 'leibrente', leibrenteRate: 20 }));
  const rHigh = calc.evaluateVariant(stateHigh, { constellation: 'A_direct_B_indirect', cA: 1800, cB: 120, assignments: ['A', 'A'], broker: 'tradeRepublic' });
  assert.ok(rHigh.payouts.length < 28);
  assert.equal(rHigh.terminalCapital, 0);
  approx(rHigh.payouts[rHigh.payouts.length - 1].capitalEndA, 0, 1e-6);
  approx(rHigh.payouts[rHigh.payouts.length - 1].capitalEndB, 0, 1e-6);
});

test('Leibrente mit unterschiedlichem Alter: Zahlungen enden je Person bei Annahmealter', () => {
  const state = calc.normalizeState(baseState({
    payoutForm: 'leibrente', ageA: 35, ageB: 40, retirementAgeA: 65, retirementAgeB: 70, leibrenteUntilAge: 90
  }));
  const r = calc.evaluateVariant(state, { constellation: 'A_direct_B_indirect', cA: 1800, cB: 120, assignments: ['A', 'A'], broker: 'tradeRepublic' });
  // A: n=30, Alter 65..89 (25 Jahre); B: n=30, Alter 70..89 (20 Jahre), gleicher Kalenderbeginn hier
  const withA = r.payouts.filter(p => p.grossA > 0);
  const withB = r.payouts.filter(p => p.grossB > 0);
  assert.equal(withA.length, 25);
  assert.equal(withB.length, 20);
  assert.equal(withA[withA.length - 1].ageA, 89);
  assert.equal(withB[withB.length - 1].ageB, 89);
});

test('Dynamik: direkte Beiträge wachsen bis 1800 €, mittelbarer Beitrag bleibt 120 €', () => {
  const state = calc.normalizeState(baseState({ dynamic: 5 }));
  // A 1800 bleibt gekappt, B 120 fix
  const r = calc.evaluateVariant(state, { constellation: 'A_direct_B_indirect', cA: 1800, cB: 120, assignments: ['A', 'A'], broker: 'tradeRepublic' });
  approx(r.totalOwnContributions, 32 * 1920, 1e-6);
  // A 1000 wächst, bis 1800 gekappt
  const r2 = calc.evaluateVariant(state, { constellation: 'A_direct_B_indirect', cA: 1000, cB: 120, assignments: ['A', 'A'], broker: 'tradeRepublic' });
  assert.ok(r2.totalOwnContributions > 32 * 1120);
  // B bleibt konstant 120: Differenz zu einem Lauf mit B 0 entspricht 32*120
  const rNoB = calc.evaluateVariant(state, { constellation: 'A_direct_B_indirect', cA: 1000, cB: 0, assignments: ['A', 'A'], broker: 'tradeRepublic' });
  approx(r2.totalOwnContributions - rNoB.totalOwnContributions, 32 * 120, 1e-6);
});

test('Berufseinsteigerbonus in der Simulation nur im 1. Jahr, nicht in Günstigerprüfung', () => {
  const s24 = calc.normalizeState(baseState({ ageA: 24, ageB: 24, statusB: 'direct', bruttoB: 0, children: [] }));
  const s35 = calc.normalizeState(baseState({ ageA: 35, ageB: 35, statusB: 'direct', bruttoB: 0, children: [] }));
  const v = { constellation: 'bothDirect', cA: 1800, cB: 1800, assignments: [], broker: 'tradeRepublic' };
  const r24 = calc.evaluateVariant(s24, v);
  const r35 = calc.evaluateVariant(s35, v);
  assert.equal(r24.firstYear.bonusA, 200);
  assert.equal(r24.firstYear.bonusB, 200);
  assert.equal(r24.firstYear.bonus, 400);
  assert.equal(r24.bonusTotal, 400);
  assert.equal(r24.firstYear.zulagen, 1080);
  assert.equal(r24.firstYear.D, 3600 + 1080);
  // Nur der erste Direktberechtigte (A) ist unter 25, B über 25
  const sMix = calc.normalizeState(baseState({ ageA: 24, ageB: 35, statusB: 'direct', bruttoB: 0, children: [] }));
  const rMix = calc.evaluateVariant(sMix, v);
  assert.equal(rMix.firstYear.bonus, 200);
  assert.equal(rMix.firstYear.bonusA, 200);
  assert.equal(rMix.firstYear.bonusB, 0);
  assert.equal(rMix.bonusTotal, 200);
  // Jahr 1: 3600*1.05 + 1080 + 400; Jahr 2 ohne Bonus (Standardrendite 5 %)
  approx(r24.snapshots[1].capital, 3600 * 1.05 + 1080 + 400, 1e-6);
  approx(r24.snapshots[2].capital, (r24.snapshots[1].capital + 3600) * 1.05 + 1080, 1e-6);
  approx(r35.snapshots[1].capital, 3600 * 1.05 + 1080, 1e-6);
  // Bonus nicht in Z* der Günstigerprüfung
  assert.equal(r24.firstYear.tax.Z, 1080);
});

test('0 € Beiträge: kein Kapital, keine Kosten, keine Auszahlungen', () => {
  const state = calc.normalizeState(baseState({ savingsRate: 0, useEtf210: true }));
  const r = calc.evaluateVariant(state, { constellation: 'A_direct_only', cA: 0, cB: 0, assignments: ['A', 'A'], broker: 'scalable' });
  assert.equal(r.endCapital, 0);
  assert.equal(r.endCapitalA, 0);
  assert.equal(r.endCapitalB, 0);
  assert.equal(r.totalCost, 0);
  assert.equal(r.netWealth, 0);
  assert.equal(r.payouts.length, 0);
  assert.equal(r.firstYear.zulagen, 0);
  assert.equal(r.firstYear.D, 0);
  assert.equal(r.taxBenefitTotal, 0);
});

test('Kosten: Scalable, Anspar-/Auszahlphase, je Vertrag, Kostenwirkung', () => {
  const state = calc.normalizeState(baseState({ children: [] }));
  const v = { constellation: 'bothDirect', cA: 1800, cB: 1800, assignments: [], broker: 'scalable' };
  const r = calc.evaluateVariant(state, v);
  const tr = calc.evaluateVariant(state, Object.assign({}, v, { broker: 'tradeRepublic' }));
  assert.ok(r.totalCost > 0);
  assert.ok(r.costs.accumulation > 0);
  assert.ok(r.costs.payoutTotal > 0);
  approx(r.costs.total, r.costs.accumulation + r.costs.payoutTotal, 1e-9);
  approx(r.totalCost, r.costs.total, 1e-9);
  approx(r.costs.contractA.total + r.costs.contractB.total, r.totalCost, 1e-6);
  assert.ok(r.costs.contractA.total > 0 && r.costs.contractB.total > 0);
  approx(r.costQuote, r.totalCost / r.totalOwnContributions * 100, 1e-9);
  assert.ok(r.endCapital < tr.endCapital);
  approx(r.endCapitalNoCosts, tr.endCapital, 1e-6);
  approx(r.costEffect, r.endCapitalNoCosts - r.endCapital, 1e-9);
  assert.ok(r.costEffect > 0);
  assert.ok(r.netWealth < tr.netWealth);
  assert.ok(r.netWealthCostEffect > 0);
  approx(r.netWealthCostEffect, r.netWealthNoCosts - r.netWealth, 1e-9);
  approx(r.netWealthNoCosts, tr.netWealth, 1e-6);
});

test('Orderkosten je Jahr und aktivem Vertrag (Anspar- und Auszahlphase)', () => {
  const s = baseState({ children: [] });
  s.brokers = clone(data.brokers);
  s.brokers.tradeRepublic.orderFeeYear = 12;
  const state = calc.normalizeState(s);
  const both = calc.evaluateVariant(state, { constellation: 'bothDirect', cA: 1800, cB: 1800, assignments: [], broker: 'tradeRepublic' });
  // 2 Verträge × 32 Ansparjahre × 12 € = 768 €
  approx(both.costs.accum.order, 2 * 32 * 12, 1e-6);
  // 2 Verträge × 18 Auszahljahre × 12 € = 432 €
  approx(both.costs.payout.order, 2 * 18 * 12, 1e-6);
  const single = calc.evaluateVariant(state, { constellation: 'A_direct_only', cA: 300, cB: 0, assignments: [], broker: 'tradeRepublic' });
  approx(single.costs.accum.order, 32 * 12, 1e-6);
  approx(single.costs.payout.order, 18 * 12, 1e-6);
  assert.equal(single.costs.contractB.total, 0);
});

test('Steuererstattung und Refund-Topf bei hohem Einkommen (beide direkt, Zusammenveranlagung)', () => {
  const state = calc.normalizeState(baseState({ statusB: 'direct', bruttoA: 100000, bruttoB: 100000, children: kids([['2020-06-15'], ['2022-06-15']]) }));
  const v = { constellation: 'bothDirect', cA: 1800, cB: 1800, assignments: ['A', 'A'], broker: 'tradeRepublic' };
  const r = calc.evaluateVariant(state, v);
  assert.ok(r.firstYear.tax.saving > 1680);
  assert.ok(r.firstYear.tax.taxBenefit > 0);
  assert.ok(r.taxBenefitTotal > r.firstYear.tax.taxBenefit); // 32 Jahre Gutschriften (steigende Kinderzulagen? eher gleich)
  assert.ok(r.refundPotAtRetirement > r.taxBenefitTotal);
  approx(r.refundGainsTax, (r.refundPotAtRetirement - r.taxBenefitTotal) * 0.184625, 1e-3);
  approx(r.refundPotAfterTax, r.refundPotAtRetirement - r.refundGainsTax, 1e-9);
  approx(r.netWealth, r.payoutNet + r.terminalNet + r.refundPotAfterTax, 1e-6);
  // Höheres Einkommen → höhere Auszahlungssteuer
  const low = calc.evaluateVariant(calc.normalizeState(baseState({ statusB: 'direct', bruttoA: 20000, bruttoB: 20000, children: kids([['2020-06-15'], ['2022-06-15']]) })), v);
  assert.equal(low.firstYear.tax.taxBenefit, 0);
  assert.ok(r.payoutTax > low.payoutTax);
  // Kein Beitrag / keine Zulagen im Jahr → Gutschrift 0 (nach Ende der Beitragsjahre)
  // A kürzerer Horizont: letzte Jahre nur noch B-Beiträge, danach keine Gutschrift mehr
  assert.ok(r.refundPotAtRetirement > 0);
});

test('Steuerermäßigung mindert Gutschrift um Zulagen; Auszahlungssteuer ohne D', () => {
  // Konstruierter Fall mit hohem Einkommen, 1 Kind, beide direkt 1800/1800
  const state = calc.normalizeState(baseState({ statusB: 'direct', bruttoA: 120000, bruttoB: 0, children: kids([['2020-06-15']]), kirchensteuer: 9 }));
  const v = { constellation: 'bothDirect', cA: 1800, cB: 1800, assignments: ['A'], broker: 'tradeRepublic' };
  const r = calc.evaluateVariant(state, v);
  const fy = r.firstYear;
  assert.equal(fy.Z, 540 + 540 + 300);
  assert.equal(fy.D, 3600 + 1380);
  assert.ok(fy.tax.E0 - fy.tax.E1 > fy.Z);
  approx(fy.tax.finalEst, fy.tax.E1 + fy.Z, 1e-9);
  approx(fy.tax.taxBenefit, fy.tax.taxWithout - fy.tax.taxWith, 1e-9);
  assert.ok(fy.tax.taxBenefit > fy.tax.refundEst);
});

// ---------- Optimierer & Presets ----------

test('Default (Hausfrau): Empfehlung A_direct_B_indirect 1800+120, Zulage 1315, TR; Minimal 300 → 750', () => {
  const a = calc.analyze(baseState());
  assert.equal(a.valid, true);
  const e = a.presets.empfehlung;
  assert.equal(e.variant.constellation, 'A_direct_B_indirect');
  assert.equal(e.variant.cA, 1800);
  assert.equal(e.variant.cB, 120);
  assert.equal(e.variant.broker, 'tradeRepublic');
  assert.equal(e.result.firstYear.zulagen, 1315);
  assert.equal(a.presets.optimaleZulage.key, e.key);
  assert.equal(a.presets.besteVerteilung.key, e.key);
  // State sync inkl. Kinderzuordnung
  assert.equal(a.state.constellation, 'A_direct_B_indirect');
  assert.equal(a.state.cA, 1800);
  assert.equal(a.state.cB, 120);
  assert.equal(a.state.selectedBroker, 'tradeRepublic');
  assert.equal(a.rows[0].key, e.key);
  assert.equal(a.rows[0].isTop, true);
  assert.equal(a.rows[0].isActive, true);

  const m = a.presets.minimal;
  assert.equal(m.variant.constellation, 'A_direct_only');
  assert.equal(m.variant.cA, 300);
  assert.equal(m.variant.cB, 0);
  assert.deepEqual(m.variant.assignments, ['A', 'A']);
  assert.equal(m.result.firstYear.zulagen, 750); // 150 Grund + 2 × 300 Kinder
  assert.equal(m.variant.broker, 'tradeRepublic');
});

test('Beide direkt: volle Förderung 1800/1800 (1680 Zulagen), Minimal 300, State-Sync', () => {
  const a = calc.analyze(baseState({ statusB: 'direct', bruttoB: 60000 }));
  const e = a.presets.empfehlung;
  assert.equal(e.variant.constellation, 'bothDirect');
  assert.equal(e.variant.cA, 1800);
  assert.equal(e.variant.cB, 1800);
  assert.equal(e.result.firstYear.zulagen, 1680);
  assert.equal(a.presets.optimaleZulage.key, e.key);
  assert.equal(a.presets.besteVerteilung.key, e.key);
  assert.equal(a.state.cA, 1800);
  assert.equal(a.state.cB, 1800);
  const m = a.presets.minimal;
  assert.equal(m.variant.constellation, 'A_direct_only');
  assert.equal(m.variant.cA, 300);
  assert.equal(m.result.firstYear.zulagen, 750);
});

test('Empfehlung: Budget unterhalb voller Förderung → bestes Netto-Endvermögen (Optimierer)', () => {
  const a = calc.analyze(baseState({ statusB: 'direct', bruttoB: 60000, savingsRate: 100 }));
  const budget = 1200;
  const e = a.presets.empfehlung;
  assert.ok(e.variant.cA + e.variant.cB <= budget + 1e-6);
  assert.equal(e.key, a.presets.besteVerteilung.key);
  let maxNet = -Infinity, maxSub = -Infinity;
  for (const row of a.rows) {
    if (row.result.netWealth > maxNet) maxNet = row.result.netWealth;
    if (row.result.subsidiesTotal > maxSub) maxSub = row.result.subsidiesTotal;
  }
  approx(e.result.netWealth, maxNet, 1e-6);
  approx(a.presets.optimaleZulage.result.subsidiesTotal, maxSub, 1e-6);
  // Tabellen-Sortierung, Ränge, eindeutige Schlüssel
  const seen = new Set();
  for (let i = 0; i < a.rows.length; i++) {
    const row = a.rows[i];
    assert.equal(row.rank, i + 1);
    assert.equal(seen.has(row.key), false);
    seen.add(row.key);
    if (i > 0) assert.ok(a.rows[i - 1].result.netWealth >= row.result.netWealth - 1e-6);
    assert.equal(row.isTop, i === 0);
    assert.ok(row.variant.cA + row.variant.cB <= budget + 1e-6, row.key);
  }
  assert.equal(a.rows.filter(r => r.isActive).length, 1);
});

test('Optimale Zulage bei kleinem Budget mit einem Elternteil unter 300 €', () => {
  // Budget 420 €/Jahr (35 €/Monat), beide direkt, 2 Kinder → max. 810 € Zulagen (z. B. 300 + 120, Kinder beim 300er)
  const a = calc.analyze(baseState({ statusB: 'direct', bruttoB: 60000, savingsRate: 35 }));
  const o = a.presets.optimaleZulage;
  assert.equal(o.variant.constellation, 'bothDirect');
  approx(o.result.firstYear.zulagen, 810, 1e-6);
  approx(o.variant.cA + o.variant.cB, 420, 1e-6);
  // Kinder müssen beim Elternteil mit dem höheren Beitrag (≥300) liegen
  const higher = o.variant.cA >= o.variant.cB ? 'A' : 'B';
  assert.deepEqual(o.variant.assignments, [higher, higher]);
  if (higher === 'A') assert.equal(o.result.firstYear.kinderA, 600);
  assert.ok(o.variant.cA < 300 || o.variant.cB < 300);
  // Gegenprobe: alle Kandidaten haben nicht mehr Zulagen
  let maxSub = -Infinity;
  for (const row of a.rows) if (row.result.subsidiesTotal > maxSub) maxSub = row.result.subsidiesTotal;
  approx(o.result.subsidiesTotal, maxSub, 1e-6);
});

test('Konstellation umgekehrt: B direkt, A mittelbar → B_direct_A_indirect 120 + 1800', () => {
  const a = calc.analyze(baseState({ statusA: 'indirect', statusB: 'direct', bruttoA: 0, bruttoB: 60000, constellation: 'B_direct_A_indirect', cA: 120, cB: 1800 }));
  const e = a.presets.empfehlung;
  assert.equal(e.variant.constellation, 'B_direct_A_indirect');
  assert.equal(e.variant.cA, 120);
  assert.equal(e.variant.cB, 1800);
  assert.equal(e.result.firstYear.zulagen, 1315);
  assert.equal(e.result.firstYear.grundA, 175);
  assert.equal(e.result.firstYear.grundB, 540);
  assert.equal(e.result.firstYear.kinderA + e.result.firstYear.kinderB, 600);
  assert.ok(e.result.endCapitalB > e.result.endCapitalA);
  // Minimal: B als direkt Berechtigter
  const m = a.presets.minimal;
  assert.equal(m.variant.constellation, 'B_direct_only');
  assert.equal(m.variant.cB, 300);
  assert.equal(m.variant.cA, 0);
  assert.deepEqual(m.variant.assignments, ['B', 'B']);
  assert.equal(m.result.firstYear.zulagen, 750);
  // Alle Zeilen nur machbare Konstellationen
  assert.ok(a.rows.every(r => ['B_direct_A_indirect', 'B_direct_only'].includes(r.variant.constellation)));
});

test('Nur ein direkt Berechtigter (A): Empfehlung 1800, Minimal 300, kein B-Vertrag', () => {
  const a = calc.analyze(baseState({ statusB: 'none', bruttoB: 0 }));
  const e = a.presets.empfehlung;
  assert.equal(e.variant.constellation, 'A_direct_only');
  assert.equal(e.variant.cA, 1800);
  assert.equal(e.variant.cB, 0);
  assert.deepEqual(e.variant.assignments, ['A', 'A']);
  assert.equal(e.result.firstYear.zulagen, 540 + 600);
  assert.equal(e.result.firstYear.grundB, 0);
  assert.equal(e.result.endCapitalB, 0);
  assert.equal(e.result.contractB, false);
  assert.equal(a.state.cA, 1800);
  assert.equal(a.state.cB, 0);
  assert.ok(a.rows.every(r => r.variant.constellation === 'A_direct_only'));
  assert.equal(a.presets.minimal.variant.cA, 300);
  assert.equal(a.presets.minimal.result.firstYear.zulagen, 750);
  // Auch bei Budget 1000 (<1800) bleibt Empfehlung = bestes Netto-Endvermögen
  const a2 = calc.analyze(baseState({ statusB: 'none', savingsRate: 1000 / 12 }));
  assert.equal(a2.presets.empfehlung.key, a2.presets.besteVerteilung.key);
  assert.ok(a2.presets.empfehlung.variant.cA <= 1000 + 1e-6);
});

test('Minimaler Invest: 120 € ohne Kind im 1. Jahr, 300 € mit Kind, Budget-Kappung, kein Kind', () => {
  // Kind erst 2030 geboren → 2027 nicht berechtigt → 120 €
  const aLate = calc.analyze(baseState({ children: kids([['2030-06-15', 'standard', 'A']]) }));
  const mLate = aLate.presets.minimal;
  assert.equal(mLate.variant.cA, 120);
  assert.equal(mLate.result.firstYear.zulagen, 60);
  assert.ok(mLate.result.subsidiesTotal > 32 * 60); // später Kindergeld-Jahre mit 120 €/Kind
  // Keine Kinder → 120 €
  const aNone = calc.analyze(baseState({ children: [] }));
  assert.equal(aNone.presets.minimal.variant.cA, 120);
  assert.equal(aNone.presets.minimal.result.firstYear.zulagen, 60);
  // Budget kleiner als 300 → Kappung
  const aSmall = calc.analyze(baseState({ savingsRate: 200 / 12 }));
  assert.equal(aSmall.presets.minimal.variant.cA, 200);
  assert.equal(aSmall.presets.minimal.result.firstYear.zulagen, 100 + 400);
  // Ausbildungskind 2027 berechtigt (Kind 2004) → 300 € auch ohne Standard-Kind
  const aAus = calc.analyze(baseState({ children: kids([['2004-06-15', 'ausbildung', 'A']]) }));
  assert.equal(aAus.presets.minimal.variant.cA, 300);
  // Behinderungskind 2027 berechtigt
  const aBeh = calc.analyze(baseState({ children: kids([['1995-01-01', 'behinderung', 'A']]) }));
  assert.equal(aBeh.presets.minimal.variant.cA, 300);
});

test('Budget 0 € und Budget oberhalb der Fördergrenze', () => {
  const a0 = calc.analyze(baseState({ savingsRate: 0 }));
  assert.equal(a0.valid, true);
  assert.equal(a0.presets.empfehlung.variant.cA, 0);
  assert.equal(a0.presets.empfehlung.variant.cB, 0);
  assert.equal(a0.presets.besteVerteilung.variant.cA, 0);
  assert.equal(a0.presets.minimal.variant.cA, 0);
  assert.equal(a0.presets.optimaleZulage.result.firstYear.zulagen, 0);
  assert.ok(a0.rows.length > 0);
  assert.equal(a0.active.result.netWealth, 0);
  const aBig = calc.analyze(baseState({ savingsRate: 1000 }));
  assert.equal(aBig.presets.empfehlung.variant.cA, 1800);
  assert.equal(aBig.presets.empfehlung.variant.cB, 120);
  assert.equal(aBig.presets.optimaleZulage.result.firstYear.zulagen, 1315);
  assert.ok(aBig.rows.every(r => r.variant.cA <= 1800 && r.variant.cB <= 1800));
});

test('Beitragskandidaten enthalten Breakpoints und Budget-Komplemente', () => {
  const c = calc.candidateContributions(1000);
  [0, 120, 300, 360, 640, 700, 880, 1000].forEach(v => assert.ok(c.includes(v), 'fehlt ' + v));
  assert.ok(c.every(v => v >= 0 && v <= 1800));
  assert.deepEqual(calc.candidateContributions(0), [0]);
  assert.deepEqual(calc.candidateContributions(3600), [0, 120, 300, 360, 1800]);
});

test('Optimierer wählt günstigsten Broker; ETF210 schließt Finanzen invest aus', () => {
  const s = baseState({ statusB: 'direct', bruttoB: 60000 });
  s.brokers = {
    tradeRepublic: { depotFee: 0, ter: 0, refundPct: 0, refundUntilYear: 0, orderFeeYear: 0 },
    scalable: { depotFee: 0.5, ter: 0.15, refundPct: 0, refundUntilYear: 0, orderFeeYear: 24 },
    finanzenInvest: { depotFee: 0.2, ter: 0.09, refundPct: 0, refundUntilYear: 0, orderFeeYear: 0 }
  };
  const a = calc.analyze(s);
  assert.equal(a.presets.empfehlung.variant.broker, 'tradeRepublic');
  assert.equal(a.presets.besteVerteilung.variant.broker, 'tradeRepublic');
  // Trade Republic teuer machen → Finanzen invest günstiger als Scalable
  s.brokers.tradeRepublic = { depotFee: 0.9, ter: 1.0, refundPct: 0, refundUntilYear: 0, orderFeeYear: 100 };
  const a2 = calc.analyze(s);
  assert.equal(a2.presets.empfehlung.variant.broker, 'finanzenInvest');
  // Mit ETF210: Finanzen invest weg, Trade Republic und Scalable gleich teuer (0,05 %), TR gewinnt über Reihenfolge
  const sEtf = baseState({ statusB: 'direct', bruttoB: 60000, useEtf210: true });
  sEtf.brokers = clone(data.brokers);
  const a3 = calc.analyze(sEtf);
  assert.equal(a3.presets.empfehlung.variant.broker, 'tradeRepublic');
  assert.ok(a3.rows.every(r => r.variant.broker !== 'finanzenInvest'));
  // Depotgebühr bei Scalable senken → Scalable günstiger im ETF210-Modus
  sEtf.brokers.scalable.depotFee = 0;
  sEtf.brokers.scalable.orderFeeYear = 0;
  sEtf.brokers.tradeRepublic = { depotFee: 0.2, ter: 0, refundPct: 0, refundUntilYear: 0, orderFeeYear: 0 };
  const a4 = calc.analyze(sEtf);
  assert.equal(a4.presets.empfehlung.variant.broker, 'scalable');
});

test('Manueller Modus: indirekte Normalisierung, Kinderzuordnung, nicht berechtigter Elternteil → 0', () => {
  const s = baseState({
    preset: 'manual', constellation: 'A_direct_B_indirect', cA: 1200, cB: 50,
    children: kids([['2020-06-15', 'standard', 'B'], ['2022-06-15', 'standard', 'B']]),
    selectedBroker: 'tradeRepublic'
  });
  const a = calc.analyze(s);
  assert.equal(a.active.variant.cB, 0); // 50 € < 120 € → mittelbar nicht aktiv
  assert.equal(a.active.result.firstYear.zulagen, 390); // nur A, Kinder bei B gehen leer aus
  assert.equal(a.active.result.firstYear.D, 1200 + 390);
  assert.equal(a.state.preset, 'manual');
  assert.equal(a.state.cB, 50); // Roheingabe bleibt

  const s2 = baseState(Object.assign({}, s, {
    cB: 500,
    children: kids([['2020-06-15', 'standard', 'A'], ['2022-06-15', 'standard', 'B']])
  }));
  const a2 = calc.analyze(s2);
  assert.equal(a2.active.variant.cB, 120); // mittelbar auf 120 € begrenzt
  assert.equal(a2.active.result.firstYear.zulagen, 390 + 175 + 300 + 300);
  assert.equal(a2.active.result.firstYear.D, 1200 + 120 + 390 + 175 + 600);
  assert.deepEqual(a2.active.variant.assignments, ['A', 'B']);
  assert.equal(a2.rows.filter(r => r.isActive).length, 1);
  assert.ok(a2.rows.some(r => r.key === a2.activeKey));

  // Einzel-Direkt manuell: Kind B zugeordnet → 0 Kinderzulage
  const a3 = calc.analyze(baseState({
    preset: 'manual', constellation: 'A_direct_only', cA: 1800, cB: 0,
    children: kids([['2020-06-15', 'standard', 'A'], ['2022-06-15', 'standard', 'B']]),
    selectedBroker: 'tradeRepublic'
  }));
  assert.equal(a3.active.result.firstYear.kinderA, 300);
  assert.equal(a3.active.result.firstYear.kinderB, 0);
  assert.equal(a3.active.result.firstYear.zulagen, 540 + 300);
  assert.deepEqual(a3.active.variant.assignments, ['A', 'B']);

  // Beide direkt manuell mit unterschiedlicher Zuordnung
  const a4 = calc.analyze(baseState({
    statusB: 'direct', bruttoB: 60000,
    preset: 'manual', constellation: 'bothDirect', cA: 1800, cB: 1800,
    children: kids([['2020-06-15', 'standard', 'A'], ['2022-06-15', 'standard', 'B']]),
    selectedBroker: 'tradeRepublic'
  }));
  assert.equal(a4.active.result.firstYear.kinderA, 300);
  assert.equal(a4.active.result.firstYear.kinderB, 300);
  assert.equal(a4.active.result.firstYear.zulagen, 1680);
});

test('Analyse übernimmt bei Presets die Kinderzuordnung in den Zustand', () => {
  const a = calc.analyze(baseState({
    preset: 'minimal',
    children: kids([['2020-06-15', 'standard', 'B'], ['2022-06-15', 'standard', 'B']])
  }));
  assert.equal(a.state.constellation, 'A_direct_only');
  assert.equal(a.state.cA, 300);
  assert.equal(a.state.cB, 0);
  assert.deepEqual(a.state.children.map(c => c.assign), ['A', 'A']);
  // Preset-Wechsel auf Empfehlung setzt wieder passende Zuordnung (beide Eltern gleich bei 1800/120)
  const a2 = calc.analyze(Object.assign({}, a.state, { preset: 'empfehlung' }));
  assert.equal(a2.state.constellation, 'A_direct_B_indirect');
  assert.equal(a2.state.cA, 1800);
  assert.equal(a2.state.cB, 120);
  assert.equal(a2.state.children.length, 2);
  assert.ok(a2.state.children.every(c => c.assign === 'A' || c.assign === 'B'));
  // B direkt / A mittelbar mit Minimal: Zuordnung an B
  const a3 = calc.analyze(baseState({ statusA: 'indirect', statusB: 'direct', preset: 'minimal' }));
  assert.equal(a3.state.constellation, 'B_direct_only');
  assert.deepEqual(a3.state.children.map(c => c.assign), ['B', 'B']);
});

test('Kinderzuordnung: volle Enumeration bis 3 Kinder, Extremfälle bei 6 Kindern, Performance', () => {
  const three = calc.analyze(baseState({
    statusB: 'direct', bruttoB: 60000, savingsRate: 40,
    children: kids([['2020-06-15', 'standard', 'A'], ['2021-06-15', 'standard', 'A'], ['2022-06-15', 'standard', 'A']])
  }));
  assert.equal(three.valid, true);
  // Patterns: 2^3 = 8 Zuordnungen für bothDirect/A_direct_only/B_direct_only
  const bothRows = three.rows.filter(r => r.variant.constellation === 'bothDirect' && r.variant.cA === 300 && r.variant.cB === 120 && r.variant.broker === 'tradeRepublic');
  assert.equal(bothRows.length, 8);
  const sixKids = [];
  for (let i = 0; i < 6; i++) sixKids.push({ birthDate: (2012 + i) + '-03-10', status: 'standard', assign: 'A' });
  const t0 = Date.now();
  const six = calc.analyze(baseState({ statusB: 'direct', bruttoB: 60000, savingsRate: 100, children: sixKids }));
  const elapsed = Date.now() - t0;
  assert.equal(six.valid, true);
  assert.ok(six.rows.length > 50);
  assert.ok(elapsed < 20000, 'Analyse mit 6 Kindern zu langsam: ' + elapsed + ' ms');
  // Auch bei 6 Kindern volle Enumeration aller 2^6 Zuordnungen je Beitragspaar
  const sample = six.rows.filter(r => r.variant.constellation === 'bothDirect' && r.variant.cA === 300 && r.variant.cB === 120);
  assert.ok(sample.length >= 64);
  assert.equal(new Set(sample.map(r => r.variant.assignments.join(''))).size, 64);
});

// ---------- Review-Fixes ----------

test('Vorsorgepauschale: AV wird anteilig bis 1.900 € angesetzt (nicht alles oder nichts)', () => {
  const opts = { zusatzbeitrag: 2.9, sachsen: false, kinderlos: false };
  const vp = calc.vorsorgepauschale(18000, opts);
  approx(vp.av, 234, 1e-9);
  approx(vp.avIncludedAmount, 55, 1e-9); // 1.900 - KV 1.521 - PV 324
  approx(vp.sum, 1674 + 1521 + 324 + 55, 1e-9);
  approx(calc.zvEFromBrutto(18000, opts), 13160, 1e-6);
});

test('Zulagen/Abzug nutzen data.deduction statt hartkodierter Werte', () => {
  const custom = clone(data);
  custom.deduction.childZulage = 500;
  custom.deduction.indirectBaseZulage = 200;
  assert.equal(calc.kinderzulageDirect(1800, 1, custom), 500);
  const z = calc.computeZulagen({ constellation: 'A_direct_B_indirect', cA: 1800, cB: 120, ageA: 35, ageB: 35, children: kids([['2020-06-15']]), assignments: ['A'], year: 2027 }, custom);
  assert.equal(z.kA, 500);
  assert.equal(z.gB, 200);
  const r = calc.evaluateVariant(baseState(), { constellation: 'A_direct_B_indirect', cA: 1800, cB: 120, assignments: ['A', 'A'], broker: 'tradeRepublic' }, { data: custom });
  assert.equal(r.firstYear.kinderA, 1000);
});

test('Geförderte Beiträge: unter 120 € weder Zulage noch Sonderausgabenabzug noch Optimierer-Kandidat', () => {
  const ded = data.deduction;
  const z = calc.computeZulagen({ constellation: 'A_direct_only', cA: 119, cB: 0, ageA: 35, children: [], year: 2027 });
  assert.equal(z.zTotal, 0);
  assert.equal(calc.sonderausgabenabzug({ constellation: 'A_direct_only', cA: 119, cB: 0 }, z), 0);
  assert.equal(calc.normalizeVariant({ constellation: 'A_direct_only', cA: 60, cB: 0 }, baseState()).cA, 0);
  assert.ok(calc.candidateContributions(60).every(c => c === 0 || c >= ded.minContribution));
  const a = calc.analyze(baseState({ savingsRate: 5 }));
  assert.ok(a.rows.every(r => (r.variant.cA === 0 || r.variant.cA >= ded.minContribution) && (r.variant.cB === 0 || r.variant.cB >= ded.minContribution)));
  assert.equal(a.active.variant.cA, 0);
  assert.equal(a.active.variant.cB, 0);
  assert.equal(a.active.result.netWealth, 0); // nur AVD berechnet
});

test('Kinderlose PV-Zuschlag gilt nur in Jahren vor der Geburt eines späteren Kindes', () => {
  const future = calc.normalizeState(baseState({ children: kids([['2030-06-15', 'standard', 'A']]) }));
  const none = calc.normalizeState(baseState({ children: [] }));
  const existing = calc.normalizeState(baseState());
  assert.equal(calc.householdZvE(future).zvEA, 46464);
  assert.equal(calc.householdZvE(none).zvEA, 46464);
  assert.equal(calc.householdZvE(existing).zvEA, 47004);
  const v = { constellation: 'A_direct_B_indirect', cA: 1800, cB: 120, assignments: ['A'], broker: 'tradeRepublic' };
  const rFuture = calc.evaluateVariant(future, v);
  const rNone = calc.evaluateVariant(none, v);
  assert.equal(rFuture.zvEA, 46464);
  assert.equal(rFuture.firstYear.tax.E0, rNone.firstYear.tax.E0);
});

test('Nur AVD: kein ETF-Rest im Netto-Endvermögen; Depotwerte A/B getrennt in Varianten', () => {
  const r = calc.evaluateVariant(calc.normalizeState(baseState()), {
    constellation: 'A_direct_B_indirect', cA: 1800, cB: 120, assignments: ['A', 'A'], broker: 'tradeRepublic'
  });
  assert.equal('etfRestContributions' in r, false);
  assert.equal('etfRestValue' in r, false);
  assert.equal('etfRestNet' in r, false);
  approx(r.netWealth, r.payoutNet + r.terminalNet + r.refundPotAfterTax, 1e-6);
  assert.ok(r.endCapitalA > 0 && r.endCapitalB > 0);
  const app = fs.readFileSync(path.join(__dirname, '..', 'js', 'app.js'), 'utf8');
  assert.ok(app.includes('Depotwert A') && app.includes('Depotwert B'));
  assert.ok(app.includes('r.endCapitalA') && app.includes('r.endCapitalB'));
  assert.ok(!app.includes('Rest ETF'));
});

test('Leere/ungültige Pflichtzahlen werden validiert statt still auf Defaults abgebildet', () => {
  const e = calc.validateRaw(baseState({ ageA: NaN, savingsRate: '' }));
  assert.ok(e.some(x => x.includes('Alter A')));
  assert.ok(e.some(x => x.includes('Sparrate')));
  const kidsBroken = calc.normalizeChildren([{ birthDate: '', status: 'standard', assign: 'A' }]);
  assert.equal(kidsBroken[0].birthDate, '');
  const z = calc.computeZulagen({ constellation: 'A_direct_only', cA: 300, cB: 0, ageA: 35, children: kidsBroken, assignments: ['A'], year: 2027 });
  assert.equal(z.kA, 0);
});

// ---------- URL-Zustand ----------

test('URL-Zustand: serializeQuery / parseQuery Roundtrip inkl. Kinder und Statusse', () => {
  const s = calc.normalizeState(baseState({
    ageA: 40, ageB: 38, retirementAgeA: 68, retirementAgeB: 66,
    statusA: 'direct', statusB: 'direct',
    children: kids([['2018-03-01', 'standard', 'B'], ['2021-11-11', 'ausbildung', 'A'], ['2015-01-01', 'behinderung', 'B']]),
    bruttoA: 75000, bruttoB: 42000, zusatzbeitrag: 3.4, kirchensteuer: 9, sachsen: true,
    savingsRate: 250.5, useEtf210: true,
    dynamic: 2, returnRate: 5.5, inflation: 2.5, retirementOtherFactor: 65,
    lumpSum30: true, payoutForm: 'leibrente', leibrenteRate: 4.5, leibrenteUntilAge: 92,
    selectedBroker: 'scalable', constellation: 'bothDirect', cA: 900, cB: 120, preset: 'manual'
  }));
  const qs = calc.serializeQuery(s);
  assert.ok(!qs.startsWith('?'));
  assert.ok(qs.includes('kids='));
  assert.ok(qs.includes('spar='));
  assert.ok(!qs.includes('budget='));
  assert.ok(!qs.includes('etf='));
  const parsed = calc.parseQuery('?' + qs);
  const round = calc.normalizeState(Object.assign(clone(data.defaults), parsed));
  ['ageA', 'ageB', 'retirementAgeA', 'retirementAgeB', 'statusA', 'statusB', 'bruttoA', 'bruttoB',
    'zusatzbeitrag', 'kirchensteuer', 'sachsen', 'savingsRate', 'useEtf210',
    'dynamic', 'returnRate', 'inflation', 'retirementOtherFactor', 'lumpSum30', 'payoutForm',
    'leibrenteRate', 'leibrenteUntilAge', 'selectedBroker', 'constellation', 'cA', 'cB', 'preset'].forEach(k => {
    assert.deepEqual(round[k], s[k], 'Feld ' + k);
  });
  assert.deepEqual(round.children, s.children);
  // Alte Links mit etf/budget werden auf die Sparrate abgebildet
  assert.equal(calc.parseQuery('?etf=1800&budget=300').savingsRate, 1800);
  assert.equal(calc.parseQuery('?budget=300').savingsRate, 300);
  assert.equal(calc.parseQuery('?spar=1200&etf=1800&budget=300').savingsRate, 1200);
  // Keine Kinder: kids= bleibt erhalten und wird als leere Liste geparst
  const s0 = calc.normalizeState(baseState({ children: [] }));
  const parsed0 = calc.parseQuery('?' + calc.serializeQuery(s0));
  assert.deepEqual(parsed0.children, []);
  // Unbekannte/ungültige Parameter werden ignoriert
  assert.deepEqual(calc.parseQuery(''), {});
  assert.deepEqual(calc.parseQuery('?foo=bar&age=xyz'), {});
  const p2 = calc.parseQuery('age=40&retAge=68&lump=1&etf210=true&kids=2020-06-15|standard|A;2022-06-15|suchend|B');
  assert.equal(p2.ageA, undefined);
  assert.equal(p2.lumpSum30, true);
  assert.equal(p2.useEtf210, true);
  assert.equal(p2.children.length, 2);
  assert.equal(p2.children[1].status, 'suchend');
  assert.equal(p2.children[1].assign, 'B');
});

test('URL-geladener Zustand mit Preset überschreibt manuelle Felder mit Empfehlung', () => {
  const fromUrl = calc.parseQuery('?spar=100&cA=120&cB=120&constellation=bothDirect&preset=empfehlung&statusA=direct&statusB=indirect');
  const a = calc.analyze(Object.assign(clone(data.defaults), fromUrl));
  assert.equal(a.state.preset, 'empfehlung');
  assert.equal(a.state.savingsRate, 100);
  assert.equal(a.state.constellation, 'A_direct_B_indirect');
  assert.equal(a.active.result.firstYear.zulagen, 1135);
  assert.ok(a.active.variant.cA + a.active.variant.cB <= 1200 + 1e-6);
});

test('Default-Analyse ist die beste Verteilung (höchstes Netto-Endvermögen im Budget)', () => {
  // Default: A direkt 60.000 €, B mittelbar 0 €, Sparrate 2.500 €/Monat → Budget 30.000 €/Jahr
  const a = calc.analyze(baseState());
  assert.equal(a.valid, true);
  assert.equal(a.state.preset, 'besteVerteilung');
  assert.equal(a.activeKey, a.presets.besteVerteilung.key);
  assert.equal(a.rows[0].key, a.activeKey);
  assert.equal(a.rows[0].isTop, true);
  assert.equal(a.rows[0].isActive, true);
  assert.equal(a.active.variant.constellation, 'A_direct_B_indirect');
  assert.equal(a.active.variant.cA, 1800);
  assert.equal(a.active.variant.cB, 120);
  assert.equal(a.active.variant.broker, 'tradeRepublic');
  // Budget = Sparrate × 12; kleine Sparrate begrenzt die Beiträge
  const aSmall = calc.analyze(baseState({ savingsRate: 100 }));
  assert.ok(aSmall.active.variant.cA + aSmall.active.variant.cB <= 1200 + 1e-6);
  assert.equal(aSmall.activeKey, aSmall.presets.besteVerteilung.key);
  // Beide direkt mit Default-Sparrate → 1800/1800
  const aBoth = calc.analyze(baseState({ statusB: 'direct', bruttoB: 60000 }));
  assert.equal(aBoth.active.variant.constellation, 'bothDirect');
  assert.equal(aBoth.active.variant.cA, 1800);
  assert.equal(aBoth.active.variant.cB, 1800);
  // Sparrate oberhalb Fördergrenze ändert nichts an der Kappung
  const aHuge = calc.analyze(baseState({ savingsRate: 10000 }));
  assert.equal(aHuge.active.variant.cA, 1800);
  assert.equal(aHuge.active.variant.cB, 120);
});

test('Index.html: vereinfachte Oberfläche ohne Preset-/Manuell-Bedienung, mit Klappbereichen', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const ids = Array.from(html.matchAll(/id="([^"]+)"/g)).map(m => m[1]);
  assert.ok(!ids.some(id => /steuerklasse/i.test(id)), 'kein Steuerklassen-Input');
  assert.ok(ids.includes('kirchensteuer'));
  assert.ok(ids.includes('savingsRate'), 'ein Sparraten-Feld');
  assert.ok(!ids.includes('monthlyBudget'));
  assert.ok(!ids.includes('etfMonthly'));
  assert.ok(!ids.includes('constellation'));
  assert.ok(!ids.includes('cA'));
  assert.ok(!ids.includes('cB'));
  assert.ok(!ids.includes('selectedBroker'));
  assert.ok(!ids.includes('childrenA'));
  assert.ok(/src="js\/data\.js(\?[^"]*)?"/.test(html));
  assert.ok(/src="js\/calc\.js(\?[^"]*)?"/.test(html));
  assert.ok(/src="js\/app\.js(\?[^"]*)?"/.test(html));
  assert.ok(html.includes('ETF210'));
  assert.ok(html.includes('childrenList'));
  assert.ok(!html.includes('data-preset'), 'keine Preset-Buttons');
  assert.ok(!html.includes('Manuelle Auswahl'), 'kein Manuell-Panel');
  assert.ok(!html.includes('Aktiver Modus'), 'kein Modus-Badge');
  assert.ok((html.match(/<details/g) || []).length >= 5, 'Klappbereiche für Fortgeschrittenes/Details');
  assert.ok(html.includes('Annahmen &amp; Steuern (Standardwerte)'));
  assert.ok(html.includes('Broker-Konditionen (editierbar)'));
  assert.ok(html.includes('Details: Verlauf &amp; Varianten'));
  assert.ok(html.includes('Auszahlungsplan'));
  assert.ok(html.includes('Kostenaufschlüsselung'));
  assert.ok(!html.includes('id="children"'), 'altes Kinderzahl-Input entfernt');
  assert.ok(!html.includes('id="age"'), 'altes Einzelalter entfernt');
  const app = fs.readFileSync(path.join(__dirname, '..', 'js', 'app.js'), 'utf8');
  assert.ok(app.includes('Eingezahlt gesamt') && app.includes('Erwarteter Gewinn') && app.includes('Zulagen gesamt'));
  assert.ok(app.includes('Eingezahlt:') && app.includes('Erwarteter Gewinn ('));
});
