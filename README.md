# Dialog Swipe

Ein Browser-Spiel zur Passung und Relevanz eines Texts für unsere Mission. Standardmäßig lädt das Spiel das zur Veröffentlichung freigegebene Missionsdeck. Wenn es nicht geladen werden kann, zeigt das Spiel einen Hinweis und bietet eine Demo mit erfundenen Inhalten an.

1. Lesetempo auf 5–80 Zeichen pro Sekunde einstellen. Der Text erscheint Zeichen für Zeichen. Bei systemweit reduzierter Bewegung erscheint er sofort.
2. Pro Karte zuerst die Passung und danach die Relevanz bewerten. Auf der Wischleiste nach links für die niedrigste Stufe, nach oben für die mittlere und nach rechts für die höchste wischen. Buttons und Pfeiltasten funktionieren ebenfalls.
3. Erst nach beiden Urteilen zeigt das Spiel die gespeicherten Wahrscheinlichkeiten für „Passt nicht“, „Passt teilweise“, „Passt voll“ und für „Nicht relevant“, „Weniger relevant“, „Sehr relevant“. Die Übereinstimmung wird je Dimension anhand des eindeutigen Spitzenwerts berechnet. Gleichstände und fehlende Werte zählen nicht zur Quote.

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

Nach der Anmeldung speichert das Spiel beide Urteile je Missionskarte unter der unveränderlichen GitHub-Nutzer-ID. Eine bereits gespeicherte Antwort wird nicht überschrieben. Beim Laden werden gespeicherte Karten übersprungen und die Übereinstimmungen beider Skalen angezeigt. Importierte Karten und Gasturteile werden nicht übertragen. Ausstehende Urteile erst nach der Speicherbestätigung als gespeichert betrachten.
