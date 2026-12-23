# Dialog Swipe

Ein Browser-Spiel zur Frage „Wie gut passt der Text zu unserer Mission?“. Das Demo-Deck verwendet ausschließlich erfundene Texte und Werte.

1. Lesetempo auf 5–80 Zeichen pro Sekunde einstellen. Der Text erscheint Zeichen für Zeichen. Bei systemweit reduzierter Bewegung erscheint er sofort.
2. Auf der Wischleiste nach links (Ablehnen), rechts (Zustimmen) oder oben (Unsicher) wischen. Buttons und Pfeiltasten funktionieren ebenfalls.
3. Nach dem Urteil zeigt das Spiel die gespeicherten Werte für „Passt nicht“, „Passt teilweise“ und „Passt voll“. Verglichen wird nur ein klares Ja oder Nein mit einem eindeutigen Spitzenwert „Passt voll“ oder „Passt nicht“. „Unsicher“, „Passt teilweise“, Gleichstände und fehlende Werte zählen nicht zur Trefferquote.

## Eigene Karten

Über **Datei lokal öffnen** eine JSON-Datei auswählen. Erwartet wird `version: 1` und ein `cards`-Array mit eindeutiger `id`, `text`, optionalem `chapter` und optionalem `model.fit` (`nicht`, `teil`, `voll` als Anteile von 0 bis 1). Die Anwendung fragt Decision1 nicht erneut ab. Datei und Urteile bleiben im Arbeitsspeicher dieses Tabs. Beim Neuladen gehen sie verloren.

## Betrieb

GitHub Pages kann direkt aus dem Stamm von `main` veröffentlichen. Nur die öffentlichen Projektdateien veröffentlichen; private Decks niemals ins Repository legen. Falls das Spiel lokal per HTTP-Server getestet wird, nur die öffentlichen Projektdateien bereitstellen, nicht einen Ordner mit privaten Decks.

Tests: `node --test game.test.mjs`.
