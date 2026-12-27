/* Zentrale Daten und Annahmen (Stand 27.12.2026, Rechtsstand ab 01.01.2027).
 * UMD: Node (module.exports) und Browser (window.AVDData). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.AVDData = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var FIRST_YEAR = 2027;

  return {
    stand: '27.12.2026',
    rechtsstand: 'Beitragsjahr 2027',
    firstYear: FIRST_YEAR,

    // § 32a EStG, Tarif 2026 (2027 am 27.12.2026 noch nicht beschlossen)
    tax: {
      year: 2026,
      tariff: {
        grundfreibetrag: 12348,
        z2End: 17799,
        z3End: 69878,
        z4End: 277825,
        z2: { a: 914.51, b: 1400 },
        z3: { a: 173.10, b: 2397, c: 1034.87 },
        z4: { rate: 0.42, offset: 11135.63 },
        z5: { rate: 0.45, offset: 19470.38 }
      },
      soli: {
        rate: 0.055,
        milderung: 0.119,
        freigrenzeSingle: 20350,
        freigrenzeSplitting: 40700
      },
      kistRates: [0, 8, 9],
      // Brutto -> zvE (Lohnsteuer-Näherung, KiSt nicht als Sonderausgabe)
      werbungskosten: 1230,
      sonderausgaben: 36, // je Ehegatte (zusammen 72)
      vorsorge: {
        rvRate: 0.093,
        rvBbg: 106200,
        kvRate: 0.07,
        kvZusatzTeil: 0.5, // 0,5 * Zusatzbeitragssatz
        kvBbg: 76500,
        pvRate: 0.018,
        pvSachsenRate: 0.023,
        pvKinderlosRate: 0.009,
        pvBbg: 76500,
        avRate: 0.013,
        avBbg: 106200,
        avLimit: 1900
      },
      wkPauschbetragPayout: 102,
      // Abgeltungsteuer auf Erträge des Steuererstattungstopfs: 26,375 % * (1 - 30 % Teilfreistellung)
      capitalGainsTax: 0.26375 * 0.7 // 0,184625
    },

    deduction: {
      minContribution: 120,
      maxContribution: 1800,
      indirectMaxContribution: 120,
      directBaseZulage: 540,
      directMatchThreshold: 360,
      directMatchRate: 0.5,
      directMatchRateAbove: 0.25,
      indirectBaseZulage: 175,
      childZulage: 300,
      entryBonus: 200,
      entryBonusAge: 25,
      indirectRoomExtra: 120
    },

    payout: {
      planEndAge: 85,
      lumpSumShare: 0.3,
      allocationNote: 'Standardaufteilung 70 % Aktien / 30 % Anleihen; gesetzlicher Glidepath max. 50 % Aktien 5 J. und max. 30 % 2 J. vor Auszahlungsbeginn.'
    },

    // Kindergeld-Grenzen: eligible solange Alter am Monatsersten < limit; Behinderung unbegrenzt
    childStatuses: [
      { key: 'standard', label: 'Standard (bis 18)', limit: 18 },
      { key: 'suchend', label: '18–21 arbeitssuchend', limit: 21 },
      { key: 'ausbildung', label: '18–25 Ausbildung/Studium', limit: 25 },
      { key: 'behinderung', label: 'Behinderung (unbegrenzt)', limit: Infinity }
    ],

    statuses: [
      { key: 'direct', label: 'Direkt förderberechtigt' },
      { key: 'indirect', label: 'Mittelbar förderberechtigt' },
      { key: 'none', label: 'Nicht förderberechtigt' }
    ],

    etf210: {
      name: 'Amundi Prime Global UCITS ETF Acc (ETF210)',
      isin: 'IE0009DRDY20',
      ter: 0.05,
      sri: 4,
      availableBrokers: ['tradeRepublic', 'scalable'],
      productNote: 'ETF210 (Amundi Prime Global UCITS ETF Acc, ISIN IE0009DRDY20): 0,05 % TER, SRI 4, nicht TER-befreit; im AVD nur bei Trade Republic/Scalable im Selbstentscheider wählbar, Finanzen invest nicht verfügbar. Bestehende ETF210-Anteile können nicht ins AVD übertragen werden.'
    },

    // Anbieterkonditionen (Ankündigungen vor Marktstart, editierbar)
    brokers: {
      tradeRepublic: {
        name: 'Trade Republic',
        status: 'angekündigt',
        depotFee: 0,
        ter: 0,
        refundPct: 0,
        refundUntilYear: 0,
        orderFeeYear: 0,
        productNote: 'Ausgewählte ETFs (iShares/Xtrackers/Vanguard) 0 % Produktkosten, Dauer offen; Standard-ETFs nicht offiziell bestätigt. ETF210 im Selbstentscheider wählbar zu 0,05 % TER (nicht TER-befreit).',
        notes: 'Standard-/Selbstentscheiderdepot 0 €; ausgewählte ETFs (iShares/DWS/Vanguard) ohne Produktkosten, Dauer offen; Einzelorder 1 €, Vermögensverwaltung 0,30 % p.a./Garantie 0,60 % p.a. nicht angesetzt.'
      },
      scalable: {
        name: 'Scalable Capital',
        status: 'angekündigt',
        depotFee: 0,
        ter: 0.15,
        refundPct: 100,
        refundUntilYear: 2027,
        orderFeeYear: 0,
        productNote: 'Standard: Scalable MSCI AC World + Scalable EUR Fixed Income, je 0,15 % TER; 0 % TER bis 31.12.2027, danach 0,15 %. ETF210 im Selbstentscheider 0,05 % TER, nicht auf Rentenbonus-Liste.',
        notes: '0 € Depot/Sparpläne; 0 % TER zugesagt mind. bis 31.12.2027 (Standard: Scalable MSCI AC World + Scalable EUR Fixed Income, je 0,15 % TER); danach Annahme 0,15 % p.a. TER; ETF210 im Selbstentscheider 0,05 % TER, nicht auf Rentenbonus-Liste.'
      },
      finanzenInvest: {
        name: 'Finanzen invest (früher finanzen.net ZERO)',
        status: 'angekündigt',
        depotFee: 0,
        ter: 0.09,
        refundPct: 100,
        refundUntilYear: 2030,
        orderFeeYear: 0,
        productNote: 'Welt Start: Xtrackers MSCI AC World 1C + Xtrackers II EUR Corporate Bond 1C (je 0,09 % TER; 0 % bis 31.12.2030 bei aktivem Sparplan); keine freie Auswahl zum Start (Flex erst im Laufe 2027); ETF210 nicht verfügbar.',
        notes: 'Welt Start: Xtrackers MSCI AC World 1C + Xtrackers II EUR Corporate Bond 1C je 0,09 % TER; 100 % TER-Erstattung bis 31.12.2030 bei aktivem Sparplan; ab 2031 zusätzlich ≥ 12 Trades/Jahr im Brokeragedepot (nicht modelliert); Riester-Übertrag ohne Fremdkostenerstattung.'
      }
    },

    defaults: {
      ageA: 35,
      ageB: 35,
      retirementAgeA: 67,
      retirementAgeB: 67,
      statusA: 'direct',
      statusB: 'indirect',
      children: [
        { birthDate: '2020-06-15', status: 'standard', assign: 'A' },
        { birthDate: '2022-06-15', status: 'standard', assign: 'A' }
      ],
      bruttoA: 60000,
      bruttoB: 0,
      zusatzbeitrag: 2.9,
      kirchensteuer: 0,
      sachsen: false,
      savingsRate: 2500, // Sparrate gesamt €/Monat: Budget für Optimierer (×12) und Rest-ETF-Basis
      etfName: 'Amundi Prime Global UCITS ETF Acc (ETF210)',
      useEtf210: false,
      dynamic: 0,
      returnRate: 6,
      inflation: 2,
      retirementOtherFactor: 70,
      lumpSum30: false,
      payoutForm: 'auszahlplan',
      leibrenteRate: 5,
      leibrenteUntilAge: 95,
      selectedBroker: 'tradeRepublic',
      constellation: 'A_direct_B_indirect',
      cA: 1800,
      cB: 120,
      preset: 'besteVerteilung'
    },

    presets: [
      { key: 'empfehlung', label: 'Empfehlung' },
      { key: 'optimaleZulage', label: 'Optimale Zulage' },
      { key: 'minimal', label: 'Minimaler Invest' },
      { key: 'besteVerteilung', label: 'Beste Verteilung' }
    ],

    constellations: [
      { key: 'bothDirect', label: 'Beide direkt berechtigt', short: 'Beide direkt' },
      { key: 'A_direct_B_indirect', label: 'A direkt, B mittelbar berechtigt', short: 'A direkt / B mittelbar' },
      { key: 'B_direct_A_indirect', label: 'B direkt, A mittelbar berechtigt', short: 'B direkt / A mittelbar' },
      { key: 'A_direct_only', label: 'Nur A: Direktvertrag, B ohne Vertrag', short: 'Nur A (Direktvertrag)' },
      { key: 'B_direct_only', label: 'Nur B: Direktvertrag, A ohne Vertrag', short: 'Nur B (Direktvertrag)' }
    ]
  };
});
