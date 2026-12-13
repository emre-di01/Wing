# Wing – Airline-Simulation

Singleplayer-Browserspiel: eine Airline vom ersten Flugzeug zum weltweiten Netz aufbauen, mit einer Wirtschaft nach echten Airline-Logiken. Grundlage ist das Game Design Document „Airline-Simulation – Game Design Document“.

## Stand: spielbarer Prototyp

- Weltkarte (MapLibre GL JS, Kacheln von OpenFreeMap) mit 396 Flughäfen weltweit und Großkreisrouten
- Nachfrage nach dem Gravitationsmodell aus dem GDD:
  `D_ij = k · (P_i·W_i)^α · (P_j·W_j)^α / d_ij^β · S_ij(t)`, dazu Länderfaktoren (Diaspora, z. B. DE–TR)
- Saisonprofile (Standard, Sommer- und Winterziele) je Monat
- Luftverkehrs-Anteil nach Distanz: unter 150 km keine Nachfrage (Bahn, Auto, Nachbarflughäfen derselben Stadt), bis 700 km linear ansteigend. Ausnahme Inselstrecken (z. B. Barcelona–Palma): dort immer voller Anteil, Inselgruppen in `src/config/demand.json`
- 10 Flugzeugtypen mit Prüfung von Reichweite und Pistenlänge
- **Routen-GuV pro Woche:** Flugzeug, Umläufe pro Woche und Ticketpreis wählen; Ergebnis mit Auslastung, Break-even-Auslastung, RASK und CASK, Kosten nach den Arten aus dem GDD (Treibstoff, Flughafengebühren, Flugsicherung, Crew, Wartung, Passagierservice, Leasing, Versicherung und Overhead) und ein Flugzeugvergleich
- **Spiel mit Wochenzyklus:** Szenario wählen (Startup, Mittelgroß, Frei), Basis eröffnen, Flugzeuge kaufen oder leasen, Strecken eröffnen, Flugzeuge mit Umläufen zuweisen, Ticketpreis setzen und „Nächste Woche“ drücken. Wochenbericht mit GuV und Kasse getrennt, Prognose je Strecke, Spielstand im Browser (localStorage)
- Responsiv für PC und Handy

## Starten

Voraussetzung: Node.js (über nvm installiert).

```bash
npm install
npm run dev      # Entwicklungsserver auf http://localhost:5173
npm test         # Unit-Tests der Engine (Vitest)
npm run build    # Produktions-Build nach dist/
```

## Aufbau

| Ordner | Inhalt |
| --- | --- |
| `src/engine/` | Simulation in reinem TypeScript, ohne React: Geo-Rechnung, Nachfrage, Flugzeuge, Kosten |
| `src/engine/game/` | Spielregeln: Spielstand, Aktionen, Wochen-Simulation, Speichern. Reine Funktionen, ohne React |
| `src/data/` | Flughäfen (erzeugt), BIP pro Kopf je Land und Flugzeugtypen als JSON |
| `data-src/airportSelection.csv` | Von Hand gepflegte Flughafen-Auswahl: IATA-Code, deutscher Name, Einwohner im Einzugsgebiet, Saison |
| `scripts/build-airports.mjs` | Erzeugt `src/data/airports.json` aus OurAirports und der Auswahl |
| `src/config/` | Stellschrauben: `demand.json` (k, α, β, Saisonprofile, Länderfaktoren, Inselgruppen) und `costs.json` (Kerosinpreis, Gebühren, Crew, Wartung, Leasing, Preismodell) und `game.json` (Szenarien, Startdatum, Basen, Flottenregeln, Zinsen) |
| `src/ui/` | React-Komponenten (Weltkarte, Planer, Spiel) |

Alle Zahlen liegen in `src/data/` und `src/config/`, nicht im Code.

## Kosten und Preis

Die Kostenarten folgen dem GDD (`src/engine/costs.ts`, Sätze in `src/config/costs.json`). Alle Beträge sind grobe Startwerte (Stand 13.12.2026), keine Marktdaten. Zwei Platzhalter ersetzen Teile, die erst später kommen:

- **Preiseffekt:** Referenzpreis nach Distanz; bei diesem Preis entspricht die Nachfrage dem Gravitationsmodell, darüber oder darunter skaliert sie mit (Preis / Referenzpreis)^(−1,3). Ersatz für das Logit-Modell der Alpha-Phase.
- **Marktanteil des Spielers:** 20 % der Marktnachfrage, gewichtet mit der Frequenz (Umläufe / (Umläufe + 2)). Ersatz für die KI-Konkurrenz der Alpha-Phase.

Flughafen-Größenklassen kommen vorerst aus den Einwohnern im Einzugsgebiet, weil es keine Passagierzahlen je Flughafen gibt. Die Zahl der benötigten Flugzeuge folgt aus Umläufen, Blockzeit, Bodenzeit und maximal 11 Blockstunden pro Tag; Leasing, Versicherung und Overhead fallen je Flugzeug an.

## Spielregeln

Die Zahlen stehen in `src/config/game.json` und sind grobe Startwerte, keine Marktdaten.

- **Wochenzyklus:** Startdatum 4. Januar 2027, jede Woche ein Schritt. Der Monat der Woche bestimmt die Saison. `simulateWeek(state)` ist eine reine Funktion: gleicher Zustand ergibt gleiches Ergebnis.
- **Kosten getrennt:** Eine Strecke trägt nur die Kosten, die mit den Flügen anfallen (Treibstoff, Gebühren, Flugsicherung, Crew, Wartung, Passagierservice). Leasing, Versicherung und Overhead fallen je Flugzeug genau einmal an, egal auf wie vielen Strecken es fliegt. Basiskosten und Zinsen gehören zur Airline. Der Planer und das Spiel benutzen dieselbe Streckenrechnung (`routeWeek`).
- **Strecken:** Der Schlüssel ist das sortierte Flughafenpaar (FRA–IST = IST–FRA). Eine Seite muss eine eigene Basis sein. Mehrere Flugzeuge, auch verschiedene Typen, können eine Strecke bedienen; Nachfrage und Frequenzgewicht richten sich nach den Umläufen der ganzen Strecke. Ein Flugzeug darf pro Woche höchstens 77 Stunden gebunden sein (11 h pro Tag), summiert über alle seine Strecken.
- **Kasse und GuV getrennt:** Kauf ist ein Geldabfluss, in der GuV erscheint nur die lineare Abschreibung (20 Jahre bis 20 % Restwert). Leasing braucht eine Kaution von 2 Monatsraten; sie verfällt bei Rückgabe vor 26 Wochen. Der Wochenbericht zeigt Betriebsergebnis und Kassenänderung getrennt.
- **Käufe nur mit vorhandenem Geld:** Der Kreditrahmen (Mittelgroß) fängt nur laufende Verluste auf und kostet 9 % Zinsen auf das Minus.
- **Zahlungsunfähigkeit:** Wahl beim Start. „Spielende“ beendet das Spiel. „Notkredit mit Strafe“ füllt die Kasse bis zum Kreditrahmen auf, 25 % des Kredits kosten Strafe; Notkredite verzinsen sich und lassen sich zurückzahlen.
- **Spielstand:** Reines JSON, das nur auf Kennungen verweist (Typ-ID, IATA-Code), mit Versionsfeld. Ein kaputter Spielstand ergibt eine Meldung statt eines Absturzes.
- **Noch nicht enthalten:** Ausbaustufen der Basen, Slots, ACMI, gebrauchte Flugzeuge, KI-Konkurrenz, Echtzeit-Modi.

## Nachfrage-Kalibrierung

Die Parameter in `src/config/demand.json` sind an echten Passagierzahlen von [Eurostat](https://ec.europa.eu/eurostat) (Datensätze `avia_par_de/fr/es/it/nl`, 2024) angepasst. Die abgeleitete Referenzliste liegt in `data-src/referenceRoutes.json` (Erzeugung: `scripts/build-reference-routes.mjs`, Download-Befehl im Skriptkopf). Typische Abweichung des Modells etwa Faktor 1,7. `src/engine/calibration.test.ts` hält das fest; mit `DEBUG_CALIBRATION=/pfad/datei.txt npx vitest run src/engine/calibration` schreibt es die Top 25 der Strecken in eine Datei.

Wichtig: Eurostat kennt nur tatsächlich beflogene Strecken. Der Fit zeigt deshalb eher einen Mindest-Markt, und er zieht α und β nach unten (die Marktgröße erklärt die beflogenen Strecken schwach).

## Flughafendaten aktualisieren

Koordinaten und Pistenlängen kommen von [OurAirports](https://ourairports.com/data/) (Public Domain). Die CSV-Dateien liegen nicht im Projekt; zum Neuerzeugen herunterladen und das Skript aufrufen:

```bash
curl -LO https://davidmegginson.github.io/ourairports-data/airports.csv
curl -LO https://davidmegginson.github.io/ourairports-data/runways.csv
node scripts/build-airports.mjs airports.csv runways.csv
```

OurAirports hat keine Passagierzahlen. Die Auswahl in `data-src/airportSelection.csv` ist deshalb von Hand nach ungefährer Größe getroffen. Einwohner im Einzugsgebiet und BIP pro Kopf (`src/data/countries.json`) sind Näherungswerte. Bei Städten mit mehreren Flughäfen ist die Einwohnerzahl auf die Flughäfen aufgeteilt. Das Skript bricht ab, wenn ein Code fehlt, keinen Linienverkehr hat oder ein Land in `countries.json` fehlt.

## Offene Punkte

- Einwohner und BIP pro Kopf aus GeoNames und Weltbank-Daten übernehmen statt Näherungswerte
- Nachfrage weiter kalibrieren: bisher nur an Eurostat-Strecken ab und in Europa (2024) angepasst, ohne US-Inland und Asien (US BTS T-100 lässt sich nur über ein Web-Formular laden). Bekannte Schwächen: Inselstrecken fallen trotz Ausnahme noch etwa Faktor 1,6 zu niedrig aus (Barcelona–Palma ca. 1.500 statt 6.400 Passagiere pro Tag); Drehkreuz-Strecken (Umsteiger) zu niedrig; Indien-Strecken zu niedrig
- Kostensätze gegen echte Airline-Zahlen prüfen (CASK-Vergleiche nach Flugzeugtyp und Streckenlänge); Flughafengebühren je Flughafen statt nach Größenklasse
- Spielregeln ausbalancieren (Startkapital, Basis- und Leasingkosten) und die Prognose gegen echte Airline-Zahlen prüfen
- Nächste Bausteine aus dem GDD: Konkurrenz mit Logit-Marktanteil (ersetzt den festen 20-%-Anteil), Slots, Ausbaustufen, gebrauchte Flugzeuge
