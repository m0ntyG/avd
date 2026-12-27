# Netto-Endvermögen vergleicht AVD und ETF-Rest auf gleicher Basis

> Abgelöst durch ADR 0006: Seit 27.12.2026 wird nur das AVD berechnet; ETF-Anlagen außerhalb des AVD werden nicht modelliert.

Zielgröße des Rechners ist das gesamte Netto-Endvermögen im Budget (Sparrate × 12), nicht nur das AVD-Vermögen. Deshalb zählt der nicht ins AVD fließende Teil der Sparrate als ETF-Rest mit: Er wächst bis zum Rentenbeginn mit derselben Bruttorendite und wird am Ende nach Abgeltungsteuer inkl. 30 % Teilfreistellung (18,4625 % auf Gewinne) besteuert. Ohne diesen Baustein würde der Rechner AVD-Beiträge systematisch überschätzen, weil der entgangene ETF-Rest mit 0 € bewertet würde.

Das Restkapital einer vereinfachten Leibrente am Ende des Auszahlzeitraums wird nachgelagert besteuert (einmalige Besteuerung im Jahr nach Ende, mit 102 € Werbungskostenpauschbetrag), statt steuerfrei ins Terminalvermögen zu zählen. Günstigerprüfung und Auszahlungssteuer nutzen dieselbe Hilfsfunktion `payoutTax`; die gesetzlichen Parameter (Mindestbeitrag, Höchstbeitrag, Zulagen, Bonus) liegen zentral in `data.deduction`.

Bewusst nicht modelliert: unterschiedliche Broker je Depot (gleiche Konditionen für A und B) und Umschichtungen bestehender ETF-Bestände (nur die laufende Sparrate wird verteilt). Beides steht als Vereinfachung in `README.md` und im Footer der App.
