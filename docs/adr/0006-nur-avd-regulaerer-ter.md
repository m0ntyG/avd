# Nur AVD berechnen, regulären TER ansetzen

Der Rechner berechnet ausschließlich das Altersvorsorgedepot. Die Sparrate ist die **AVD-Sparrate** und begrenzt die AVD-Beiträge (Sparrate × 12); ein ETF-Rest außerhalb des AVD, bestehende ETF-Bestände oder Umschichtungen werden nicht modelliert. Die Zielgröße Netto-Endvermögen ist damit das AVD-Netto-Endvermögen aus Netto-Auszahlungen, Terminalvermögen nach Steuern und Steuererstattungstopf nach Steuern. ADR 0005 (inkl. ETF-Rest) ist abgelöst.

Bei den Broker-Konditionen werden keine befristeten 0-%-Aktionen angesetzt: Scalable rechnet mit 0,15 % TER, Finanzen invest mit 0,09 % TER, Trade Republic mit 0 % Produktkosten für dauerhaft ausgewiesene ausgewählte ETFs. Die alten Erstattungsfelder (`refundPct`, `refundUntilYear`) entfallen aus Daten, UI und Normalisierung; alte gespeicherte Werte werden ignoriert.
