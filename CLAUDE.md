# Zasady i budowa projektu

Odpowiadamy po polsku. Artefakt z grą: https://claude.ai/artifact/9UEcK4dKkCy6CqyYfkdhGG (slug `449693ea-d0f7-4736-844c-2f219c77a5e5`). Pliki w artefakcie to zawartość `gra/` bez `package.json`.

## Założenia gry
- Model lotu jak w GTA San Andreas z kodem na latające auta: auto umie stać w powietrzu, samo się poziomuje, ma odczuwalny środek masy. Q/E to odchylenie.
- Wszystko z kostek: miasto, wrogowie, zabytki. Wszystko da się rozbić.
- Tryb kuriera: jazda z A do B, zawsze ktoś ściga, ulepszenia dochodzą po jednym (działko, potem turbo). Pierwsze zlecenie jest krótkie i zaczyna się od koperty na ulicy. Im bliżej celu, tym trudniej.
- Garaże są startem, metą i miejscem naprawy.
- Telefon nie jest celem.
- Ma to przypominać prawdziwy Poznań, a wydajność na komputerze użytkownika jest dziś dobra i ma taka zostać.

## Układ współrzędnych
- Metry od Starego Rynku (52.4083, 16.9340): x na wschód, z na południe. Wysokość względem 52 m n.p.m., woda Warty ma 0.
- Świat gry = metry × K (SK, domyślnie 1,3).
- Kwadraty 500 m, promień danych 9000 m, 81 plików `poznan/rI_J.json` po 4×4 kwadraty i `ruch.json` z siecią ulic.

## Pliki gry
| Plik | Rola |
|---|---|
| `index.html` | silnik, model jazdy i lotu, sterowanie, interfejs |
| `city.js` | doczytywanie kwadratów, kolizje, niszczenie, drobne obiekty |
| `tile.js` | geometria i tekstura jednego kwadratu, działa w `city-worker.js` |
| `traffic.js` | ruch uliczny, tramwaje, pociągi |
| `combat.js` | wrogowie, pociski, tryby |
| `courier.js` | zlecenia, garaże, nawigacja (`PL` = garaże, `JOBS` = zlecenia) |
| `clouds.js`, `voxel.js` | chmury; kostkowanie siatek i odłamki |
| `zabytki.js` | silnik modeli (`Vol`), paleta, pierwsze zabytki |
| `zabytki2.js`, `zabytki3.js` | dalsze modele, w `zabytki3.js` chlebak, Posnania, Bałtyk, Altum, Arena |
| `zabytki-widok.js` | pokazywanie, kolizje i walenie się modeli |
| `mosty.js`, `mosty-dane.js` | mosty z własnym modelem; dane generuje `mapa/dane.py` |
| `detale.js` | 32 rodzaje drobiazgów |

### Klucze w danych kwadratu
`b` budynki, `r` drogi, `l` zieleń i place, `w` woda, `t` drzewa, `k` pasy na przęsłach (10. pole = leży na płycie), `m` płyty mostów, `q` filary, `h` teren, `f` płoty, `p` ławki, kosze i słupy, `z` detale `[rodzaj, x, z, kąt]`, `d` wysokości rzeczy stojących na mostach, `o` latarnie, `s` sygnalizacja, `u` przystanki, `c` auta, `x` przejścia, `e` linie energetyczne, `n` nazwy.

### Nowy model
Funkcja zwraca `Vol(...).finish(h)`, a wpis w `SITES3` podaje środek, oś `a`, promień `r`, budynki do pominięcia `skip` i wieże do zwalenia `tow`. `gl` to gładka powierzchnia pod koła, bo stopnie kostek zatrzymują auto. Duże obrysy wypełniaj `bryla`, nie `Vol.poly`.

## Przeliczanie mapy
1. `pip install -r mapa/requirements.txt`, potem w `mapa/`: `gcc -O3 -shared -fPIC burn.c -o burn.so -lm`.
2. Do `mapa/` wrzuć `poznan.osm.pbf` (wycinek BBBike, ok. 43 MB, nie trzymamy go w repo).
3. `python3 prep.py` (ok. 2,5 min) tworzy `out/`. Woła `ruch.py` i `detale.py`.
4. `python3 dane.py` odświeża `gra/mosty-dane.js`.
5. W `testy/`: `node czysc.mjs ../mapa/out` usuwa drobiazgi stojące w modelach.
6. Skopiuj `mapa/out` do `gra/poznan`.

Rozkład krzaków zależy od przebiegu, więc po zmianie w kolejności losowań drzewa mogą stanąć w modelu. Sprawdza to `pr.mjs`, a wyjątki są w `NOTREE`.

## Testy
`cd testy && npm install`, potem `bash t.sh NAZWA`:
- `fin`: trzy zlecenia do garażu; `reg`: trasy, pościg, wyspa; `ga`: garaże
- `m2`: zrzuty z `views.mjs` do `wynik/n_*.jpg` (`T=2` = noc); `z3`: jazda, lądowanie i walenie z `cases.mjs`; `dbg`: przejazd po mostach
- `pf`: trójkąty i wywołania rysowania; `brk`: rozbijanie detali
- bez przeglądarki: `node bt.mjs [modele]` rozmiary, `node sk2.mjs ../gra/poznan/` budynki wchodzące w modele, `node rd.mjs [modele]` drogi i tory przez modele, `node pr.mjs ../gra/poznan/` rzeczy w modelach, `node gb.mjs` garaże w budynkach

Po większej zmianie: `fin`, `reg` i zrzuty miejsc, których dotyczyła.
