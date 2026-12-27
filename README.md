# Altersvorsorgedepot-Rechner

Statischer Web-Rechner für das deutsche Altersvorsorgedepot (AVD) ab Beitragsjahr 2027. Für Ehepaar (Zusammenveranlagung) mit zwei getrennten Depots (A/B) und Kindern schlägt er automatisch das beste Modell und die beste Verteilung vor (höchstes Netto-Endvermögen im Budget).

**Online (GitHub Pages):** https://m0ntyg.github.io/avd/  
**Repo:** https://github.com/m0ntyG/avd

## Start

Kein Build, keine Abhängigkeiten:

```bash
python3 -m http.server 8000   # dann http://localhost:8000 öffnen
```

`index.html` lässt sich auch direkt per `file://` öffnen. Tests:

```bash
node --test tests/
```

## Bedienung (vereinfacht)

- **Hauptansicht:** nur die wichtigsten Eingaben – Partner A/B (Alter, Bruttoeinkommen, Förderstatus direkt/mittelbar/nicht berechtigt), Kinder (Geburtsdatum + Kindergeld-Status, hinzufügen/entfernen bis 6) und **ein** Feld „AVD-Sparrate (€/Monat)“ (Default 2.500 €). Die Sparrate × 12 ist das Jahresbudget für AVD-Beiträge; ETF-Anlagen außerhalb des AVD werden nicht modelliert.
- **Automatisches bestes Modell:** Es gibt keine Preset-Buttons und keine manuelle Konstellation/Beitrags-/Broker-/Kinderzuordnungs-Auswahl mehr. Jede Eingabe berechnet sofort die beste Variante über alle machbaren Konstellationen, Beitragskombinationen, Kinderzuordnungen und Broker (intern `besteVerteilung`, maximiertes AVD-Netto-Endvermögen). Die Kinderzuordnung setzt der Rechner automatisch und zeigt sie im Ergebnis an.
- **Ergebnis oben:** Karte „Bestes Modell“ mit Empfehlungssatz, **Eingezahlt**, **Erwarteter Gewinn**, **Zulagen gesamt** und Netto-Endvermögen, 2-Depot-Tabelle A/B/Summe (Beitrag €/Jahr und €/Monat, Grund-/Kinderzulage 1. Jahr, Bonus, Broker, Auszahlungsbeginn, Startkapital), Kinderzuordnung („Kind 1 (geb. …) → A“), Produktvorschlag und Anlageaufteilung je Depot (70 % Aktien/30 % Anleihen, Glidepath max. 50 % Aktien 5 J. / max. 30 % 2 J. vor Auszahlungsbeginn). Darunter 8 KPI-Karten inkl. Eingezahlt gesamt, Erwarteter Gewinn, AVD-Beitrag und Zulagen gesamt. Varianten-Tabelle zeigt zusätzlich Eingezahlt und Gewinn je Variante.
- **Klappbereiche (standardmäßig zu):** „Annahmen & Steuern (Standardwerte)“ (Renteneintritt, Zusatzbeitrag, KiSt, Sachsen, Dynamik, Rendite, Inflation, Ruhestandsfaktor, Auszahlform/Leibrente/Einmalentnahme, ETF210-Checkbox), „Broker-Konditionen (editierbar)“, „Details: Verlauf & Varianten“ (Chart + Vergleichstabelle), „Auszahlungsplan“, „Kostenaufschlüsselung“ sowie „Annahmen, Quellen & Haftung“ im Footer.
- **Validierung:** Hinweise (z. B. „mindestens ein Ehegatte direkt förderberechtigt“, ungültiges Geburtsdatum, leere Zahl) bleiben sichtbar; bei Eingabefehlern werden keine Ergebnisse angezeigt, statt still Defaults zu verwenden.
- **Mobil:** Eingaben erscheinen zuerst, das Ergebnis darunter; Tabellen scrollen horizontal; beim Drucken werden alle Klappbereiche automatisch geöffnet und danach wieder geschlossen. Alle Varianten werden gedruckt.

## Umfang der Berechnung

- **Zwei Personen, zwei Depots:** eigenes Alter, Renteneintrittsalter (65–70), Bruttoeinkommen und Förderstatus je Person; Default Hausfrau-Konstellation A direkt (60.000 €) / B mittelbar (0 €). Getrennte Anspar- und Auszahlphasen je Vertrag, Haushaltssteuer mit Splitting in jedem Jahr.
- **Förderung:** Grundzulage, Kinderzulage, Berufseinsteigerbonus, mittelbar berechtigter Ehegatte (120 € eigener Beitrag, max. 175 € Grundzulage, Kinderzulage nach Beitrag des direkt Berechtigten), Mindestbeitrag 120 €, 1.800-€-Grenze je Person, § 10a Sonderausgabenabzug mit 120-€-Zusatzraum.
- **Status & Konstellationen:** mindestens ein direkt Berechtigter; bewertet werden nur machbare Konstellationen (beide direkt → beide direkt / nur A / nur B; A direkt & B mittelbar → A direkt/B mittelbar oder nur A; B direkt & A mittelbar → B direkt/A mittelbar oder nur B; einzelne Statusse entsprechend).
- **Kinder:** Liste mit Geburtsdatum, Kindergeld-Status (Standard bis 18, 18–21 arbeitssuchend, 18–25 Ausbildung/Studium, Behinderung unbegrenzt); Kindergeld-berechtigt in einem Kalenderjahr, wenn in mindestens einem Monat Anspruch besteht (Alter am Monatsersten; Geburtstag am 1. → kein Anspruch im Monat; Geburtstag am 2. → Anspruch; noch nicht Geborene ab Geburtsmonat); volle Jahres-Kinderzulage ohne Pro-rata. Zuordnung an nicht berechtigten Elternteil ergibt 0 € (manuell); der Rechner vermeidet das. Volle Zuordnungs-Enumeration aller 2^n Zuordnungen bis 6 Kinder.
- **Steuer:** eigenständige Berechnung Brutto → zvE je Person (Pauschalen/Vorsorge), Splitting, § 32a EStG, Soli, Kirchensteuer; Günstigerprüfung § 10a EStG auf Haushaltsbasis inkl. AVD-Auszahlungen; nachgelagerte Besteuerung der Auszahlungen nach § 22 Nr. 5 EStG mit 102 € Werbungskostenpauschbetrag einmal je Jahr mit Auszahlung. Ruhestands-Einkommen je Person = Faktor (Standard 70 %) × bisheriges zvE (Hausfrau mit 0 € Brutto → 0 €). Kinderloser PV-Zuschlag gilt nur in Jahren, in denen noch kein Kind geboren ist. Kein Steuerklassen-Input: Steuerklassen beeinflussen nur den Lohnsteuerabzug, nicht Jahressteuer, Splitting oder Günstigerprüfung.
- **Steuererstattungstopf:** jährliche Gutschrift (Differenz ESt+Soli+KiSt ohne/mit AVD) wächst bis zum Zeitpunkt, an dem beide rentenberechtigt sind (max. Ansparjahre A/B), mit derselben Nettorendite des Brokers und wird dann mit 18,4625 % auf Gewinne besteuert (Abgeltungsteuer 26,375 % × 70 % Teilfreistellung).
- **Broker:** Trade Republic (ausgewählte ETFs 0 % Produktkosten, Dauer offen), Scalable Capital (TER 0,15 %), Finanzen invest (TER 0,09 %) – editierbare, datierte Annahmen (Stand 27.12.2026, Ankündigungen vor Marktstart) inkl. Produktvorschlag (`productNote`). Befristete 0-%-Aktionen (Scalable bis 31.12.2027, Finanzen invest bis 31.12.2030) werden bewusst nicht angesetzt; es gilt der reguläre TER.
- **ETF210-Modus:** optional als AVD-Produkt (Amundi Prime Global UCITS ETF Acc, ISIN IE0009DRDY20, TER 0,05 %, SRI 4): 0,05 % Produktkosten bei Trade Republic/Scalable-Selbstentscheidern, Broker-TER wird ignoriert, Finanzen invest ist nicht verfügbar (aus Varianten ausgeschlossen, in UI markiert). Bestehende ETF210-Anteile können nicht ins AVD übertragen werden.
- **Kosten:** Total Cost in Euro, Kostenquote, Kostenwirkung (Endkapital/Netto-Endvermögen ohne minus mit Kosten); aufgeschlüsselt nach Depot/Verwaltung, Produktkosten (TER) und Ordern (je Jahr und aktivem Vertrag), Anspar-/Auszahlphase und Vertrag A/B.
- **Auszahlphase:** je Vertrag ab eigenem Renteneintritt; Auszahlungsplan bis 85 (jährliche Auszahlung, optional 30 % Einmalentnahme je Vertrag) und vereinfachte Leibrente (fester Prozentsatz des Startkapitals bis Annahmealter je Person oder Kapitalverbrauch, Restkapital = Terminalvermögen nach nachgelagerter Steuer).
- **Interne Presets:** `calc.js` berechnet weiterhin Empfehlung, Optimale Zulage, Minimaler Invest und Beste Verteilung (für Tests/API); die Oberfläche nutzt immer Beste Verteilung.
- **Netto-Endvermögen (nur AVD):** Netto-Auszahlungen + Terminalvermögen nach Steuern + Steuererstattungstopf nach Steuern; Realwert mit Inflation diskontiert. ETF-Vermögen außerhalb des AVD wird nicht berechnet.
- **Eingezahlt / Erwarteter Gewinn / Zulage:** Eingezahlt = Summe der eigenen AVD-Beiträge über die Ansparphase (A/B getrennt); Zulagen = Grund- und Kinderzulagen plus Berufseinsteigerbonus; Erwarteter Gewinn = Startkapital nach Kosten − Eingezahlt − Zulagen. Standard-Renditeannahme **5 % p.a.** (editierbar in den Annahmen).
- **Persistenz:** voller Zustand in localStorage (`avd-rechner-state-v4`; alte Stände werden ignoriert bzw. über Defaults/Sparraten-Fallback abgebildet), Kernwerte inkl. AVD-Sparrate (`spar`), Kinderliste (`kids=Geburtsdatum|Status|Zuordnung;...`) und Statusse in URL-Parametern, `history.replaceState`, kein Backend. Alte Links mit `etf`/`budget` werden auf die Sparrate abgebildet.

## Rechtsstand

- Altersvorsorgereformgesetz vom 26.05.2026, BGBl. 2026 I Nr. 156; Förderung/Produkte ab 01.01.2027.
- Eigenbeitrag gefördert max. 1.800 €/Jahr/Person, Mindestbeitrag 120 €; Grundzulage max. 540 €; Kinderzulage max. 300 €/Kind; Berufseinsteigerbonus 200 € einmalig unter 25 je direkt Berechtigtem; mittelbarer Ehegatte max. 175 € Grundzulage.
- Keine Kapitalerhaltungsgarantie im AVD; Kostendeckel 1 % p.a. nur beim Standarddepot.
- Steuertarif 2027 (Einkommensteuerreformgesetz) war am 27.12.2026 noch nicht beschlossen; Default sind die geltenden 2026er-Parameter (Grundfreibetrag 12.348 €, Soli-Freigrenze 20.350/40.700 €).
- Brutto → zvE ist eine Näherung (Werbungskostenpauschale 1.230 €, Sonderausgaben 36/72 €, Vorsorgepauschale mit RV 9,3 %, KV 7,0 % + ½ Zusatzbeitrag, PV 1,8 %/2,3 % + 0,9 % kinderlos, BBG 106.200/76.500 €, AV anteilig, soweit KV+PV+AV ≤ 1.900 €). Kirchensteuer wird nicht als Sonderausgabe zurückgerechnet.
- Vereinfachungen: Nur AVD wird berechnet, ETF-Anlagen außerhalb des AVD und Umschichtungen bestehender ETF-Bestände werden nicht modelliert; befristete Broker-Aktionen werden nicht angesetzt (regulärer TER); Zulagen und Steuererstattungen werden jährlich nachschüssig gutgeschrieben; Auszahlphase jährlich; Leibrente ohne Sterbetafel; Broker-Konditionen gelten für beide Depots gleich; Steuererstattungen außerhalb des AVD wachsen mit derselben Nettorendite; Kindergeld-Anspruch nur über die Statusgrenzen (keine Prüfung der Voraussetzungen von § 63/§ 66 EStG, Behinderung vor 25 unterstellt); für 2027 standardmäßig Zuordnung Mutter/Vater, Rechner erlaubt freie Zuordnung.

## Quellen (abgerufen 27.12.2026)

- Altersvorsorgereformgesetz, BGBl. 2026 I Nr. 156: https://www.recht.bund.de/bgbl/1/2026/156/regelungstext.pdf
- BMF-FAQ zur Reform der privaten Altersvorsorge: https://www.bundesfinanzministerium.de/Content/DE/FAQ/reform-der-privaten-altersvorsorge.html
- BZSt-Zertifikatsliste: https://www.bzst.de/DE/Unternehmen/RenteVorsorge/ZertifizierungAltersvorsorgeprodukte/ListeZertifikate/listezertifikate_node.html
- Stiftung Warentest: https://www.test.de/Altersvorsorgedepot-Riester-Vergleichsrechner-Zulagen-Steuervorteil-6353182-0/ und https://www.test.de/Altersvorsorgedepot-Preiskampf-der-Anbieter-ING-Trade-Republic-Smartbroker-6335719-0/
- Verbraucherzentrale: https://www.verbraucherzentrale.de/wissen/geld-versicherungen/altersvorsorge/das-neue-altersvorsorgedepot-in-3-minuten-verstehen-126897
- Trade Republic: https://traderepublic.com/de-de/altersvorsorgedepot
- Scalable Capital: https://de.scalable.capital/altersvorsorgedepot und FAQ https://de.scalable.capital/altersvorsorgedepot#faq
- Finanzen invest: https://www.finanzeninvest.de/altersvorsorgedepot/ und Pressemitteilungen https://www.finanzeninvest.de/presse/
- Amundi Prime Global UCITS ETF Acc (ETF210, IE0009DRDY20), Produktseite & KID: https://www.amundi.de/retail/product/view/IE0009DRDY20
- § 32a EStG: https://www.gesetze-im-internet.de/estg/__32a.html
- § 63 EStG (Kinder): https://www.gesetze-im-internet.de/estg/__63.html
- § 66 EStG (Höhe des Kindergeldes): https://www.gesetze-im-internet.de/estg/__66.html
- § 79 EStG (Kinderzulage): https://www.gesetze-im-internet.de/estg/__79.html
- SolzG: https://www.gesetze-im-internet.de/solzg_1995/__3.html

## Haftung

Keine Steuer- oder Anlageberatung. Anbieterkonditionen sind Ankündigungen und können sich zum Marktstart und danach ändern; Effektivkosten/PIB lagen noch nicht vor.
