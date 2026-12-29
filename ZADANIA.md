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
- Następny etap: własne modele z Blockbench na mapie. Model `.bbmodel` zamieniony na kostki (`Vol` w `landmarks.js`) dostaje kolizje, niszczenie i poziomy szczegółów tak jak zabytki. Ustawienie na mapie ma być zapisane w pliku danych, a nie w kodzie.
- Razem z tym: malowanie otworów w siatce tam, gdzie koliduje z modelem. Dziś otwory są w kodzie, w czterech listach: `skip` (budynki), `NODECK` (mosty), `NOFENCE` (płoty) i `NOTREE` (drzewa). Mają stać się jedną listą w danych. Otworu w terenie jeszcze nie ma, wycinają go tylko garaże i tunele.
- Edytor powstanie na bazie dema.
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
