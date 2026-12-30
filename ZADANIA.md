# Plan

## Teraz: garaże podziemne
- Immersyjny start i meta zleceń oraz punkt naprawy.
- Garaż wzorcowy ze zdjęć M jest gotowy do oceny: Inflancka 20 (`garages.js`). M ocenił(a) go dobrze; w niższej hali są dwa rzędy miejsc. Do potwierdzenia przez M: hala południowo-wschodnia (bez zdjęć, odbicie północno-zachodniej, więc też z dwoma rzędami).
- Potem 3–4 odtworzone ze zdjęć i danych od M (kandydaci: plac Wolności, rondo Kaponiera, Za Bramką, MTP), reszta z trzech wzorów: miejski, pod blokiem, pod galerią.
- W OpenStreetMap jest 250 oznaczonych wjazdów podziemnych i 243 bez typu. Obrysów prawie nie ma.
- Dziewięć obecnych garaży naziemnych jest w `courier.js` (`PL`).

## Mapa jako osobny projekt
M chce używać mapy w wielu projektach i sam(a) ją rozbudowywać.
- Zrobione: mapa wydzielona do `game/city/`, z własnym demem.
- Zrobione: edytor mapy (`game/city/editor.html`): modele z Blockbench, otwory w budynkach i ziemi, usuwanie pojedynczych obiektów, plik `data/edits.json`.
- Do sprawdzenia na prawdziwym modelu od M. Dotąd edytor widział tylko model próbny, napisany ręcznie według źródeł Blockbench.
- Pełny edytor świata, etapami. Projekt zatwierdzony przez M: https://claude.ai/artifact/XJ4PbNtLA6GayFXcLihKL7
  1. Fundament (format, identyfikatory, przeliczanie obiektów): zrobione.
  2. Atlas modeli i tekstur: zrobione, czeka na ocenę M. Etap 3 zaczynamy dopiero po niej.
  3. Teren, 4. Obiekty, 5. Drogi i chodniki, 6. Tory, światła i trasy, 7. Mosty i tunele, 8. Bryły, 9. Nowe dane OpenStreetMap i inne światy.
- Zostało z atlasu: przekroje ulic (razem z etapem 5), tekstury dachów i ziemi, wczytywanie z atlasu tylko modeli z okolicy (dziś wszystkie są w `edits.json`, warto przy kilkudziesięciu dużych).
- Do etapu 9 mapa zostaje na danych z 26.12.2026.
- Pomysły na dalej: otwór do wybranej wysokości, usuwanie mostów i torów w edytorze (trzeba je wydzielić z siatki kwadratu), ruch uliczny omijający modele i doły.
- Na końcu: osobne repozytorium z `game/city/`, `map/` i testami mapy. Większość testów mapy nadal uruchamia całą grę, trzeba je wtedy przenieść na demo.

## Potem: dalsze zmniejszanie liczby wywołań rysowania
- Zostały głównie dalekie budynki i teren (po jednym na kwadrat) oraz auto gracza (ok. 33 części).
- Pomysły: łączenie dalekich budynków z kilku kwadratów, jedna siatka auta, wyłączanie miasta pod ziemią.

## Znane uproszczenia
- Rozstaw filarów mostów Chrobrego, Mieszka I i Królowej Jadwigi jest przybliżony, mosty Berdychowskie są za niskie.
- Teren pochodzi z rzadkiej siatki. Lepszy byłby numeryczny model terenu z Geoportalu.
- Wydajność mierzona tylko programowym rysowaniem, nie na prawdziwej karcie.

## Zrobione
Miasto, ruch, niszczenie, kurier, 50 modeli zabytków i mostów, mapa z 26.12.2026, detale, poziomy szczegółów (LOD).
