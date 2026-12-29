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

Opis budowy i zasady pracy są w `CLAUDE.md`, a plan w `ZADANIA.md`.

Dane mapy: © autorzy OpenStreetMap (ODbL), stan na 26.12.2026.
