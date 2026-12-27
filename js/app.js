/* UI, Zustand, Rendering. Klassisches Skript (kein Modul), nutzt AVDData und AVDCalc.
 * Vereinfachte Oberfläche: Eingaben -> automatisch bestes Modell (höchstes Netto-Endvermögen). */
(function () {
  'use strict';

  var data = window.AVDData;
  var calc = window.AVDCalc;
  var STORAGE_KEY = 'avd-rechner-state-v4';
  var TABLE_LIMIT = 100;

  var BROKER_SHORT = {
    tradeRepublic: 'Trade Republic',
    scalable: 'Scalable Capital',
    finanzenInvest: 'Finanzen invest'
  };
  var CONSTELLATION_SHORT = {};
  data.constellations.forEach(function (c) { CONSTELLATION_SHORT[c.key] = c.short; });
  var CHILD_STATUS_LABEL = {};
  data.childStatuses.forEach(function (s) { CHILD_STATUS_LABEL[s.key] = s.label; });
  var ROLE_LABEL = {
    direct: 'Direkt berechtigt',
    indirect: 'Mittelbar berechtigt (120 €)',
    none: 'Kein Vertrag'
  };
  var ROLE_LABEL_SHORT = {
    direct: 'Direkt berechtigt',
    indirect: 'Mittelbar (120 €)',
    none: 'Kein Vertrag'
  };

  var eur0 = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 });
  var eur2 = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  var eurFlex = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 });
  var num0 = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 });
  var num1 = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }
  function fmtEur(x, digits) {
    var v = Number.isFinite(x) ? x : 0;
    if (digits === 2) return eur2.format(v) + ' €';
    return eur0.format(v) + ' €';
  }
  function fmtEurFlex(x) {
    var v = Number.isFinite(x) ? x : 0;
    return eurFlex.format(v) + ' €';
  }
  function fmtPct(x, digits) {
    var v = Number.isFinite(x) ? x : 0;
    return (digits === 0 ? num0.format(v) : num1.format(v)) + ' %';
  }
  function compactEur(v) {
    if (v >= 1e6) return (v / 1e6).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' Mio. €';
    if (v >= 1000) return Math.round(v / 1000).toLocaleString('de-DE') + ' T€';
    return Math.round(v).toLocaleString('de-DE') + ' €';
  }
  function formatDateDE(iso) {
    var p = String(iso || '').split('-');
    if (p.length !== 3) return iso || '';
    return p[2] + '.' + p[1] + '.' + p[0];
  }
  function brokerName(key) {
    return (data.brokers[key] && data.brokers[key].name) || key;
  }
  function brokerShort(key) {
    return BROKER_SHORT[key] || brokerName(key);
  }
  function productNoteFor(brokerKey) {
    if (state.useEtf210) return data.etf210.productNote;
    return (data.brokers[brokerKey] && data.brokers[brokerKey].productNote) || '';
  }
  function inputNum(v) {
    if (!Number.isFinite(v)) return '';
    return String(Number(v.toFixed(4)));
  }

  // ---------- Zustand laden / speichern ----------

  function loadState() {
    var fromUrl = {};
    var stored = {};
    try { fromUrl = calc.parseQuery(window.location.search); } catch (e) { fromUrl = {}; }
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) stored = JSON.parse(raw) || {};
    } catch (e) { stored = {}; }
    var merged = Object.assign({}, data.defaults, stored, fromUrl);
    var s = calc.normalizeState(merged);
    s.preset = 'besteVerteilung';
    return s;
  }

  function saveState() {
    try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) { /* z. B. privater Modus */ }
    try {
      var qs = calc.serializeQuery(state);
      var url = window.location.pathname + (qs ? '?' + qs : '') + window.location.hash;
      window.history.replaceState(null, '', url);
    } catch (e) { /* file:// kann replaceState einschränken */ }
  }

  var state = loadState();
  var lastAnalysis = null;
  var showAllRows = false;
  var pendingTimer = null;

  // ---------- Felddefinitionen (nur sichtbare/benötigte Eingaben) ----------

  var FIELD_MAP = [
    { id: 'ageA', key: 'ageA', kind: 'number' },
    { id: 'ageB', key: 'ageB', kind: 'number' },
    { id: 'bruttoA', key: 'bruttoA', kind: 'number' },
    { id: 'bruttoB', key: 'bruttoB', kind: 'number' },
    { id: 'statusA', key: 'statusA', kind: 'select' },
    { id: 'statusB', key: 'statusB', kind: 'select' },
    { id: 'savingsRate', key: 'savingsRate', kind: 'number' },
    { id: 'retirementAgeA', key: 'retirementAgeA', kind: 'number' },
    { id: 'retirementAgeB', key: 'retirementAgeB', kind: 'number' },
    { id: 'zusatzbeitrag', key: 'zusatzbeitrag', kind: 'number' },
    { id: 'kirchensteuer', key: 'kirchensteuer', kind: 'selectNumber' },
    { id: 'sachsen', key: 'sachsen', kind: 'checkbox' },
    { id: 'dynamic', key: 'dynamic', kind: 'number' },
    { id: 'returnRate', key: 'returnRate', kind: 'number' },
    { id: 'inflation', key: 'inflation', kind: 'number' },
    { id: 'retirementOtherFactor', key: 'retirementOtherFactor', kind: 'number' },
    { id: 'payoutForm', key: 'payoutForm', kind: 'select' },
    { id: 'leibrenteRate', key: 'leibrenteRate', kind: 'number' },
    { id: 'leibrenteUntilAge', key: 'leibrenteUntilAge', kind: 'number' },
    { id: 'lumpSum30', key: 'lumpSum30', kind: 'checkbox' },
    { id: 'useEtf210', key: 'useEtf210', kind: 'checkbox' }
  ];

  var BROKER_FIELDS = [
    { field: 'depotFee', label: 'Depot % p.a.', step: '0.01' },
    { field: 'ter', label: 'TER % p.a.', step: '0.01' },
    { field: 'orderFeeYear', label: 'Order €/Jahr/Vertrag', step: '1' }
  ];

  // ---------- Broker-Tabelle ----------

  function buildBrokerTable() {
    var html = calc.BROKER_KEYS.map(function (key) {
      var b = data.brokers[key];
      var inputs = BROKER_FIELDS.map(function (f) {
        return '<label class="broker-field">' + esc(f.label) +
          '<input type="number" min="0" step="' + f.step + '" inputmode="decimal" data-broker="' + key + '" data-field="' + f.field + '"></label>';
      }).join('');
      return '<div class="broker-card" data-broker-card="' + key + '">' +
        '<div class="broker-head"><strong>' + esc(b.name) + '</strong><span class="pill pill-small">' + esc(b.status) + ' · Stand ' + esc(data.stand) + '</span></div>' +
        '<div class="broker-grid">' + inputs + '</div>' +
        '<p class="broker-notes">' + esc(b.notes) + '</p>' +
        '<p class="broker-notes"><strong>Produkt:</strong> ' + esc(b.productNote) + '</p>' +
        '</div>';
    }).join('');
    $('brokerTable').innerHTML = html;

    function onBrokerEvent(ev, isCommit) {
      var el = ev.target;
      if (!el.matches || !el.matches('input[data-broker]')) return;
      var bKey = el.getAttribute('data-broker');
      var field = el.getAttribute('data-field');
      var val = el.value === '' ? NaN : Number(el.value);
      state.brokers[bKey][field] = Number.isFinite(val) ? val : 0;
      if (isCommit) immediateUpdate({ skipActive: false });
      else scheduleUpdate({ skipActive: true });
    }
    $('brokerTable').addEventListener('input', function (ev) { onBrokerEvent(ev, false); });
    $('brokerTable').addEventListener('change', function (ev) { onBrokerEvent(ev, true); });
  }

  function syncBrokerInputs(skipActive) {
    var inputs = $('brokerTable').querySelectorAll('input[data-broker]');
    for (var i = 0; i < inputs.length; i++) {
      var el = inputs[i];
      if (skipActive && el === document.activeElement) continue;
      var bKey = el.getAttribute('data-broker');
      var field = el.getAttribute('data-field');
      el.value = inputNum(state.brokers[bKey][field]);
    }
    var cards = $('brokerTable').querySelectorAll('[data-broker-card]');
    for (var c = 0; c < cards.length; c++) {
      var key = cards[c].getAttribute('data-broker-card');
      cards[c].classList.toggle('broker-unavailable', state.useEtf210 && data.etf210.availableBrokers.indexOf(key) < 0);
    }
  }

  // ---------- Kinder (kompakt: Datum + Kindergeld-Status; Zuordnung optimiert der Rechner) ----------

  function childRowHtml(ch, i) {
    var statusOptions = data.childStatuses.map(function (s) {
      return '<option value="' + esc(s.key) + '">' + esc(s.label) + '</option>';
    }).join('');
    return '<div class="child-row" data-index="' + i + '">' +
      '<div class="child-head"><strong>Kind ' + (i + 1) + '</strong>' +
      '<button type="button" class="btn-icon" data-child-action="remove" data-index="' + i + '" aria-label="Kind ' + (i + 1) + ' entfernen" title="Entfernen">×</button></div>' +
      '<div class="child-grid">' +
      '<label>Geburtsdatum<input type="date" data-child-field="birthDate" data-index="' + i + '" value="' + esc(ch.birthDate) + '"></label>' +
      '<label>Kindergeld-Status<select data-child-field="status" data-index="' + i + '">' + statusOptions + '</select></label>' +
      '</div></div>';
  }

  function renderChildren(skipActive) {
    var list = $('childrenList');
    var rows = list.querySelectorAll('.child-row');
    if (state.children.length === 0) {
      if (!list.querySelector('.children-empty')) {
        list.innerHTML = '<p class="hint children-empty">Keine Kinder eingetragen.</p>';
      }
    } else {
      if (list.querySelector('.children-empty') || rows.length !== state.children.length) {
        list.innerHTML = state.children.map(childRowHtml).join('');
      } else {
        for (var r = 0; r < rows.length; r++) {
          var head = rows[r].querySelector('.child-head strong');
          if (head) head.textContent = 'Kind ' + (r + 1);
        }
      }
      var currentRows = list.querySelectorAll('.child-row');
      state.children.forEach(function (ch, i) {
        var row = currentRows[i];
        if (!row) return;
        var dateEl = row.querySelector('[data-child-field="birthDate"]');
        var statusEl = row.querySelector('[data-child-field="status"]');
        if (!(skipActive && dateEl === document.activeElement)) dateEl.value = ch.birthDate;
        if (!(skipActive && statusEl === document.activeElement)) statusEl.value = ch.status;
      });
    }
    $('addChild').disabled = state.children.length >= 6;
  }

  function syncVisibility() {
    var leib = state.payoutForm === 'leibrente';
    $('fieldLeibrenteRate').hidden = !leib;
    $('fieldLeibrenteUntilAge').hidden = !leib;
    $('fieldLumpSum').hidden = leib;
  }

  function syncInputs(skipActive) {
    FIELD_MAP.forEach(function (def) {
      var el = $(def.id);
      if (!el) return;
      if (skipActive && el === document.activeElement) return;
      var val = state[def.key];
      if (def.kind === 'checkbox') el.checked = !!val;
      else if (def.kind === 'select' || def.kind === 'selectNumber') el.value = String(val);
      else if (def.kind === 'text') el.value = String(val);
      else el.value = inputNum(Number(val));
    });
    renderChildren(skipActive);
    syncVisibility();
    syncBrokerInputs(skipActive);
    $('brokerModeNote').textContent = state.useEtf210
      ? 'ETF210-Modus aktiv: Produktkosten 0,05 % TER für Trade Republic/Scalable-Selbstentscheider (Broker-TER wird ignoriert); Finanzen invest nicht verfügbar und aus dem Vergleich ausgeschlossen.'
      : 'ETF210-Modus aus: Es gelten die editierbaren Broker-Konditionen (regulärer TER, ohne befristete Erstattungsaktionen) unten.';
  }

  // ---------- Ereignisse ----------

  function scheduleUpdate(opts) {
    if (pendingTimer) clearTimeout(pendingTimer);
    pendingTimer = setTimeout(function () {
      pendingTimer = null;
      update(opts);
    }, 70);
  }

  function immediateUpdate(opts) {
    if (pendingTimer) { clearTimeout(pendingTimer); pendingTimer = null; }
    update(opts || { skipActive: false });
  }

  function onFieldEvent(def, isCommit) {
    var el = $(def.id);
    var val;
    if (def.kind === 'checkbox') val = el.checked;
    else if (def.kind === 'select') val = el.value;
    else if (def.kind === 'selectNumber') val = Number(el.value);
    else if (def.kind === 'text') val = el.value;
    else val = el.value === '' ? NaN : Number(el.value);
    state[def.key] = val;
    if (isCommit) immediateUpdate({ skipActive: false });
    else scheduleUpdate({ skipActive: true });
  }

  function onChildEvent(ev, isCommit) {
    var el = ev.target;
    var field = el.getAttribute ? el.getAttribute('data-child-field') : null;
    if (!field) return;
    var idx = Number(el.getAttribute('data-index'));
    if (!state.children[idx]) return;
    state.children[idx][field] = el.value;
    if (isCommit) immediateUpdate({ skipActive: false });
    else scheduleUpdate({ skipActive: true });
  }

  function bindEvents() {
    FIELD_MAP.forEach(function (def) {
      var el = $(def.id);
      if (!el) return;
      if (def.kind === 'number' || def.kind === 'text') {
        el.addEventListener('input', function () { onFieldEvent(def, false); });
        el.addEventListener('change', function () { onFieldEvent(def, true); });
      } else {
        el.addEventListener('change', function () { onFieldEvent(def, true); });
      }
    });

    $('childrenList').addEventListener('input', function (ev) { onChildEvent(ev, false); });
    $('childrenList').addEventListener('change', function (ev) { onChildEvent(ev, true); });
    $('childrenList').addEventListener('click', function (ev) {
      var btn = ev.target.closest ? ev.target.closest('[data-child-action="remove"]') : null;
      if (!btn) return;
      var idx = Number(btn.getAttribute('data-index'));
      if (idx >= 0 && idx < state.children.length) {
        state.children.splice(idx, 1);
        immediateUpdate({ skipActive: false });
      }
    });
    $('addChild').addEventListener('click', function () {
      if (state.children.length >= 6) return;
      state.children.push({ birthDate: '2020-06-15', status: 'standard', assign: 'A' });
      immediateUpdate({ skipActive: false });
    });

    $('resetBrokers').addEventListener('click', function () {
      state.brokers = {};
      calc.BROKER_KEYS.forEach(function (key) {
        var b = data.brokers[key];
        state.brokers[key] = {
          depotFee: b.depotFee, ter: b.ter, orderFeeYear: b.orderFeeYear
        };
      });
      immediateUpdate({ skipActive: false });
    });

    // Beim Drucken alle zugeklappten Bereiche öffnen, danach wieder schließen
    var printOpened = [];
    window.addEventListener('beforeprint', function () {
      printOpened = [];
      document.querySelectorAll('details').forEach(function (d) {
        if (!d.open) { d.open = true; printOpened.push(d); }
      });
    });
    window.addEventListener('afterprint', function () {
      printOpened.forEach(function (d) { d.open = false; });
      printOpened = [];
    });
  }

  // ---------- Update-Zyklus ----------

  function update(opts) {
    opts = opts || {};
    state.preset = 'besteVerteilung';
    var errors = calc.validateRaw(state);
    renderValidation(errors);
    if (errors.length) {
      lastAnalysis = null;
      $('blockedMessage').hidden = false;
      $('blockedMessage').innerHTML = '<h2>Keine Ergebnisse</h2><p>Bitte die Hinweise zur Eingabe oben prüfen.</p>';
      $('resultsBody').hidden = true;
      return;
    }
    var analysis = calc.analyze(state);
    lastAnalysis = analysis;
    state = analysis.state;
    syncInputs(!!opts.skipActive);
    saveState();
    if (analysis.valid === false) {
      renderBlocked(analysis);
      return;
    }
    $('blockedMessage').hidden = true;
    $('resultsBody').hidden = false;
    render(analysis);
  }

  function renderValidation(errors) {
    var box = $('validation');
    if (!errors.length) {
      box.innerHTML = '';
      box.hidden = true;
      return;
    }
    box.hidden = false;
    box.innerHTML = '<strong>Hinweise zur Eingabe</strong><ul>' + errors.map(function (e) {
      return '<li>' + esc(e) + '</li>';
    }).join('') + '</ul>';
  }

  function renderBlocked(analysis) {
    $('blockedMessage').hidden = false;
    $('blockedMessage').innerHTML = '<h2>Keine Ergebnisse</h2><p>' + esc(analysis.error) + '</p>';
    $('resultsBody').hidden = true;
  }

  // ---------- Rendering ----------

  function render(analysis) {
    renderRecommendation(analysis);
    renderKpis(analysis);
    renderChart(analysis);
    renderCompare(analysis);
    renderPayout(analysis);
    renderDetails(analysis);
  }

  function countAssigned(assignments) {
    var a = 0;
    assignments.forEach(function (x) { if (x !== 'B') a++; });
    return { A: a, B: assignments.length - a };
  }

  function buildSentences(analysis) {
    var v = analysis.active.variant;
    var r = analysis.active.result;
    var fy = r.firstYear;
    var mA = v.cA / 12, mB = v.cB / 12, mSum = (v.cA + v.cB) / 12;
    var depotSentence;
    if (r.contractA && r.contractB) {
      depotSentence = '2 Depots: A ' + fmtEurFlex(mA) + '/Monat + B ' + fmtEurFlex(mB) + '/Monat (zusammen ' + fmtEurFlex(mSum) + '/Monat).';
    } else if (r.contractA) {
      depotSentence = '1 Depot: A ' + fmtEurFlex(mA) + '/Monat.';
    } else {
      depotSentence = '1 Depot: B ' + fmtEurFlex(mB) + '/Monat.';
    }
    var zulText = fmtEur(fy.zulagen) + ' Zulage/Jahr';
    if (fy.bonus > 0) zulText += ' + ' + fmtEur(fy.bonus) + ' Berufseinsteigerbonus (einmalig)';
    var whySentence = zulText + '; höchstes AVD-Netto-Endvermögen aller geprüften Varianten im Budget (Konstellation, Beiträge, Kinderzuordnung, Broker); Broker: ' +
      brokerName(v.broker) + (state.useEtf210 ? ' mit ETF210 (0,05 % TER)' : '') + ', Total Cost ' + fmtEur(r.totalCost) + '.';
    return { depot: depotSentence, why: whySentence };
  }

  function renderRecommendation(analysis) {
    var v = analysis.active.variant;
    var r = analysis.active.result;
    var fy = r.firstYear;
    var assigned = countAssigned(v.assignments);
    var sentences = buildSentences(analysis);
    var broker = brokerName(v.broker);
    var productNote = productNoteFor(v.broker);
    var alloc = data.payout.allocationNote;

    function depotRow(label, role, contrib, month, grund, kinder, bonus, startKapital, startAge) {
      var has = role !== 'none';
      return '<tr>' +
        '<td><strong>Depot ' + label + '</strong></td>' +
        '<td>' + esc(ROLE_LABEL_SHORT[role] || role) + '</td>' +
        '<td class="num">' + fmtEurFlex(contrib) + '</td>' +
        '<td class="num">' + fmtEurFlex(month) + '</td>' +
        '<td class="num">' + fmtEur(grund) + '</td>' +
        '<td class="num">' + fmtEur(kinder) + '</td>' +
        '<td class="num">' + fmtEur(bonus) + '</td>' +
        '<td>' + (has ? esc(broker) : '–') + '</td>' +
        '<td class="num">' + (has ? String(startAge) : '–') + '</td>' +
        '<td class="num">' + fmtEur(startKapital) + '</td>' +
        '</tr>';
    }
    function depotProductBlock(label, role) {
      if (role === 'none') {
        return '<div class="depot-prod"><strong>Depot ' + label + ': kein Vertrag</strong><p class="hint">Für dieses Depot ist kein AVD-Vertrag vorgesehen (Beitrag 0 €, Startkapital 0 €).</p></div>';
      }
      return '<div class="depot-prod"><strong>Depot ' + label + ' · ' + esc(broker) + (state.useEtf210 ? ' · ETF210' : '') + '</strong>' +
        '<p><em>Produktvorschlag:</em> ' + esc(productNote) + '</p>' +
        '<p><em>Anlageaufteilung:</em> ' + esc(alloc) + '</p></div>';
    }
    var roleA = calc.roleForPerson(v.constellation, 'A');
    var roleB = calc.roleForPerson(v.constellation, 'B');

    var childAssignText;
    if (state.children.length === 0) {
      childAssignText = 'Keine Kinder eingetragen.';
    } else {
      childAssignText = state.children.map(function (ch, i) {
        return 'Kind ' + (i + 1) + ' (geb. ' + formatDateDE(ch.birthDate) + ') → ' + v.assignments[i];
      }).join(', ');
    }

    var body =
      depotRow('A', roleA, roleA === 'none' ? 0 : v.cA, roleA === 'none' ? 0 : v.cA / 12, fy.grundA, fy.kinderA, fy.bonusA, r.endCapitalA, state.retirementAgeA) +
      depotRow('B', roleB, roleB === 'none' ? 0 : v.cB, roleB === 'none' ? 0 : v.cB / 12, fy.grundB, fy.kinderB, fy.bonusB, r.endCapitalB, state.retirementAgeB) +
      '<tr class="row-sum">' +
      '<td><strong>Summe</strong></td>' +
      '<td>' + esc(CONSTELLATION_SHORT[v.constellation] || v.constellation) + '</td>' +
      '<td class="num">' + fmtEurFlex(v.cA + v.cB) + '</td>' +
      '<td class="num">' + fmtEurFlex((v.cA + v.cB) / 12) + '</td>' +
      '<td class="num">' + fmtEur(fy.grundA + fy.grundB) + '</td>' +
      '<td class="num">' + fmtEur(fy.kinderA + fy.kinderB) + '</td>' +
      '<td class="num">' + fmtEur(fy.bonusA + fy.bonusB) + '</td>' +
      '<td>' + esc(broker) + (state.useEtf210 ? ' (ETF210)' : '') + '</td>' +
      '<td class="num">A ' + state.retirementAgeA + ' / B ' + state.retirementAgeB + '</td>' +
      '<td class="num"><strong>' + fmtEur(r.endCapital) + '</strong></td>' +
      '</tr>';

    var metaLine = [
      CONSTELLATION_SHORT[v.constellation] || v.constellation,
      broker + (state.useEtf210 ? ' · ETF210' : ''),
      'Kinder A/B: ' + assigned.A + ' / ' + assigned.B,
      'AVD-Beitrag: ' + fmtEur(v.cA + v.cB) + '/Jahr (' + fmtEurFlex((v.cA + v.cB) / 12) + '/Monat)'
    ].join(' · ');
    var html = '<div class="rec-head">' +
      '<h2 class="rec-title">Bestes Modell</h2>' +
      '<span class="rec-tag">Empfehlung</span>' +
      '<p class="rec-meta">' + esc(metaLine) + '</p>' +
      '</div>' +
      '<p class="rec-sentence" aria-live="polite">' + esc(sentences.depot) + '</p>' +
      '<p class="rec-sentence rec-why">' + esc(sentences.why) + '</p>' +
      '<p class="child-assign"><strong>Kinderzuordnung:</strong> ' + esc(childAssignText) + '</p>' +
      '<div class="table-wrap"><table class="data-table depot-table">' +
      '<thead><tr>' +
      '<th>Depot</th><th>Status / Inhaber</th><th class="num">Beitrag €/Jahr</th><th class="num">€/Monat</th>' +
      '<th class="num">Grundzulage 1. J.</th><th class="num">Kinderzulage 1. J.</th><th class="num">Bonus</th>' +
      '<th>Broker</th><th class="num">Auszahlung ab Alter</th><th class="num">Startkapital</th>' +
      '</tr></thead><tbody>' + body + '</tbody></table></div>' +
      '<div class="depot-prod-grid">' + depotProductBlock('A', roleA) + depotProductBlock('B', roleB) + '</div>' +
      '<div class="rec-facts">' +
      '<span><strong>Netto-Endvermögen (AVD):</strong> ' + fmtEur(r.netWealth) + '</span>' +
      '<span><strong>Eingezahlt:</strong> ' + fmtEur(r.totalOwnContributions) + '</span>' +
      '<span><strong>Erwarteter Gewinn (' + fmtPct(state.returnRate) + ' p.a.):</strong> ' + fmtEur(r.investmentGain) + '</span>' +
      '<span><strong>Zulagen gesamt:</strong> ' + fmtEur(r.subsidiesTotal) + '</span>' +
      '<span><strong>Startkapital gesamt:</strong> ' + fmtEur(r.endCapital) + '</span>' +
      '<span><strong>Zulagen 1. Jahr:</strong> ' + fmtEur(fy.zulagen) + (fy.bonus > 0 ? ' + ' + fmtEur(fy.bonus) + ' Bonus' : '') + '</span>' +
      '</div>';
    $('recommendation').innerHTML = html;
  }

  function kpiCard(label, value, subs, extraClass) {
    return '<div class="kpi ' + (extraClass || '') + '">' +
      '<div class="kpi-label">' + label + '</div>' +
      '<div class="kpi-value">' + value + '</div>' +
      (subs || []).map(function (s) { return '<div class="kpi-sub">' + s + '</div>'; }).join('') +
      '</div>';
  }

  function renderKpis(analysis) {
    var v = analysis.active.variant;
    var r = analysis.active.result;
    var html = [
      kpiCard('AVD-Netto-Endvermögen', fmtEur(r.netWealth), [
        'Real (Kaufkraft nach ' + r.years + ' J.): ' + fmtEur(r.realNetWealth),
        'Auszahlungen netto ' + fmtEur(r.payoutNet) + ' + Restkapital netto ' + fmtEur(r.terminalNet) + ' + Steuererstattungstopf ' + fmtEur(r.refundPotAfterTax)
      ], 'kpi-primary'),
      kpiCard('Eingezahlt gesamt', fmtEur(r.totalOwnContributions), [
        'A: ' + fmtEur(r.totalOwnContributionsA) + ', B: ' + fmtEur(r.totalOwnContributionsB),
        'Eigene Beiträge über die Ansparphase'
      ]),
      kpiCard('Erwarteter Gewinn', fmtEur(r.investmentGain), [
        'Renditeannahme ' + fmtPct(state.returnRate) + ' p.a., netto nach Kosten',
        'Endkapital ' + fmtEur(r.endCapital) + ' − Eingezahlt ' + fmtEur(r.totalOwnContributions) + ' − Zulagen ' + fmtEur(r.subsidiesTotal)
      ]),
      kpiCard('Zulagen gesamt', fmtEur(r.subsidiesTotal), [
        'Grund ' + fmtEur(r.grundTotal) + ', Kinder ' + fmtEur(r.kinderTotal) + ', Bonus ' + fmtEur(r.bonusTotal),
        '1. Jahr: ' + fmtEur(r.firstYear.zulagen) + ' Zulagen' + (r.firstYear.bonus > 0 ? ' + ' + fmtEur(r.firstYear.bonus) + ' Bonus' : '')
      ]),
      kpiCard('Steuererstattung gesamt', fmtEur(r.taxBenefitTotal), [
        'Davon ESt-Erstattung ' + fmtEur(r.refundEstTotal),
        'Topf bei beidseitigem Rentenbeginn nach Steuern: ' + fmtEur(r.refundPotAfterTax)
      ]),
      kpiCard('AVD-Startkapital A / B', fmtEur(r.endCapital), [
        'A: ' + fmtEur(r.endCapitalA) + ' (Alter ' + state.retirementAgeA + '), B: ' + fmtEur(r.endCapitalB) + ' (Alter ' + state.retirementAgeB + ')',
        'Ohne Kosten: ' + fmtEur(r.endCapitalNoCosts) + ' (Kostenwirkung −' + fmtEur(r.costEffect) + ')'
      ]),
      kpiCard('Total Cost', fmtEur(r.totalCost), [
        'Kostenquote ' + fmtPct(r.costQuote) + ' der Eigenbeiträge; Ansparphase ' + fmtEur(r.costs.accumulation) + ', Auszahlphase ' + fmtEur(r.costs.payoutTotal),
        'Kostenwirkung Netto-Endvermögen −' + fmtEur(r.netWealthCostEffect)
      ]),
      kpiCard('AVD-Beitrag', fmtEurFlex((v.cA + v.cB) / 12) + '/Monat', [
        '1. Jahr: ' + fmtEur(v.cA + v.cB) + ' €/Jahr',
        'Budget: ' + fmtEur(state.savingsRate) + '/Monat (× 12 = ' + fmtEur(state.savingsRate * 12) + ')'
      ])
    ].join('');
    $('kpis').innerHTML = html;
  }

  function niceCeil(v) {
    if (v <= 0) return 1;
    var exp = Math.pow(10, Math.floor(Math.log10(v)));
    var f = v / exp;
    var nf = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
    return nf * exp;
  }

  function renderChart(analysis) {
    var r = analysis.active.result;
    var snaps = r.snapshots;
    var noCostSnaps = r.snapshotsNoCosts || snaps.map(function (s) { return { year: s.year, capital: s.capitalNoCosts }; });
    var W = 680, H = 300, padL = 72, padR = 20, padT = 16, padB = 42;
    var maxVal = 0;
    snaps.forEach(function (s, i) {
      maxVal = Math.max(maxVal, s.capital, (noCostSnaps[i] && noCostSnaps[i].capital) || 0, s.capitalNoCosts || 0);
    });
    var yMax = niceCeil(maxVal * 1.02 || 1);
    var y0 = snaps[0].year, y1 = snaps[snaps.length - 1].year;
    var spanX = (y1 - y0) || 1;
    function X(year) { return padL + (year - y0) / spanX * (W - padL - padR); }
    function Y(val) { return padT + (1 - val / yMax) * (H - padT - padB); }
    function poly(points, key) {
      return points.map(function (s) { return X(s.year).toFixed(1) + ',' + Y(s[key] || 0).toFixed(1); }).join(' ');
    }
    var parts = [];
    parts.push('<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="AVD-Kapital mit und ohne Kosten über die Jahre" preserveAspectRatio="xMidYMid meet">');
    for (var i = 0; i <= 4; i++) {
      var val = yMax * i / 4;
      var y = Y(val);
      parts.push('<line x1="' + padL + '" y1="' + y.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + y.toFixed(1) + '" class="chart-grid"/>');
      parts.push('<text x="' + (padL - 8) + '" y="' + (y + 4).toFixed(1) + '" text-anchor="end" class="chart-label">' + esc(compactEur(val)) + '</text>');
    }
    var ticks = 4;
    for (var t = 0; t <= ticks; t++) {
      var yr = Math.round(y0 + spanX * t / ticks);
      var x = X(yr);
      parts.push('<line x1="' + x.toFixed(1) + '" y1="' + (H - padB) + '" x2="' + x.toFixed(1) + '" y2="' + (H - padB + 5) + '" class="chart-axis"/>');
      parts.push('<text x="' + x.toFixed(1) + '" y="' + (H - padB + 20) + '" text-anchor="middle" class="chart-label">' + yr + '</text>');
    }
    parts.push('<line x1="' + padL + '" y1="' + (H - padB) + '" x2="' + (W - padR) + '" y2="' + (H - padB) + '" class="chart-axis"/>');
    parts.push('<line x1="' + padL + '" y1="' + padT + '" x2="' + padL + '" y2="' + (H - padB) + '" class="chart-axis"/>');
    parts.push('<polyline fill="none" class="chart-line chart-line-nocost" points="' + poly(noCostSnaps, 'capital') + '"/>');
    parts.push('<polyline fill="none" class="chart-line chart-line-cost" points="' + poly(snaps, 'capital') + '"/>');
    var last = snaps[snaps.length - 1];
    var lastNo = noCostSnaps[noCostSnaps.length - 1];
    parts.push('<circle cx="' + X(last.year).toFixed(1) + '" cy="' + Y(lastNo.capital).toFixed(1) + '" r="3.5" class="chart-dot chart-dot-nocost"><title>Ohne Kosten: ' + esc(fmtEur(lastNo.capital)) + '</title></circle>');
    parts.push('<circle cx="' + X(last.year).toFixed(1) + '" cy="' + Y(last.capital).toFixed(1) + '" r="3.5" class="chart-dot chart-dot-cost"><title>Mit Kosten: ' + esc(fmtEur(last.capital)) + '</title></circle>');
    parts.push('</svg>');
    var legend = '<div class="chart-legend">' +
      '<span><i class="swatch swatch-cost"></i>Mit Kosten (Verlauf): <strong>' + fmtEur(last.capital) + '</strong></span>' +
      '<span><i class="swatch swatch-nocost"></i>Ohne Kosten (Verlauf): <strong>' + fmtEur(lastNo.capital) + '</strong></span>' +
      '<span class="muted">Startkapital gesamt: ' + fmtEur(r.endCapital) + ' (ohne Kosten ' + fmtEur(r.endCapitalNoCosts) + ')</span>' +
      '</div>';
    $('chart').innerHTML = legend + parts.join('');
  }

  function renderCompare(analysis) {
    var rows = analysis.rows;
    var total = rows.length;
    var limit = showAllRows ? total : Math.min(total, TABLE_LIMIT);
    var body = rows.slice(0, limit).map(function (row) {
      var v = row.variant;
      var r = row.result;
      var cls = [];
      if (row.isTop) cls.push('row-top');
      if (row.isActive) cls.push('row-active');
      var rankCell = row.rank + (row.isTop ? ' <span class="badge badge-small">Empfehlung</span>' : '');
      var assigned = countAssigned(v.assignments);
      var kidsTitle = 'Zugeordnet A/B: ' + assigned.A + '/' + assigned.B +
        '; 1. Jahr Kindergeld-berechtigt: A ' + r.firstYear.kidsEligibleA + ', B ' + r.firstYear.kidsEligibleB +
        '; gezahlt 1. Jahr: A ' + fmtEur(r.firstYear.kinderA) + ', B ' + fmtEur(r.firstYear.kinderB);
      return '<tr class="' + cls.join(' ') + '"' + (row.isActive ? ' aria-current="true"' : '') + ' data-key="' + esc(row.key) + '">' +
        '<td class="num">' + rankCell + '</td>' +
        '<td>' + esc(CONSTELLATION_SHORT[v.constellation] || v.constellation) + '</td>' +
        '<td class="num">' + fmtEurFlex(v.cA) + ' / ' + fmtEurFlex(v.cB) + '</td>' +
        '<td class="num" title="' + esc(kidsTitle) + '">' + assigned.A + ' / ' + assigned.B + '</td>' +
        '<td>' + esc(brokerShort(v.broker)) + (state.useEtf210 ? ' (ETF210)' : '') + '</td>' +
        '<td class="num" title="1. Jahr: ' + esc(fmtEur(r.firstYear.zulagen)) + ' Zulagen' + (r.firstYear.bonus > 0 ? ' + ' + esc(fmtEur(r.firstYear.bonus)) + ' Bonus' : '') + '">' + fmtEur(r.subsidiesTotal) + '</td>' +
        '<td class="num">' + fmtEur(r.totalOwnContributions) + '</td>' +
        '<td class="num" title="Endkapital − Eingezahlt − Zulagen (' + esc(fmtPct(state.returnRate)) + ' p.a.)">' + fmtEur(r.investmentGain) + '</td>' +
        '<td class="num" title="Steuererstattung gesamt inkl. Soli/KiSt">' + fmtEur(r.taxBenefitTotal) + '</td>' +
        '<td class="num">' + fmtEur(r.endCapital) + '</td>' +
        '<td class="num">' + fmtEur(r.endCapitalA) + '</td>' +
        '<td class="num">' + fmtEur(r.endCapitalB) + '</td>' +
        '<td class="num">' + fmtEur(r.totalCost) + '</td>' +
        '<td class="num"><strong>' + fmtEur(r.netWealth) + '</strong></td>' +
        '</tr>';
    }).join('');
    var footer = '<div class="table-footer"><span>' + num0.format(Math.min(limit, total)) + ' von ' + num0.format(total) + ' Varianten' +
      (showAllRows ? '' : ' (Top ' + TABLE_LIMIT + ')') + '</span>' +
      (total > TABLE_LIMIT ? '<button type="button" id="toggleAllRows" class="btn-secondary btn-small">' + (showAllRows ? 'Nur Top ' + TABLE_LIMIT + ' anzeigen' : 'Alle anzeigen') + '</button>' : '') +
      '</div>';
    $('compareWrap').innerHTML = '<table class="data-table compare-table">' +
      '<thead><tr>' +
      '<th class="num">Rang</th><th>Konstellation</th><th class="num">Beiträge A / B (€/Jahr)</th><th class="num">Kinder A / B</th>' +
      '<th>Broker</th><th class="num">Zulagen</th><th class="num">Eingezahlt</th><th class="num">Gewinn</th><th class="num">Steuer</th><th class="num">Startkapital</th>' +
      '<th class="num">Depotwert A</th><th class="num">Depotwert B</th>' +
      '<th class="num">Total Cost</th><th class="num">Netto-Endvermögen</th>' +
      '</tr></thead><tbody>' + body + '</tbody></table>' + footer;
    var toggle = $('toggleAllRows');
    if (toggle) {
      toggle.addEventListener('click', function () {
        showAllRows = !showAllRows;
        if (lastAnalysis && lastAnalysis.valid) renderCompare(lastAnalysis);
      });
    }
  }

  function renderPayout(analysis) {
    var r = analysis.active.result;
    var leib = state.payoutForm === 'leibrente';
    $('payoutTitle').textContent = leib ? 'Auszahlphase – Leibrente (vereinfacht)' : 'Auszahlphase – Auszahlungsplan (bis 85)';
    var info = '<span><strong>Startkapital:</strong> A ' + fmtEur(r.endCapitalA) + ' (Beginn Alter ' + state.retirementAgeA + '), B ' + fmtEur(r.endCapitalB) + ' (Beginn Alter ' + state.retirementAgeB + ')</span>';
    if (!leib && state.lumpSum30 && r.lumpSum > 0) {
      info += '<span><strong>Einmalentnahme 30 %:</strong> A ' + fmtEur(r.lumpSumA) + ', B ' + fmtEur(r.lumpSumB) + ' (im jeweils ersten Auszahljahr besteuert)</span>';
    }
    if (leib) {
      info += '<span><strong>Jahresrente:</strong> ' + fmtPct(state.leibrenteRate) + ' des jeweiligen Startkapitals, bis Alter ' + state.leibrenteUntilAge + ' oder Kapitalverbrauch</span>';
    } else {
      info += '<span><strong>Jahresbeträge:</strong> jährliche Auszahlung je Vertrag bei Nettorendite, jährlich neu berechnet, bis Alter 85</span>';
    }
    info += '<span><strong>Sonstiges zvE im Ruhestand:</strong> A ' + fmtEur(r.otherTaxableA) + ', B ' + fmtEur(r.otherTaxableB) + ' (' + fmtPct(state.retirementOtherFactor) + ' des bisherigen zvE)</span>';
    info += '<span><strong>Restkapital am Ende:</strong> A ' + fmtEur(r.terminalCapitalA) + ', B ' + fmtEur(r.terminalCapitalB) + ' (Steuer ' + fmtEur(r.terminalTax) + ', netto ' + fmtEur(r.terminalNet) + ')</span>';
    info += '<span class="muted">Haushaltssteuer je Jahr mit Splitting und 102 € Werbungskostenpauschbetrag einmal, wenn Auszahlungen anfallen; Steuerklassen ohne Einfluss.</span>';
    $('payoutInfo').innerHTML = info;

    if (!r.payouts.length) {
      $('payoutWrap').innerHTML = '<p class="hint">Kein AVD-Kapital in dieser Variante – keine Auszahlungen.</p>';
      return;
    }
    var body = r.payouts.map(function (p) {
      return '<tr>' +
        '<td class="num">' + p.year + '</td>' +
        '<td class="num">' + p.ageA + '</td>' +
        '<td class="num">' + p.ageB + '</td>' +
        '<td class="num">' + fmtEur(p.gross) + '</td>' +
        '<td class="num">' + fmtEur(p.tax) + '</td>' +
        '<td class="num">' + fmtEur(p.net) + '</td>' +
        '<td class="num">' + fmtEur(p.capitalEndA) + '</td>' +
        '<td class="num">' + fmtEur(p.capitalEndB) + '</td>' +
        '</tr>';
    }).join('');
    var foot = '<tr class="row-sum"><td colspan="3">Summe</td>' +
      '<td class="num">' + fmtEur(r.payoutGross) + '</td>' +
      '<td class="num">' + fmtEur(r.payoutTax) + '</td>' +
      '<td class="num">' + fmtEur(r.payoutNet) + '</td>' +
      '<td class="num">' + fmtEur(r.terminalCapitalA) + '</td>' +
      '<td class="num">' + fmtEur(r.terminalCapitalB) + '</td></tr>';
    $('payoutWrap').innerHTML = '<table class="data-table payout-table">' +
      '<thead><tr><th class="num">Jahr</th><th class="num">Alter A</th><th class="num">Alter B</th>' +
      '<th class="num">Brutto</th><th class="num">Steuer (inkl. Soli/KiSt)</th><th class="num">Netto</th>' +
      '<th class="num">Rest A</th><th class="num">Rest B</th></tr></thead>' +
      '<tbody>' + body + foot + '</tbody></table>';
  }

  function renderDetails(analysis) {
    var v = analysis.active.variant;
    var r = analysis.active.result;
    var fy = r.firstYear;
    var tax = fy.tax;
    var roleA = calc.roleForPerson(v.constellation, 'A');
    var roleB = calc.roleForPerson(v.constellation, 'B');
    var childLines = state.children.map(function (ch, i) {
      var elig = calc.isChildEligible(ch, data.firstYear, data);
      return 'Kind ' + (i + 1) + ': ' + ch.birthDate + ', ' + (CHILD_STATUS_LABEL[ch.status] || ch.status) +
        ', zugeordnet ' + v.assignments[i] + (elig ? ' (1. Jahr Kindergeld-berechtigt)' : ' (1. Jahr nicht berechtigt)');
    }).join(' | ') || 'keine Kinder';

    function depotDetail(role, contribution) {
      if (role === 'none') return 'kein Vertrag';
      var product = state.useEtf210
        ? 'ETF210 bei ' + brokerShort(v.broker) + ' (0,05 % TER, nicht TER-befreit)'
        : productNoteFor(v.broker);
      return ROLE_LABEL[role] + ', Beitrag 1. Jahr ' + fmtEurFlex(contribution) + ' · ' + product;
    }

    var rows = [
      ['Konstellation', esc(CONSTELLATION_SHORT[v.constellation] || v.constellation) + ' (beste von allen geprüften Varianten)'],
      ['Broker / Produktmodus', esc(brokerName(v.broker)) + (state.useEtf210 ? ' · ETF210 0,05 % TER (nicht TER-befreit)' : ' · Broker-Produktkosten')],
      ['Kinder', esc(childLines)],
      ['Kinderzuordnung A / B (zugeordnet)', countAssigned(v.assignments).A + ' / ' + countAssigned(v.assignments).B],
      ['Vertrag A', esc(depotDetail(roleA, roleA === 'none' ? 0 : fy.cA))],
      ['Vertrag B', esc(depotDetail(roleB, roleB === 'none' ? 0 : fy.cB))],
      ['Beiträge A / B (1. Jahr)', fmtEurFlex(fy.cA) + ' / ' + fmtEurFlex(fy.cB) + ' (gesamt ' + fmtEurFlex(r.totalOwnContributions) + ')'],
      ['Eingezahlt gesamt (A / B)', fmtEur(r.totalOwnContributionsA) + ' / ' + fmtEur(r.totalOwnContributionsB) + ' (gesamt ' + fmtEur(r.totalOwnContributions) + ')'],
      ['Erwarteter Gewinn (A / B)', fmtEur(r.investmentGainA) + ' / ' + fmtEur(r.investmentGainB) + ' (gesamt ' + fmtEur(r.investmentGain) + '; Renditeannahme ' + fmtPct(state.returnRate) + ' p.a., netto nach Kosten)'],
      ['Zulagen 1. Jahr (Grund / Kinder / gesamt)', fmtEur(fy.grund, 2) + ' / ' + fmtEur(fy.kinder, 2) + ' / ' + fmtEur(fy.zulagen, 2)],
      ['Zulagen 1. Jahr je Vertrag (A Grund/Kinder, B Grund/Kinder)', 'A ' + fmtEur(fy.grundA, 2) + ' / ' + fmtEur(fy.kinderA, 2) + '; B ' + fmtEur(fy.grundB, 2) + ' / ' + fmtEur(fy.kinderB, 2)],
      ['Berufseinsteigerbonus (A / B)', fmtEur(fy.bonusA, 2) + ' / ' + fmtEur(fy.bonusB, 2) + (fy.bonus > 0 ? ' (einmalig)' : '')],
      ['Zulagen gesamt (Grund / Kinder / Bonus)', fmtEur(r.grundTotal) + ' / ' + fmtEur(r.kinderTotal) + ' / ' + fmtEur(r.bonusTotal)],
      ['zvE A / B (Arbeit, brutto→zvE)', fmtEur(r.zvEA, 2) + ' / ' + fmtEur(r.zvEB, 2)],
      ['Ruhestands-zvE A / B (' + fmtPct(state.retirementOtherFactor) + ')', fmtEur(r.otherTaxableA, 2) + ' / ' + fmtEur(r.otherTaxableB, 2)],
      ['Sonderausgabenabzug D (1. Jahr)', fmtEur(fy.D, 2)],
      ['Günstigerprüfung 1. Jahr: E0 / E1 / Z*', fmtEur(tax.E0, 2) + ' / ' + fmtEur(tax.E1, 2) + ' / ' + fmtEur(tax.Z, 2)],
      ['Festgesetzte ESt mit AVD (1. Jahr)', fmtEur(tax.finalEst, 2) + (tax.refundEst > 0 ? ' (E1 + Z*)' : ' (E0, Zulagen bleiben)')],
      ['Gutschrift Steuererstattungstopf 1. Jahr (inkl. Soli/KiSt)', fmtEur(tax.taxBenefit, 2)],
      ['Steuererstattung gesamt (inkl. Soli/KiSt)', fmtEur(r.taxBenefitTotal) + ' (davon ESt ' + fmtEur(r.refundEstTotal) + ')'],
      ['Steuererstattungstopf bis beidseitigem Rentenbeginn (' + r.years + ' J.)', fmtEur(r.refundPotAtRetirement) + ' (Gewinnsteuer ' + fmtEur(r.refundGainsTax) + ', netto ' + fmtEur(r.refundPotAfterTax) + ')'],
      ['Auszahlungen brutto / Steuern / netto', fmtEur(r.payoutGross) + ' / ' + fmtEur(r.payoutTax) + ' / ' + fmtEur(r.payoutNet)],
      ['Restkapital am Ende (A / B)', fmtEur(r.terminalCapitalA) + ' / ' + fmtEur(r.terminalCapitalB) + ' (gesamt ' + fmtEur(r.terminalCapital) + ', Steuer ' + fmtEur(r.terminalTax) + ', netto ' + fmtEur(r.terminalNet) + ')'],
      ['AVD-Startkapital (A / B)', fmtEur(r.endCapitalA) + ' / ' + fmtEur(r.endCapitalB) + ' (gesamt ' + fmtEur(r.endCapital) + ')'],
      ['AVD-Startkapital ohne Kosten', fmtEur(r.endCapitalNoCosts) + ' (Kostenwirkung ' + fmtEur(r.costEffect) + ')'],
      ['Kosten Ansparphase (Depot / Produkt / Order)', fmtEur(r.costs.accum.depot) + ' / ' + fmtEur(r.costs.accum.product) + ' / ' + fmtEur(r.costs.accum.order) + ' = ' + fmtEur(r.costs.accumulation)],
      ['Kosten Auszahlphase (Depot / Produkt / Order)', fmtEur(r.costs.payout.depot) + ' / ' + fmtEur(r.costs.payout.product) + ' / ' + fmtEur(r.costs.payout.order) + ' = ' + fmtEur(r.costs.payoutTotal)],
      ['Kosten je Vertrag (A / B)', fmtEur(r.costs.contractA.total) + ' / ' + fmtEur(r.costs.contractB.total) + ' (gesamt ' + fmtEur(r.totalCost) + ', Quote ' + fmtPct(r.costQuote) + ')'],
      ['Kostenwirkung Netto-Endvermögen', fmtEur(r.netWealthCostEffect)],
      ['Netto-Endvermögen', fmtEur(r.netWealth)],
      ['Netto-Endvermögen real (Kaufkraft nach ' + r.years + ' J.)', fmtEur(r.realNetWealth)]
    ];
    $('detailsWrap').innerHTML = '<dl class="details-grid">' + rows.map(function (row) {
      return '<dt>' + row[0] + '</dt><dd>' + row[1] + '</dd>';
    }).join('') + '</dl>' +
      '<p class="hint">Steuerklassen sind nicht modelliert: Sie beeinflussen nur den Lohnsteuerabzug, nicht Jahressteuer, Splitting oder Günstigerprüfung. Das zvE wird aus Bruttoeinkommen je Person genähert (Pauschalen, Vorsorgepauschale, Splitting).</p>';
  }

  // ---------- Start ----------

  buildBrokerTable();
  bindEvents();
  update({ skipActive: false });
})();
