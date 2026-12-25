# Dialog Swipe

Ein Browser-Spiel zur persönlichen Wichtigkeit und öffentlichen Sichtbarkeit der Ideale. Das Missionsdeck nutzt `mission-scores-v3.json` ausschließlich für den Vergleich der Sichtbarkeit. Früher gespeicherte Urteile bleiben getrennt erhalten. Lokale Importe nutzen weiterhin die ursprünglichen Skalenbezeichnungen. Kann das Missionsdeck nicht geladen werden, erscheint eine Demo mit erfundenen Inhalten.

1. Der Text erscheint Zeichen für Zeichen. Doppeltippen, Doppelklick oder Enter im Textfeld lädt den Rest sofort; danach klappt dieselbe Aktion den Text aus oder ein. Das Lesetempo (5–80 Zeichen pro Sekunde) steht unten in den Einstellungen. Bei systemweit reduzierter Bewegung erscheint der Text sofort.
2. Nur im Urteilsbereich seitlich wischen: oberhalb der Trennlinie für den oberen Regler, darunter für den unteren. Alternativ die Regler direkt bedienen. Zum Abgeben den Aufwärtswisch im mittleren Bildschirmdrittel im Urteilsbereich beginnen oder „Abgeben“ tippen. Nach dem Vergleich unten rechts auf „Nächste Karte“ seitlich wischen oder tippen. Das Textfeld bleibt vertikal scrollbar.
   Beim seitlichen Ziehen bewegt sich der Marker sofort; der aktuelle Wert erscheint oberhalb der Skala.
   Hinter dem „i“ stehen Hilfe und Einstellungen. Ohne Modellmarker wird der Vergleich übersprungen, nicht die Karte. Optional wechselt das Spiel nach zwei sichtbaren Sekunden Vergleich automatisch zur nächsten Karte. Die GitHub-Bestätigung blockiert das Weiterblättern nicht.
3. Danach zeigen beide Skalen den eigenen Punkt. Nur bei der Sichtbarkeit erscheint ein Decision-1.1-Marker, wenn „Nicht beurteilbar“ nicht den höchsten Wert hat. Der Schwerpunkt ist der gewichtete Mittelwert der drei übrigen Kategorien bei 0, 50 und 100, normiert ohne „Nicht beurteilbar“. Alle vier Originalwahrscheinlichkeiten bleiben aufklappbar. Fälle ohne Modellmarker zählen nicht zum durchschnittlichen Abstand.

## Eigene Karten

Über **Datei lokal öffnen** eine JSON-Datei auswählen. Erwartet wird `version: 1` und ein `cards`-Array mit eindeutiger `id`, `text` und optionalem `chapter`. Die Wahrscheinlichkeiten stehen optional in `model.fit` (`nicht`, `teil`, `voll`) und `model.relevance` (`keine`, `gering`, `hoch`), jeweils als Anteile von 0 bis 1. Die Anwendung fragt Decision1 nicht erneut ab. Datei und Urteile bleiben im Arbeitsspeicher dieses Tabs. Beim Neuladen gehen sie verloren.

## Betrieb

GitHub Pages veröffentlicht aus dem Stamm von `main`. `mission-cards.json` enthält nur die freigegebenen Kapitel, Texte und Wahrscheinlichkeiten sowie neue Karten-IDs. Die Originaldatei und lokale Decks nicht veröffentlichen. Beim lokalen HTTP-Test nur die öffentlichen Projektdateien bereitstellen.

Tests: `node --test game.test.mjs worker/index.test.mjs`.

### Automatisches Speichern aktivieren

1. In `worker/` mit Wrangler bei Cloudflare anmelden (`npx wrangler login`) und `npx wrangler deploy` ausführen, um die `workers.dev`-Adresse zu erhalten.
2. Eine GitHub OAuth App mit der Seitenadresse als Homepage und `https://<worker>.workers.dev/callback` als Callback registrieren. Es werden keine zusätzlichen Nutzer-OAuth-Scopes angefordert.
3. Im Cloudflare-Dashboard oder mit `npx wrangler secret put <NAME>` die Worker-Secrets `OAUTH_CLIENT_ID`, `OAUTH_CLIENT_SECRET`, `SESSION_SECRET` (zufällig, mindestens 32 Bytes) und `RESULTS_TOKEN` hinterlegen. Letzteres ist ein Fine-grained GitHub-Token nur für das private `dialog-swipe-results`-Repository mit **Contents: Read and write**.
4. Nach Prüfung des Workers seine HTTPS-Adresse ohne abschließenden Slash in `meta[name="results-api"]` in `index.html` eintragen und die Seite veröffentlichen. Ohne diese Adresse bleibt der GitHub-Login ausgeblendet.

Nach der Anmeldung speichert das Spiel beide Punkte je Missionskarte unter der unveränderlichen GitHub-Nutzer-ID. Eine bereits gespeicherte Antwort wird nicht überschrieben. Beim Laden werden gespeicherte Karten übersprungen und die durchschnittlichen Abstände beider Skalen angezeigt. Alte Stufen werden dabei als 0, 50 bzw. 100 behandelt. Importierte Karten und Gasturteile werden nicht übertragen. Ausstehende Urteile erst nach der Speicherbestätigung als gespeichert betrachten.

Die Fortschrittsanzeige zeigt die Position der aktuellen Karte im vollständigen Deck, auch wenn bereits bewertete Karten übersprungen werden.

Erfolgreiche Abrufe und Synchronisierungen verlängern eine noch gültige Sitzung bei Bedarf. Spätestens 24 Stunden nach der GitHub-Anmeldung oder wenn die Sitzung vorher abläuft, muss die Anmeldung erneut bestätigt werden. Die lokal vorgemerkten Urteile werden danach automatisch synchronisiert.
Daneben steht, wie viele Bewertungen GitHub bestätigt hat. Lokal vorgemerkte oder noch nicht bestätigte Bewertungen erhöhen den Zähler nicht.

Abgegebene Urteile werden im Browser pro Konto, Runde und Karte gesichert und im Hintergrund mit GitHub synchronisiert, auch bei Rückkehr der Verbindung. Bei mehr als zehn ausstehenden Urteilen warnt der GitHub-Zähler. Nach dem ersten vollständigen Laden und einer erfolgreichen Anmeldung ist das Missionsdeck im selben Browser auch offline spielbar. Wenn weder Konto noch lokaler Spielstand geladen werden können, lässt sich der Abruf wiederholen oder der Gastmodus bewusst starten. Das Löschen der Browserdaten entfernt lokal vorgemerkte Urteile.
