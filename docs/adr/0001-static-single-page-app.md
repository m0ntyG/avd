# Statische Single-Page-App ohne Build

Der Rechner ist ein lokales Werkzeug ohne Server, Login oder Abhängigkeiten. Wir liefern eine statische HTML/CSS/JS-Seite (klassische Skripte, keine ES-Module wegen `file://`-CORS), die direkt geöffnet oder per `python3 -m http.server` bedient wird; Daten liegen in versionierten JS-Dateien, Zustand in URL-Parametern und localStorage. Ein Framework/Bundler hätte für Formulare, SVG-Chart und Tabellen keinen Nutzen und würde Offline-Betrieb sowie Tests erschweren.
