# Latające auto

Przeglądarkowa gra 3D: latające auto nad Poznaniem z kostek. three.js 0.170, zwykłe moduły ES, bez kroku budowania.

- `game/`: cała gra. `index.html` jest punktem startu.
- `game/city/`: mapa Poznania z kostek, niezależna od gry. Ma własne demo (`game/city/index.html`), a dane miasta są w `game/city/data/`.
- `map/`: skrypty, które robią `game/city/data/` z pliku OpenStreetMap.
- `tests/`: testy i zrzuty ekranu w Chrome bez okna.

## Uruchomienie

    cd game && python3 -m http.server 8000

Potem otwórz http://localhost:8000. Otwarcie samego pliku z dysku nie zadziała, bo moduły i worker potrzebują serwera.

## Publikacja

Gra jest wystawiana na https://siarko.github.io/poznan-courier/. Robi to `.github/workflows/pages.yml` po każdej zmianie w `game/` na gałęzi `main`. W ustawieniach repozytorium (Settings > Pages) źródłem musi być „GitHub Actions”.

## Mapa w innym projekcie

Skopiuj `game/city/` i dodaj three.js 0.170 pod nazwą `three` w `importmap`. Najkrótszy pełny przykład to `game/city/index.html`, a opcje `createMap` są opisane w `game/city/map.js`.

## Własne modele na mapie

1. Zrób model w Blockbench i zapisz projekt `.bbmodel` z osadzonymi teksturami. 16 jednostek to 1 metr, poziom 0 to ziemia.
2. Otwórz edytor: https://siarko.github.io/poznan-courier/preview/city/editor.html albo `city/editor.html` na własnym serwerze.
3. Wczytaj model, ustaw go i wytnij pod nim otwór. „Pobierz zmiany” zapisuje plik `edits.json`.
4. Podmień nim `game/city/data/edits.json`. Od tej chwili zmiany widać w grze i w demie mapy.

Opis budowy i zasady pracy są w `CLAUDE.md`, a plan w `ZADANIA.md`.

Dane mapy: © autorzy OpenStreetMap (ODbL), stan na 26.12.2026.
