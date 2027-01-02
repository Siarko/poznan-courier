# Zasady i budowa projektu

Odpowiadamy po polsku.

## Język i komentarze
- Kod jest po angielsku: nazwy plików i katalogów, identyfikatory, komentarze, komunikaty testów i skryptów. Nazwy własne miejsc zostają (`rocha`, `jezyce`, `okraglak`).
- Po polsku są: zarządzanie projektem (dokumenty, zadania, opisy commitów i pull requestów) oraz teksty, które widzi gracz.
- Komentarz ma prawo bytu tylko wtedy, gdy wnosi informację, której nie da się wyczytać z kodu: jednostki, układ danych, źródło wartości, powód nieoczywistej decyzji. Każdy inny usuwamy.
- Klucze `localStorage` (`auto-…`) zostają po polsku, bo ich zmiana skasowałaby graczom zapisy.

## Branche
- Pracujemy na branchach feature i release. `main` to wersja opublikowana: każda zmiana w `game/` na `main` trafia od razu na stronę gry.
- Najnowszy release jest do sprawdzenia przed scaleniem pod https://siarko.github.io/poznan-courier/preview/, aktualizuje go każda zmiana w `game/` na release. Podgląd ma osobne zapisy gry (`storage.js`), więc w kodzie gry nie używamy `localStorage` bezpośrednio.
- Release (`release/RRRR-MM-DD`) powstaje z `main`. Feature powstaje z bieżącego release i jego PR idzie do tego release, nigdy prosto do `main`.
- Claude sam scala feature do release oraz tworzy i usuwa branche.
- Release do `main` scala tylko M. Claude przygotowuje PR.
- Hotfix powstaje z `main`. Claude może go scalić sam, ale dopiero gdy M to potwierdzi. Potem hotfix trafia też do bieżącego release.

## Artefakt
Artefakt z grą: https://claude.ai/artifact/9UEcK4dKkCy6CqyYfkdhGG (slug `449693ea-d0f7-4736-844c-2f219c77a5e5`). Pliki w artefakcie to zawartość `game/` bez `package.json`, razem z katalogiem `city/`.

## Założenia gry
- Model lotu jak w GTA San Andreas z kodem na latające auta: auto umie stać w powietrzu, samo się poziomuje, ma odczuwalny środek masy. Q/E to odchylenie. Wyjątek od San Andreas (życzenie M): S w locie hamuje do ok. 62 km/h, a po puszczeniu auto trzyma prędkość i leci poziomo, dopóki nie dostanie W albo turbo. Kto nie używa S, leci dokładnie jak wcześniej.
- Wszystko z kostek: miasto, wrogowie, zabytki. Wszystko da się rozbić.
- Tryb kuriera: jazda z A do B, zawsze ktoś ściga, ulepszenia dochodzą po jednym (działko, potem turbo). Pierwsze zlecenie jest krótkie i zaczyna się od koperty na ulicy. Im bliżej celu, tym trudniej.
- Garaże są startem, metą i miejscem naprawy.
- Telefon nie jest celem.
- Ma to przypominać prawdziwy Poznań, a wydajność na komputerze użytkownika jest dziś dobra i ma taka zostać.

## Układ współrzędnych
- Metry od Starego Rynku (52.4083, 16.9340): x na wschód, z na południe. Wysokość względem 52 m n.p.m., woda Warty ma 0.
- Świat gry = metry × K (SK, domyślnie 1,3).
- Kwadraty 500 m, promień danych 9000 m, 81 plików `city/data/rI_J.json` po 4×4 kwadraty, `traffic.json` z siecią ulic, `signals.json` z liniami zatrzymania, sygnalizatorami i przejazdami przez tory oraz `flow.json` z natężeniem ruchu na nich (dziesiątki aut na dobę, dwie liczby na odcinek: zgodnie z jego kierunkiem i przeciwnie).

## Podział na mapę i grę
`game/city/` to mapa Poznania do użycia w innych projektach, reszta `game/` to gra. Decyzja M z 2026-12-29: mapa ma w przyszłości trafić do własnego repozytorium razem z `map/` i narzędziami do edycji.
- Mapa nie importuje niczego spoza `game/city/` (sprawdza to `node city.mjs`). Gra korzysta z mapy przez `createMap` w `map.js` i dostaje od niej zdarzenia (`effects`): punkty, napisy i dźwięki należą do gry.
- Ruch uliczny i garaże podziemne to warstwy: `traffic: false` i `garages: false` je wyłączają. Bez garaży ulica nad nimi jest cała.
- Światło, niebo i pory dnia (`sky.js`) oraz woda (`water.js`) są osobno, bo projekt może mieć własne.
- `game/city/index.html` to demo samej mapy: https://siarko.github.io/poznan-courier/preview/city/. Tam sprawdzaj zmiany mapy, które nie dotyczą gry. Edytor mapy jest obok: `editor.html`.

### Pliki gry (`game/`)
| Plik | Rola |
|---|---|
| `index.html` | silnik, model jazdy i lotu, sterowanie, interfejs, wyspa |
| `combat.js` | wrogowie, pociski, tryby |
| `rack.js` | szuflady z rakietami po bokach auta i model rakiety gracza |
| `courier.js` | zlecenia, garaże, nawigacja (`PL` = garaże, `JOBS` = zlecenia) |
| `profiler.js` | profiler (klawisz B): czas procesora i karty, przycięcia z przyczyną. Doczytywany przy włączeniu, podmienia mierzone funkcje i oddaje je po wyłączeniu |
| `storage.js` | zapisy gry, osobne dla podglądu release |

### Pliki mapy (`game/city/`)
| Plik | Rola |
|---|---|
| `map.js` | wejście: `createMap` łączy miasto, ruch i garaże |
| `index.html` | demo: pory dnia, warstwy, siatka, wybuch pod X |
| `editor.html`, `editor/` | edytor świata, podział na pliki niżej |
| `atlas-worker.js`, `thumb.js` | miniatury modeli do atlasu, rysowane bez karty graficznej |
| `wall-textures.js` | tekstury ścian z atlasu na karcie graficznej: warstwa na teksturę, 256 × 256 px |
| `built-textures.js` | tekstury rysowane kodem: klucze `built:…` ścian, dachów i nawierzchni |
| `surface.js` | układ współrzędnych tekstury na ścianie i dachu, wspólny dla kwadratu i edytora |
| `viewer.js` | wspólna podstawa dema i edytora: scena, wolna kamera, szukanie punktu pod kursorem |
| `highlight.js` | podświetlenie w edytorze: barwi wszystko w zasięgu narzędzia (bufor szablonu), różowe = zniknie, niebieskie = wróci |
| `bbmodel.js` | `.bbmodel` → kostki (`parse`, `loadTextures`, `voxelize`) |
| `data-source.js` | skąd mapa bierze pliki: `data/`, inny katalog albo `blank:WYSOKOŚĆ` (pusty świat bez plików); `readData` zamiast `fetch` |
| `carry.js` | przeniesienie zmian na nowsze dane OpenStreetMap; działa na stronie i w node |
| `edits.js` | zmiany z edytora: modele dopisywane do `SITES`, maski otworów, format pliku; działa na stronie i w workerze |
| `world.js` | obiekty świata ze stałymi identyfikatorami, odczyt bazy, przeliczanie obiektów na wiersze kwadratu; działa na stronie, w workerze i w node |
| `pose.js` | położenie obiektu: kąty i skala → macierz obrotu, kąty z macierzy, obrys przechylonej bryły; bez three.js |
| `building-model.js` | budynek → kostki modelu z atlasu, z tej samej geometrii i tekstur, które rysuje `tile.js` |
| `earcut.js` | biblioteka do dzielenia dachów na trójkąty, wersja 3.3.0 bez zmian (tylko ona daje te same trójkąty co skrypty w Pythonie) |
| `relief.js` | teren zmieniony ręcznie i pomalowana ziemia: kawałki 50 m, wysokość po zmianach, zapis; działa na stronie, w workerze i w node |
| `cut-view.js` | wygląd i kolizje otworów: wycinanie w shaderze, doły, ściany przeciętych budynków |
| `roads.js` | ulice, ścieżki i tory jako krzywe: przekrój, przebieg, wiersze `r`, `rt`, `st` w kwadratach po zmianach; bez three.js |
| `street-kinds.js` | rodzaje dróg: gotowe przekroje (`STREETS`) i własne (`kinds`) |
| `crossroads.js` | skrzyżowanie jako obiekt: format, obrys, co na nim leży, sprawdzanie; kształt liczy `editor/auto.js` albo `paving.js`. `junctions.js` to co innego: skrzyżowania ruchu ulicznego |
| `paving.js` | nawierzchnia z połączeń pasów („pas do pasa”): format połączeń, łuki, wyspy, chodniki, linie, przejścia, tory i wysokości; bez three.js |
| `paved-traffic.js` | połączenia pas do pasa w postaci, której używa ruch: reguły jak ręczne łuki, podziały linii, tory, skrzyżowania dla aut; bez three.js |
| `outlines.js` | obrysy odczytane z siatki odległości, używa ich `paving.js`; bez three.js |
| `widening.js` | poszerzenia i zwężenia: z której strony przybywa pas, przesunięcie jezdni względem linii, przejście pas po pasie (w jednej krzywej i między osobnymi); bez three.js |
| `slips.js` | łącznica dołączona do pasa: łuk na środek pasa, klin, połączenia pasów z tego wynikające; bez three.js |
| `decks.js` | mosty jako obiekty i wszystko, co leży ponad ziemią: płyta mostu, wysokość ulicy na niej, przęsła zmienionych ulic z krawędziami i linie (`k`), filary; bez three.js |
| `bridge-styles.js`, `bridge-look.js` | style mostów: wbudowane (`SPANS`) i własne (`spans`); rysowanie przęsła i filara w stylu |
| `markings.js` | linie na jezdni (`y`) po zmianie ulic; ta sama reguła co w `map/junctions.mjs`, zmieniaj obie naraz |
| `tunnels.js`, `tunnel-view.js`, `tunnel-styles.js` | tunele z edytora: krzywa z przekrojami, części pod ziemią i otwarte, wykop; siatka i kolizje; style odcinków i zakończeń, wbudowane i własne |
| `reopen.js` | kwadrat bez tuneli z mapy, które zmieniono albo usunięto: bez rur i murów, z zasypanym wykopem; działa w workerze i na stronie |
| `voxels.js` | edycja kostek: siatka, która rośnie na boki, pędzle, malowanie teksturą (`weave`), cofanie, zapis kształtu; bez three.js |
| `voxel-mesh.js` | model z atlasu jako prostokąty do wbudowania w inną siatkę (słupy i portale tuneli); bez three.js |
| `examples/` | model i tekstura próbna, używa ich też test `editor` |
| `sky.js`, `water.js` | słońce, niebo, odbicia i pory dnia (`TIMES`); woda |
| `batch.js` | składanie brył z trójkątów (`Batch`, `M4`, `CYL`) |
| `solids.js` | czy punkt leży w bryle zwróconej przez `city.near` |
| `data/` | dane miasta z `map/` |
| `city.js` | doczytywanie kwadratów, kolizje, niszczenie, drobne obiekty |
| `tile.js` | geometria i tekstura jednego kwadratu, działa w `city-worker.js` |
| `terrain-mesh.js` | siatka terenu: rzadka na płaskim, gęsta przy nierównościach i lejach; cztery poziomy (`TOLERANCE`), progi odległości w `TERRAIN_LOD` w `city.js` |
| `lod.js` | poziomy szczegółów: `IndexLevel` wybiera części jednej siatki (budynki, zabytki), `Pool` rysuje jednym wywołaniem ten sam model z całego miasta (drzewa, detale, auta), `buildKit` łączy kilka modeli w jeden. Progi w `FADE` w `city.js` (jednostki świata gry) |
| `traffic.js` | ruch uliczny, tramwaje, pociągi |
| `flow.js` | ile aut ma być na której ulicy o danej godzinie (`HOURS`), wybór skrętów, omijanie ślepych ulic |
| `junctions.js` | skrzyżowania: które węzły sieci tworzą jedno, tory przejazdu i ich kolizje, fazy świateł, pierwszeństwo, pasy ruchu |
| `network.js` | sieć ruchu po zmianach z edytora: usuwa dawne ulice, dodaje nowe, przelicza światła, sygnalizatory i trasy autobusów i tramwajów; bez three.js |
| `navigation.js`, `routing.js` | sieć dla gier (`map.network`); szukanie najbliższej drogi i trasy, jazda po trasie, odległość do jednego miejsca dla wielu goniących; bez three.js |
| `street-network.js` | wczytanie ulic i linii z `traffic.json` razem ze zmianami z edytora, wspólne dla ruchu i tras |
| `transit.js`, `transit-worker.js` | przystanki i linie autobusów, tramwajów i pociągów: odczyt `transit.json` ze zmianami, przebieg przez wskazane punkty, objazd zamkniętej części, miejsca postoju; te same linie dla edytora liczone w workerze; bez three.js |
| `graph-source.js` | pełna sieć policzona raz dla listy zmian: na stronie w osobnym workerze, w workerze i w node na miejscu |
| `rules.js` | ręczne reguły sieci ruchu i ich nakładanie na obie sieci; bez three.js |
| `squares.js` | place, perony i szerokie chodniki jako obszary, po których chodzi się swobodnie: odczyt, linie przez środek, najkrótsza droga wokół przeszkód; bez three.js |
| `walkers.js` | piesi i rowerzyści na próbę w demie (`?people=1`), przykład użycia `map.network`; gra ich nie ma |
| `laws.js` | przepisy z OpenStreetMap: prędkości, zakazy wjazdu i skrętu, rower pod prąd, strzałki na pasach; bez three.js |
| `lane-links.js` | jak pasy przechodzą przez węzły pełnej sieci: skręty, zwężenia, poszerzenia, zwrotnice; łuki dla widoku i dla gier, bez three.js |
| `manual-links.js` | połączenia pasów ułożone ręcznie: zapis, miejsce w obu sieciach, kształt łuku, dla ruchu krótkie uliczki z pasa na pas; bez three.js |
| `graph.js`, `graph-worker.js` | sieć wszystkiego, co się porusza: węzły i odcinki z pasami, kto może którędy, odcięte części i przerwy; liczona z krzywych, bez three.js. `network.js` to co innego: sieć aut w grze |
| `signal-rules.js` | linie zatrzymania, miejsca sygnalizatorów i przejazdy tras przez skrzyżowania; te same reguły dla całej mapy (`map/signals.mjs`) i dla zmienionych miejsc (`network.js`) |
| `signals.js` | lampy sygnalizatorów: jedno wywołanie rysowania, kolor liczy karta graficzna |
| `fleet.js` | rodzaje pojazdów w ruchu: tabela `FLEET` (udziały według klasy ulicy, wymiary, odporność) i ich modele |
| `garages.js` | garaże podziemne: plan (`plan()` i funkcja na każdy garaż w `GARAGES`), wysokość podłogi, wycięcie rampy z danych mapy; bez three.js, bo używa go też `city-worker.js` |
| `garage-view.js` | bryły i kolizje garażu, światło jarzeniówek, brama, zarys na radarze |
| `clouds.js`, `voxel.js` | chmury; kostkowanie siatek i odłamki |
| `wireframe.js` | podgląd siatki trójkątów (klawisz G) |
| `freecam.js` | wolna kamera (klawisz K): auto i pościg stoją, a miasto, ruch i cienie idą za kamerą. Położenie to `x,wysokość,z,kierunek,pochylenie` w metrach mapy i stopniach (kierunek 0 = północ, 90 = wschód); link `…/#poznan=położenie` otwiera grę w tym miejscu |
| `landmarks.js` | silnik modeli (`Vol`), paleta, pierwsze zabytki |
| `landmarks2.js`, `landmarks3.js` | dalsze modele, w `landmarks3.js` chlebak, Posnania, Bałtyk, Altum, Arena |
| `landmark-view.js` | pokazywanie, kolizje i walenie się modeli |
| `bridges.js`, `bridge-data.js` | mosty z własnym modelem; dane generuje `map/bridge_data.py` |
| `details.js` | 32 rodzaje drobiazgów |

### Klucze w danych kwadratu
`b` budynki, `r` drogi, `l` zieleń i place, `w` woda, `t` drzewa, `k` pasy na przęsłach (10. pole = leży na płycie), `m` płyty mostów, `q` filary, `h` teren, `f` płoty, `p` ławki, kosze i słupy, `z` detale `[rodzaj, x, z, kąt]`, `d` wysokości rzeczy stojących na mostach, `o` latarnie, `s` sygnalizacja (gra bierze sygnalizatory z `signals.json`, stąd tylko odległość linii zatrzymania), `u` przystanki, `c` auta, `x` przejścia, `e` linie energetyczne, `n` nazwy, `rt` tory na ziemi `[klasa, początek x, z, y, koniec x, z, y]` (decymetry, wysokość w centymetrach): leżą na własnym gładkim profilu, bo siatka terenu co 5 m tylko go przybliża.

Tunele (robi je `map/tunnels.py`, rysuje `tile.js`):
- `h` to teren z wykopem na tunel (po nim jeździ auto), `v` to powierzchnia nad tunelem tam, gdzie się od niego różni: `[punkt siatki, cm, …]`.
- `g`: odcinki rury do 5,5 m `[klasa, bity (1 i 2 = ściana z lewej i prawej, dalej pasy jak w `r`), droga od wlotu, połowa szerokości, początek x, z, y, koniec x, z, y, normalne, przesunięcia w poprzek, wysokości ziemi nad nimi na początku i na końcu]`; `gw`: mury przy wlotach `[x, z, kierunek, połowa długości, dół, góra]`.
- Tunelem jest droga lub tor z `tunnel` i `layer` poniżej zera. Przejścia piesze, drogi serwisowe i przejazdy pod budynkami pomijamy.

Czwarte pole drogi w `r`: 1 jednokierunkowa, 2 most (także odcinek drogi, który biegnie płytą ponad 1 m nad ziemią; nie malujemy go wtedy na skarpie), liczba pasów zgodnie z kierunkiem `<< 2` i przeciwnie `<< 5`, 256 linie na jezdni, 512 zjazd do tunelu. W odcinkach `traffic.json` pasy są w bitach `<< 6` i `<< 9` trzeciego pola. Szerokości i pasy liczy `map/lanes.py` z tagów OSM (`lanes`, `width`), a gdzie ich brak, z sąsiednich odcinków tej samej ulicy albo z klasy drogi.

Te trzy klucze dopisuje `map/junctions.mjs`:
- `y`: linie na jezdni `[rodzaj, x, z, …]`; 0 środek drogi, 1 między pasami, 2 podwójna ciągła. Urywają się na skrzyżowaniach i przy zebrach.
- 11. i 12. pole `k`: krawędzie przęsła `[strona, rodzaj, od, do, …]` (1 krawężnik, 2 murek z barierką, brak wpisu = nic) i linie na przęśle `[faza, rodzaj, przesunięcie, od, do, …]`, w decymetrach.
- `y` obejmuje też przejścia między różnymi szerokościami (`taperLines` w `markings.js`, wspólne dla importu i zmian z edytora): pas, który przybywa albo znika, jest zawsze przy prawym krawężniku.
- `me`: barierki płyt z `m`, w tej samej kolejności: `[strona, od, do, …]` w tysięcznych długości.

### Edytor i `data/edits.json`
- `edits.json` to jedyne miejsce na zmiany M. Edytor zapisuje pracę w przeglądarce, a na mapę dla wszystkich trafia ona dopiero po podmianie tego pliku w repo.
- Gdy M przyśle pobrany plik, wgraj go przez `node publish.mjs PLIK` w `map/`, nie przez zwykłe podmienienie: projekty Blockbench trafiają wtedy do `data/atlas/` i gra ich nie pobiera. Skrypt wypisuje też wpisy bez autora albo licencji; repozytorium jest publiczne, więc trzeba je uzupełnić.
- Plik ma wersję 2: `atlas` to modele i tekstury, każde raz (opis niżej); `objects` to ustawione modele i zmiany pojedynczych obiektów (format niżej); `cuts` to na kwadrat maska co 0,5 m, bajt = 1 budynki, mosty i płoty + 2 drobiazgi + głębokość dołu w półmetrach `<< 2`, zapisana jako `[ile pominąć, ile, wartość, …]`. Wersja 1 wczytuje się sama, nowsza niż znana jest odrzucana, nieznane pola i rodzaje obiektów wracają do pliku bez zmian.
- Ustawiony model: klucz z atlasu (`model`), położenie `x`, `z` w metrach mapy, `y` = `null` stawia na ziemi, `rot` w stopniach zgodnie z zegarem.
- W Blockbench 16 jednostek to 1 m, północ to -z, poziom 0 to ziemia. Obroty liczymy w kolejności ZYX.
- `gates` to na kwadrat dwie wysokości co 0,5 m (`od | do << 8`, w półmetrach nad podstawą budynku; 0 = od dołu, 255 = do góry), zapisane jak maski. Gdy ich nie ma, otwór w budynku wycina go na całej wysokości. Kolizje takiego budynku to przycięte kopie bryły (`leftOf` w `cut-view.js`, oryginał w `whole`). `city.near` pytany o miejsce tuż przed ścianą sprawdza otwór w samej ścianie (`facing`), bo auto to kule o promieniu 0,8, a otwór kończy się na ścianie. Budynek zakryty maską w całości worker usuwa z danych, przecięty dostaje ściany z `cap`.
- Każdy obiekt (budynek, zabytek, drzewo, drobiazg, płot, model) ma to samo położenie: `x`, `z`, `rot`, `y` (`null` = na ziemi). Dla budynku i płotu `x`, `z` to środek obrysu, a `settle` w `world.js` przelicza je na obrys. Usunięty obiekt to `gone`, nie maska. Zabytek: `{ id: 'landmark:klucz z SITES', set, was }`. Rzeczy postawione ręcznie są odporne na maski.
- `pitch`, `roll` i `scale` są w położeniu tylko wtedy, gdy różnią się od 0, 0 i 1. Obrót to Ry(−rot)·Rx(pitch)·Rz(roll) w osiach mapy; panel pokazuje je jako X = `pitch`, Y = −`roll`, Z = `rot`. Płotu, komina i masztu nie da się przechylić, a budynek zamienia się przy tym w model z kostek (`solidify` w `objects.js`). `scale` budynku dotyczy obrysu, a wysokość zmienia się osobno. Przechylone i przeskalowane rzeczy z kwadratu są w `out.lean` z `tile.js`.
- Pierścienie obrysu mają stały kierunek (`wound` w `footprint.js`), bo klucze `faces` liczą krawędzie w kolejności z wiersza `b`. Kto zmienia obrys, woła `objects.reshape`: przelicza on obrys z mapy na własny układ budynku (obrót i skala zostają), poprawia kalenicę, a gdy budynek przestał być zbliżony do prostokąta, daje płaski dach. Tekstury ścian przenosi `facesAfter`.
- Grupa to obiekt `{ kind: 'group', name, items: [identyfikatory], tiles: [kwadraty, w których plikach są te rzeczy] }`, tylko dla edytora: mapa i gra jej nie czytają. Rzecz jest najwyżej w jednej grupie, grup w grupach nie ma, a grupa z jedną rzeczą znika (`write` w `objects.js`). Przed zaznaczeniem grupy trzeba ją wczytać (`loadGroup`).
- `look: [x, z]` w kopii to miejsce, którego wygląd ma ta kopia, bo wygląd drzew, aut i krzaków jest losowany z położenia.
- Kawałek płotu ma identyfikator `osm:w…/x,z` (pierwszy punkt kawałka). Stare wpisy `fence@x,z` nadal działają.
- Po usuniętym zabytku zostaje pusty plac: jego listy `skip`, `NODECK`, `NOFENCE` i `NOTREE` w kodzie nadal działają. Mosty usuwa się w trybie „Drogi”.
- Ruch uliczny nie wie o modelach ani dołach.
- `city.H` w dole daje jego dno, `city.ground` zawsze teren sprzed kopania.

### Nowe dane OpenStreetMap a zmiany z edytora
- Ręczna zmiana zawsze wygrywa. `carry` w `carry.js` przepisuje `edits.json` na nową bazę: odświeża `was`, szuka rzeczy, które dostały nowy numer albo zostały podzielone (dla ulic po wspólnych punktach, dla reszty po położeniu), a rzecz zmienioną, której nie ma już na mapie, zostawia jako własną. Co człowiek powinien obejrzeć, trafia do `review` w pliku, a edytor pokazuje to w zakładce „Zmiany”.
- Plik ze zmianami ma datę danych w `map` (brak = 2026-12-26). Edytor porównuje ją z `data/base/date.json` i przenosi wersję roboczą sam, a `publish.mjs` robi to z plikiem od M. Różnice między wersjami bazy są w `data/history/DATA.json` (`map/compare.mjs`); starszych plików stamtąd nie usuwaj, bo ktoś może mieć starą wersję roboczą.
- Losowość w `prep.py` i `details.py` zależy od obiektu (`lot`), nie od kolejności, więc zmiana w jednym miejscu nie rusza reszty miasta. Ziarno budynków, które już są na mapie, bierze się z bieżącej bazy (`SEEDS`). Krzaki i zaparkowane auta przy pierwszym nowym imporcie i tak staną inaczej, bo na obecnej mapie losowano je po kolei.

### Inne światy
`createMap({ data, edits })` i `?world=` w demie i edytorze: świat to źródło danych i plik zmian. `blank` albo `blank:35` to płaska ziemia 35 m nad poziomem wody. Poza Poznaniem nie ma zabytków (zostają w bibliotece) ani garaży. Każdy świat ma osobną wersję roboczą (`draft.js`), a plik zmian pamięta go w `world`. Rozmiar świata (18 km) jest stały.

### Pliki edytora (`game/city/editor/`)
| Plik | Rola |
|---|---|
| `main.js` | wejście: tryby, narzędzia, mysz i klawisze |
| `objects.js` | obiekty pod kursorem i w ramce, zapis ich zmian do `edits` |
| `bodies.js`, `outline.js` | bryły zaznaczonych obiektów i podgląd w ruchu; obrys widoczny przez ściany |
| `frame.js` | ramka w trybach „Obiekty” i „Drogi”: co leży pod prostokątem na ekranie. Łapie wszystko, czego dotyka, także za innymi obiektami; nowy rodzaj rzeczy do klikania musi trafić też tutaj |
| `gizmo.js`, `transform.js` | strzałki, trzy pierścienie obrotu i uchwyty skali; przesuwanie, obrót, skala, skoki i wpisywane liczby |
| `brush.js` | malowanie i zamalowywanie otworów |
| `bore.js`, `bore-view.js`, `bore-profile.js` | narzędzia „Tunel” i „Nowy tunel”: wybieranie i przeciąganie; tunel widoczny przez ziemię, punkty i uchwyty; przekrój podłużny na dole |
| `streets.js`, `street-profile.js` | tryb „Drogi”: wybieranie krzywej, mostu i punktów, ramka, strzałki, rysowanie (także po moście), odcinki i pasy; widok z boku |
| `network-edit.js` | zmiany reguł sieci: kto, prędkość, klasa, zamknięcie, etykiety, zakazy skrętu; reguła o wszystkich odcinkach krzywej to jeden obiekt |
| `linked.js` | rachunki łączenia pasów: końce pasów, pary pasów dwóch dróg, zwykły zestaw połączeń nowej drogi, połączenia po zmianie przekroju, podział drogi i połączenia, droga z połączeń (`madeStreet`); bez three.js |
| `arrivals.js`, `onward.js` | co się dzieje tam, gdzie droga dochodzi do innych (rysowana albo przeciągnięta): zwykłe połączenia, cięcie, przejęcie skrzyżowania z mapy; dwie drogi zamienione w jedną (drugi plik bez three.js) |
| `adopt.js`, `rings.js`, `takeover.js` | skrzyżowanie z mapy zamienione na połączenia i z powrotem; ronda; zapis obu w zmianach (pierwsze dwa bez three.js) |
| `join-tool.js`, `join-panel.js` | połączenia „pas do pasa” pod narzędziem „Zmień”: kropki i belki na końcach dróg, przepinanie, wyginanie, podział (B), miejsca między pasami, odłączanie drogi (U), zamiana połączeń w drogę (R); panel |
| `link-tool.js`, `link-panel.js` | łuk kliknięty w „Regułach ruchu”: co łączy i przycisk, który przejmuje to miejsce i otwiera połączenie w „Zmień” |
| `path-tool.js` | narzędzie „Ścieżka” i przycisk „Połącz” przy przerwach |
| `transit.js`, `transit-panel.js` | narzędzia „Przystanek” (P) i „Linia” (L): wybieranie, przeciąganie, układanie przebiegu, zapis zmian; lista linii, panel przystanku i linii, linie z przerwą |
| `square-tool.js`, `square-panel.js` | narzędzie „Plac” (O): wybieranie, rysowanie obrysu i przeszkód, rogi, kto wchodzi; panel placu |
| `network-view.js`, `network-panel.js` | sieć ruchu w trybie „Drogi” (narzędzie „Reguły ruchu”, klawisz 5): rysowanie pasów, strzałek, węzłów i problemów, wybieranie, próbna trasa; warstwy, opis odcinka i węzła, lista problemów |
| `builder.js`, `footprint.js` | narzędzia „Buduj” i „Obrys”: rysowanie, przyciąganie, przeciąganie rogów i ścian; rachunki na obrysach: błędy, kalenica, przenoszenie tekstur ścian |
| `carve.js` | narzędzie „Kostki”: edycja modelu w miejscu, w którym stoi |
| `scatter.js` | narzędzie „Rozsyp”: pędzel stawiający albo usuwający wiele rzeczy naraz |
| `sculpt.js` | pędzle terenu: podnieś, obniż, wygładź, wyrównaj, rampa, garby, maluj, przywróć |
| `library.js`, `shelf.js`, `panels.js`, `names.js` | biblioteka modeli i tekstur; półka na dole z katalogami; panel z prawej; polskie nazwy rodzajów |
| `style-editor.js`, `style-pictures.js` | edytor stylu tunelu w panelu: rysunek przekroju z węzłami i pola; rysunki stylów na półce i kartach |
| `live-traffic.js` | ruch uliczny i światła widoczne w edytorze („Co widać”): ten sam `traffic.js` co w grze, sieć liczona od nowa 1,2 s po ostatniej zmianie ulic (`renew`) |
| `heights.js` | ulice nad ziemią: za duży spadek, za mały prześwit, część, pod którą może stanąć most; bez three.js |
| `cross-section.js` | przekrój drogi w panelu: rysunek, przeciąganie pasów i granic, pola; te same rysunki na półce |
| `lanes.js` | strona poszerzenia i dołączanie do pasów w trybie „Drogi”: przeliczanie końców po zmianie ulic, nowy pas dla łącznicy, pomarańczowe uchwyty i pasy |
| `whole.js`, `whole-tool.js` | skrzyżowanie jako całość: rachunki przesuwania, obrotu, kopii i sklejania drogi (bez three.js); strzałki, pierścień i klawisze |
| `auto.js` | kształt skrzyżowania, którego nikt nie przejął: te same połączenia i nawierzchnia co po przejęciu, ale ulice zostają całe; używa go też `map/joints.mjs`; bez three.js |
| `history.js`, `draft.js` | wspólne cofanie; wersja robocza w IndexedDB |
| `surfaces.js` | ściany i dachy jako powierzchnie do malowania: co jest pod kursorem, położenie tekstury, podgląd przy przeciąganiu |
| `snap.js` | miniatury rzeczy z mapy do biblioteki |
| `views.js` | widoki nakładane na obraz (wysokość, nachylenie, bez tekstur, poziomice, siatka metryczna): scena rysowana drugi raz tylko dla głębokości, z której każdy piksel zna swoje miejsce na mapie |
| `minimap.js` | mapa w rogu: obraz `data/overview.webp`, a po przybliżeniu kwadraty rysowane z danych (`map-tile.js` w `map-worker.js`, bez zmian z edytora); powiększa się pod kursorem, kliknięcie przenosi kamerę |
| `collisions.js`, `places.js` | co stoi w tym samym miejscu; szukanie ulic i zabytków (`data/places.json`) |

- Edytor pokazuje osie jak w Blenderze: X na wschód, Y na północ (`-z` mapy), Z w górę.
- Zoom, przeciąganie i prędkość lotu biorą się z jednej funkcji `distance` w `main.js`: ząbek kółka zostawia zawsze 85% odległości, a złapany punkt zostaje pod kursorem. WSAD i strzałki trzymają wysokość, z prawym przyciskiem lecą tam, gdzie patrzy kamera, dlatego skróty narzędzi omijają W, A, S, D, Q i E (wyjątek: Shift+D).
- Edytor wczytuje miasto z `eager: true` (kilka workerów, więcej kwadratów naraz). Gra i demo zostają przy jednym workerze i jednym kwadracie na klatkę, żeby jazda się nie zacinała.
- Strzałki i podświetlenie narzędzi są w osobnej scenie (`above` w `main.js`), rysowanej po widokach, żeby widok ich nie zabarwiał.
- „Zagraj tutaj” otwiera grę z `?draft`: gra bierze wtedy zmiany z wersji roboczej w przeglądarce zamiast z `edits.json` i stawia auto w miejscu z adresu.

### Ulice, chodniki i tory jako krzywe
- Zmiana krzywej z mapy to `{ id, home, set, was }`, a `was` ma zawsze wszystkie jej punkty i odcinki, dzięki czemu kwadrat przelicza się bez bazy. Nowa krzywa to cały obiekt `kind: 'curve'` z `smooth: true` (przebieg wygładzony; krzywe z mapy są łamane).
- Skrzyżowanie to punkt o tym samym identyfikatorze w kilku krzywych. Przesunięcie zmienia go we wszystkich naraz.
- Odcinek (`sections`) zaczyna się w punkcie `at` i ma pasy od lewej do prawej: `lane` i `bus` tworzą jezdnię, `walk`, `cycle`, `parking`, `green`, `track` leżą obok albo między jezdniami. `blend` to metry, na których szerokość przechodzi z poprzedniego odcinka.
- Zieleń, chodnik albo tor na trawie i podkładach (`bed`) między pasami dzieli przekrój na osobne jezdnie (`layoutOf` w `roads.js`), każda ma własny wiersz `r`. Tor z `bed: 'road'` leży w jezdni.
- `edges` w odcinku to granice pasów od lewej, o jedną więcej niż pasów, `null` = jak zwykle: linie (`LINES`) i rzeczy stojące (`STANDING`: krawężnik, murek, bariera, z wysokością). Stojące są w kluczu `eg` kwadratu, przerywa je poprzeczna jezdnia; nie da się ich rozbić.
- Rodzaj drogi to zapisany przekrój z klasą. Odcinek ma własną kopię pasów i `like` = klucz rodzaju, więc mapa listy rodzajów nie potrzebuje: zmianę rodzaju edytor od razu wpisuje do wszystkich dróg (`follow` w `streets.js`). Ręczna zmiana pasów zdejmuje `like`. Własne rodzaje są w `atlas.streets`, kluczy z `STREETS` nie zmieniamy, bo są w zapisach.
- Skrzyżowanie to obiekt `kind: 'junction'`: `nodes` (identyfikatory punktów, kilka = połączone jezdnie), `lights`, `off` = wyłączone. Powstaje samo przy zmianie ulic tam, gdzie schodzą się co najmniej trzy wloty, i znika razem z nimi (`tied` w `streets.js`). Kształt liczy `surfaced` w `editor/auto.js` z połączeń, które ma tam sieć ruchu, tą samą regułą co `paving.js`. Skrzyżowania z jednego węzła, których nikt nie ruszał, wyglądają jak dawniej. Promieni, rogów i wlotów nie ustawia się już ręcznie: kto chce coś zmienić, przejmuje skrzyżowanie. Dawne pola `radius`, `round`, `arms`, `corners` w starych plikach działają do pierwszej zmiany ulicy obok.
- Ulice pod takim skrzyżowaniem zostają całe, także w sieci ruchu. `cuts` w obiekcie (`[ulica, od, do]` w metrach) mówi, których kawałków kwadrat nie rysuje (`spared` w `roads.js`), `ways` to niezmienione ulice potrzebne do tego kwadratowi, `own` to pierścień ronda. Kawałka dłuższego niż `BARE`, którego nawierzchnia nie zakrywa, nie wycinamy, a małe skrzyżowanie z takim kawałkiem zostaje przy zwykłych ulicach.
- Strzałki (`shape.arrows`) i linie zatrzymania, które trafiłyby na przejście dla pieszych, kwadrat pomija.
- Skrzyżowania z kilku węzłów (498) są policzone dla całego miasta przy robieniu mapy: `map/joints.mjs` bierze grupy węzłów z `lane-links.js`, kształt z `editor/auto.js`, tak samo jak edytor, a `bake.mjs` wpisuje go w kwadraty i do `data/junctions.json` (lista dla edytora, gra jej nie czyta). Mają `auto: true`: zostają na nich przejścia i sygnalizacja z mapy, a własnych linii zatrzymania nie mają. Zmienione w edytorze trafia do `objects` pod tym samym identyfikatorem, `off: true` przywraca wygląd bez wspólnej nawierzchni. Łącznice, których koniec wpada w takie skrzyżowanie, nie są już dołączone do pasa (`swallowed`).
- `covers` w `crossroads.js` mówi, czy punkt leży na nawierzchni skrzyżowania (wyspy się nie liczą). Kto stawia coś przy ulicy, pyta ją, a nie sam obrys. `near` w wierszu `jn` to miejsca, gdzie ziemia sięga skrzyżowania leżącego na płycie, więc maluje się ją jak jezdnię.
- Nowy zapis „pas do pasa” (projekt zatwierdzony przez M 2027-01-02: https://claude.ai/artifact/PDexVy6udzqsqYruVdYC97) to ten sam obiekt `junction`, ale z `links` i pustym `nodes`; format jest na początku `paving.js`. Nawierzchnia to suma pasów połączeń i kawałków ulic przy nich, zaokrąglona promieniem `ROUND`; dziury w niej to wyspy. Końce połączeń nie mają wspólnego punktu z ulicą, zna je numer pasa i koniec krzywej. `shape` ma wtedy dodatkowo `lines`, `tracks` i na mostach `level` (wysokości co `LEVEL` metrów), a kawałki, które się nie stykają, są w `shapes`. Skrzyżowania z mapy mają ten sam wygląd, ale bez `links`, dopóki ktoś ich nie przejmie.
- Połączenia robi `join-tool.js`, a zapisuje `setLinks` w `streets.js`. Połączenia blisko siebie albo przy tych samych końcach dróg trafiają do jednego obiektu (`joinedWith`). Zmiana przekroju nie przesuwa połączeń: `followed` znajduje pas pod nowym numerem, a usunięty albo odwrócony pas zabiera swoje połączenia.
- Odłączenie drogi (`detach` w `join-tool.js`, klawisz U) usuwa połączenia jej końca, daje jej własny punkt i cofa koniec przed jezdnię. W punkcie w środku drogi cofa te drogi, które się tam kończą, a gdy inna biegnie dalej, przecina tę na dwie.
- Każdy koniec każdej drogi i toru da się połączyć, bez wyjątków (M 2027-01-02: „ogólna poprawka, a nie miejscowa łatka”). Gdy z końca ciągnie się dalej droga tego samego przeznaczenia (`held`, liczy to `goesOn` w `linked.js`), jego kropki widać dopiero na wybranej drodze albo przy przeciąganiu, żeby nie zasypać nimi mapy; pozostałe widać zawsze. Kto upuszcza na pasie tuż przy końcu, trafia w ten koniec. Chodnik w poprzek ani druga gałąź zaczynająca się w tym samym punkcie końca nie zajmują, a na rozjeździe połączenie prowadzi do wszystkich gałęzi (`branched`). Sprawdza to `node ends.mjs` na całym mieście. Tory łączą się niezależnie od kierunku, `railsTurned` układa połączenie tak, jak jadą tramwaje. Na mapie każdy tor to osobna krzywa, więc belka bierze też tory obok (`withTwins`), a pojedynczy tor łączy kropka.
- Kropki i belki trafia się na ekranie, nie na ziemi pod kursorem: ulica na nasypie albo przęśle leży wyżej niż teren.
- Połączenia nie są drogą: nie mają punktów ani przekroju. Klik w ich asfalt wybiera połączenie pod kursorem (`linkAt`), a R (`toStreet`) zamienia całą wiązkę w zwykłą drogę z krótkimi połączeniami na końcach.
- Strzałka przed skrzyżowaniem na płycie ma wysokość swojej ulicy, nie skrzyżowania (`arrowOn` w `tile.js`); ta, która leży na ziemi, jest malowana w teksturze ziemi. Asfalt przęseł i skrzyżowań na płycie to warstwa `DECK_LAYER`, cieniowana jak ziemia, żeby na styku nie było widać granicy.
- Nad tunelami z mapy wysokość ziemi bierz z `groundOf(…).top`, a nie z `terrain`, bo ta daje dno wykopu.
- Nowa droga doprowadzona do innej albo narysowana w poprzek niej nie ma z nią wspólnego punktu: kończy się przed jezdnią (`setBack`) i dostaje zwykły zestaw połączeń (`arrivals.js`). Tak samo działa upuszczony koniec drogi. Skrzyżowanie z mapy jest przy tym najpierw przejmowane, wszystko w jednym kroku historii. Po staremu (wspólny punkt) zostają tylko tunele, ścieżki i łącznice (klasy `…_link`).
- Droga, która tylko biegnie dalej z wolnego końca innej, staje się z nią jedną krzywą (`canGoOn`, `oneRoad` w `onward.js`), a inny przekrój to jej odcinek z przejściem. Dwie istniejące scala przycisk przy dwóch zaznaczonych drogach, R na połączeniu albo belka przy przerwie do `NEXT` metrów. Gdy dochodzi tam coś jeszcze, to skrzyżowanie i nic się nie scala (`seam` w `arrivals.js`).
- Światła i pierwszeństwo na takim skrzyżowaniu: `lights` w obiekcie (brak = jak na mapie), a w `ends['droga>koniec']` pole `right` (`main`, `yield`, `stop`, działa bez świateł) i `phase` (1–3, ta sama liczba = zielone naraz). `network.js` przepisuje je na wloty jako `rank`, `halt` i `phase`, a stosują je `gives` i `groups` w `junctions.js` oraz `halted` w `traffic.js`. Ustąp pierwszeństwa maluje przerywaną linię zatrzymania.
- Połączenia samych dwóch końców (`onlyGoesOn` w `paving.js`) nie mają domyślnie przejścia ani linii zatrzymania.
- Miejsca bliżej siebie niż najkrótsza droga stają się jednym skrzyżowaniem (`woven`), za krótka droga rośnie najwyżej o `LONGER` metrów, a gdy to nie starcza, edytor mówi, że brak miejsca, i nic nie tworzy (`'short'` z `arrivals.drawn`), a narysowana linia zostaje do poprawienia.
- Ruch po tych połączeniach idzie z pola `traffic` w obiekcie, które edytor liczy razem z nawierzchnią (`trafficOf` w `paved-traffic.js`): te same połączenia zapisane jak ręczne łuki (`rules`, z `paved`), miejsca podziału linii (`cuts`), połączenia torów dla linii tramwajowych (`rails`) i węzły, które dla aut są jednym skrzyżowaniem (`sites`). Gdy `traffic` brak, liczy się samo z ulic obecnych w zmianach. `joined` w `manual-links.js` dokłada te reguły do ręcznych, więc sieć, trasy i ruch nie mają osobnej ścieżki; przed ręcznym łukiem na tym samym wlocie wygrywa połączenie pas do pasa.
- Połączenie ze środka pasa potrzebuje węzła: w pełnej sieci robi go `cuts`, w sieci ulic `marks`. Bliskie miejsca (`JOIN`) mają jeden węzeł, a resztę drogi do niego załatwia cięcie w połączeniu.
- Droga przelotowa ma na skrzyżowaniu własne końce: `opened` w `arrivals.js` dzieli ją tak jak przejęcie (`pieces`, `mover` w `adopt.js`), a `turning` w `linked.js` układa skręty z obu części. Pierwsza część zachowuje identyfikator, następne mają `from` = identyfikator całości. W całości zostają ronda, same tory, ulice w tunelach i te, na których nie ma miejsca (`divides`); ich połączenia wychodzą ze środka pasa (`whole`). Skrzyżowania zrobione wcześniej dzielą drogę dopiero przy następnej doprowadzonej drodze.
- „Cała ulica” w edytorze (`family`, `whole` w `streets.js`) to części o tym samym `from`, złączone połączeniami. Pierwszy klik wybiera całość, drugi część, trzeci kawałek między punktami, Esc wraca. Nazwa, rodzaj, pasy, przesuwanie i usuwanie dotyczą tego, co wybrane; kto zmienia drogę z panelu, bierze identyfikatory z `ids()`.
- `auto` w połączeniu mówi, że ułożył je edytor (znaczenia w `linked.js`); bez niego jest czyjeś własne i ma na ekranie inny odcień. Po zmianie drogi `arranged` układa na nowo automatyczne między jej końcami a innymi, a własne tylko idą za swoim pasem. Usunięte automatyczne zostaje w `unlinked` jako `lane:koniec|koniec`. `laid` w skrzyżowaniu znaczy, że wszystkie jego końce łączono tymi regułami. Dawne zapisy nie mają żadnego z tych pól, więc ich połączenia są własne.
- „Ułóż połączenia” (`layAgain` w `arrivals.js`, `laidAnew` w `linked.js`) układa wszystkie pasy od nowa i dzieli drogę, która biegła pod skrzyżowaniem w całości. Torów, przejść i ścieżek nie rusza.
- Skrzyżowanie wybrane w całości (`{ kind: 'whole' }` w `join-tool.js`) przesuwają strzałki i obraca pierścień. Końce dróg idą sztywno (`STIFF`), dalej droga wygina się coraz słabiej (`BEND`), a jej dalsze punkty, sąsiednie skrzyżowania i punkty wspólne z innymi ulicami zostają (`shifted` w `whole.js`). Skrzyżowania z drogą w tunelu nie da się przesunąć.
- Skrzyżowanie przejęte z mapy pamięta w `stood`, gdzie leżały jego drogi przed przesunięciem, więc „Przywróć z mapy” oddaje także je. Gdy ktoś je potem zmienił, zostają na miejscu.
- Kopia (Shift+D) ma nowe numery i po `STUB` metrów każdej drogi. Usunięcie skrzyżowania skleja części jednej ulicy (`throughs`). To samo robi `mended`, gdy po usunięciu albo odłączeniu bocznej drogi zostają same zwykłe połączenia między częściami jednej ulicy.
- Ulica pociągnięta za linię bliżej niż `AT_END` od skrzyżowania przesuwa swój koniec, zamiast dostać nowy punkt.
- Pas tylko do skrętu ma w przekroju `turn` (`left` albo `right`, tak jak widzi kierowca) i zwykłe połączenia dostaje wyłącznie w tę stronę (`outward` w `linked.js`). Robią go przyciski „+ pas w lewo” i „+ pas w prawo” przy końcu drogi (`turnLane` w `streets.js`): ostatnie metry drogi stają się osobnym odcinkiem przekroju (`ended`).
- Pas, do którego nic nie prowadzi, choć do sąsiednich tak, w „Regułach ruchu” wychodzi łukiem z pasa obok (`openings` w `lane-links.js`). To tylko obraz: trasy i auta go nie znają, bo pas i tak zmienia się w środku drogi. „Zacznij ten pas za skrzyżowaniem” (`openLater`) usuwa go z pierwszych metrów drogi.
- Pas, do którego nic nie prowadzi, dostaje wjazd stamtąd, skąd wjeżdża się na pas obok, a pas bez wyjazdu skręca jak jego sąsiad (`filled`).
- Ulica w całości, którą połączenia tylko przecinają, też należy do skrzyżowania. Połączenia dalej niż `TOGETHER` od siebie to osobne skrzyżowania.
- Tramwaj na krzywej z dwoma torami jedzie prawym, autobus skrajnym pasem (`sideFor` w `network.js`, `lane` w `transit.js`).
- Strzałki na pasach (`arrows` w `paving.js`) wynikają z połączeń i pojawiają się tylko tam, gdzie z drogi jedzie się w różne strony.
- W „Regułach ruchu” klik w takie połączenie otwiera je w narzędziu „Zmień”. Łuk z mapy otwiera dopiero przycisk „Zmień to połączenie”, który najpierw przejmuje węzeł (`openLink` w `main.js`).
- Chodniki i drogi rowerowe łączą się tak samo jak pasy. `links` mają tylko to, co ktoś zrobił ręcznie; to, co wynika samo, jest w `feet` i liczy je `pave`: rogi (`foot:…`, gdy chodnik mają obie drogi), przejścia na końcach dróg (`cross:…`) i przejazdy rowerowe (`bikes:…`). Usunięty róg trafia do `unlinked`, usunięte przejście do `ends[…].zebra`, a zmieniony róg staje się zwykłym połączeniem.
- Nowy pas w przekroju trafia na skraj jezdni (`placeFor` w `cross-section.js`), a gdy koniec drogi ma już połączenia, dostaje zwykłe (`laneLink` w `linked.js`): tam, dokąd prowadzi skrajny skręt pasa obok.
- Przejście przez ulicę bez chodnika po którejś stronie robi tam jego krótki kawałek jako osobny odcinek przekroju (`withPads`).
- Połączenie ze środka chodnika do środka innego to przejście (`isCrossing`): biegnie prosto, a na jezdni maluje zebrę albo przejazd. Stawia je narzędzie „Przejście” (C). Przejścia w poprzek jednej drogi sieć pomija, bo tę drogę i tak można przekroczyć wszędzie.
- Trasy pieszych przez takie skrzyżowanie składają się z kilku połączeń naraz (`leadsOf`): przejście, potem róg. `people` przy wylocie mówi, kto jedzie albo idzie połączeniem dla aut, bo droga nie ma chodnika albo pasa dla rowerów.
- Przejęte skrzyżowanie z mapy (`adopt` w `takeover.js`) to taki sam obiekt z polami: `taken` (kawałki ulic, które wycięto, potrzebne do „Przywróć z mapy”), `from` (inne skrzyżowania z mapy, które zniknęły razem z nim), `kept` (ręczne reguły sieci, które tam były), `rounded` (zrobiono z niego rondo). Przejąć można też miejsce, gdzie schodzą się same tory albo ścieżki (`kinds` w `adopt.js`). Malowane chodniki ulic zamieniają się przy tym na pasy (`withPavements`), a przejścia zostają te z mapy. Kto dzieli albo skraca ulicę przy takim skrzyżowaniu, poprawia też `taken` (`renamed`, `takenToo`).
- Skrzyżowanie ulic przejmuje się razem z rozjazdami torów (`withRails` w `takeover.js`): bierze te, które leżą na jego nawierzchni, i te, których tor łączący krótszy niż `SWITCHES` przez nią biegnie. Przejęcie zaczęte od rozjazdu na takim skrzyżowaniu (`beside`) obejmuje całe skrzyżowanie.
- Rondo to jednokierunkowa droga zamknięta w koło (`isLoop` w `rings.js`), a wjazdy i zjazdy to połączenia ze środkiem jej pasa. Powstaje z przejętego skrzyżowania (`rounded`) albo narzędziem „Rondo” (O) położonym na ulicach (`encircled`): ulice w środku są wycinane, tory zostają, a tory w jezdni wyciętej ulicy łączą się prosto przez środek. Ulic zamkniętych dla aut rondo nie dołącza.
- Światła z mapy bliżej niż `BEFORE` przed takim skrzyżowaniem znikają razem z dawnym (`network.js`). Na rondzie linia zatrzymania nie cofa się przed trasami autobusów i tramwajów, bo nie starcza na to miejsca.
- Skrzyżowania ustawione po dawnemu i ręczne łuki w wersji roboczej zamienia na życzenie przycisk w zakładce „Zmiany” (`outdated`, `renew`). Kopia sprzed zamiany zostaje w przeglądarce (`before` w `draft.js`).
- Tryb „Drogi” to w kodzie dwa tryby: `roads` i `network`. Przełącza je samo narzędzie (`ROAD_TOOLS`, `FLOW_TOOLS` w `main.js`).
- Chodnik przy ulicy narysowanej ręcznie jest tylko wtedy, gdy ma go przekrój (`BARE` w czwartym polu `r`, `bare` w `jn`). Ulica z mapy ma przy krawędzi malowany chodnik 2,3 m według klasy, a `withWalks` zamienia go na pasy i ustawia `walks`, gdy ktoś zmienia jej przekrój; panel pokazuje go od razu.
- Gotowy kształt (`shape`) liczy edytor i zapisuje go w obiekcie, bo kwadrat zna tylko zmienione ulice. Kto zmienia ulicę poza `write`, woła potem `streets.mend()`. Po zmianie reguł w `paving.js` zapisane skrzyżowania zostają przy dawnym kształcie do najbliższej zmiany. W kwadracie jest to klucz `jn`; `raised` = nad ziemią, z wysokością w każdym punkcie.
- Klik w linię wybranej krzywej (tunelu, ulicy, toru, także w widoku z boku) dodaje na niej punkt, klik w drogę obok linii wybiera kawałek między punktami.
- Odcinek może mieć własny `type`. `type: 'line'` to linia bez rodzaju: widać ją tylko w edytorze.
- `shift` w odcinku to przesunięcie środka przekroju względem linii w metrach (dodatnie w prawo, brak = 0). Dzięki niemu pas przybywa z jednej strony, a pozostałe zostają na miejscu. `blend` to długość przejścia na początku odcinka, `tail` na końcu krzywej. Pozycje pasów czytaj przez `profile` i `layoutOf`, nigdy przez samą połowę szerokości.
- `ends: [początek, koniec]` w krzywej to przekrój sąsiedniej krzywej, z którego ta się poszerza albo na który się zwęża (kwadrat nie zna sąsiada). Liczy to edytor (`linked` w `editor/lanes.js`) przy każdej zmianie ulicy albo sąsiada.
- `joins: [początek, koniec]` w krzywej to dołączenie łącznicy do pasa: `road` (krzywa, do której dołącza), `lane` od lewej, `of` (ile pasów było przy zapisie), `gore` = `painted`, `island` albo `none`, długość klina, `fresh` = metry pasa dodanego dla tej łącznicy. Reszta pól (miejsce, klin jako `shape`, połączenia pasów) jest policzona. Gdy pasów ubędzie, `laneNow` daje najbliższy pas po tej samej stronie.
- Punkt końcowy łącznicy zostaje wspólny z ulicą, na pas przechodzi dopiero przebieg z `pathOf`. Kto potrzebuje linii łącznicy, bierze ją stamtąd, a nie z `points`.
- Poszerzenia, łącznice i rozwidlenia są policzone dla całego miasta przy robieniu mapy (`map/shape.mjs`, tymi samymi regułami co edytor) i wpisane w kwadraty (`map/bake.mjs`), więc gra nic nie liczy. Nie poprawiamy miejsc po kolei: zmieniamy regułę i robimy mapę od nowa.
- Stronę, z której przybywa pas, daje kolejno: `placement` z OpenStreetMap, strzałki pasów, łącznica obok, a na końcu prawa strona. Jezdnia przesunięta na budynek, wiatę albo tor wraca na swoją linię.
- Rozwidlenie (`forked` w `editor/lanes.js`): droga, która dzieli się na dwie jednokierunkowe, przechodzi w nie płynnie, każda zaczyna się na swojej połowie.
- Kwadrat z `pl: 1` ma gotowe wiersze. To, z czego powstał, leży w `data/plain/I_J.json`: `rows` (surowe wiersze, `null` = nie było) i `edits` (zmiany zrobione automatem). Gra i edytor sięgają tam tylko wtedy, gdy ktoś zmienił w tym kwadracie ulicę (`unshaped` i `over` w `tile.js`).
- `data/slips.json`: numer łącznicy → jej `joins` bez klina, dla sieci. `withSlips` w `slips.js` dokłada je do zmian z edytora; kto liczy połączenia pasów ze zmian, musi jej użyć, bo inaczej łącznice z mapy znikną. W `traffic.json` są `m` (ulica, przesunięcie jezdni w cm, …) i gotowe połączenia `links` (`packLinks` w `street-network.js`).
- Trasa przechodzi na łącznicę stopniowo (`eased` w `routing.js`), bo łącznica kończy się na pasie, a nie w węźle.
- Klin ma ten sam format co `shape` skrzyżowania i trafia do klucza `jn`. Łącznica dołączona do pasa nie jest wlotem skrzyżowania.
- Połączenia z `joins` (`slipLinks` w `manual-links.js`) działają jak ręczne łuki, ale łuk ułożony ręcznie na tym samym wlocie zawsze wygrywa.
- `layStreets` usuwa z kwadratu wiersze dawnej krzywej (`belongs`), dodaje nowe, zdejmuje z jezdni drzewa, auta i słupy, otwiera płoty i liczy linie od nowa. Pasy obok jezdni są w kluczu `st`: `[rodzaj, szerokość, x, z, …]` w decymetrach, tylko w zmienionych kwadratach.
- `base/passing.json` mówi, w plikach których kwadratów leżą krzywe przechodzące przez dany kwadrat.
- Punkt krzywej może mieć `y` (wysokość nawierzchni, brak = na ziemi), `g` (wysokość ziemi pod nim, dla kwadratów, które jej nie widzą) i `deck` (identyfikator mostu, za którym idzie). Ulica z `y` leży na przęsłach `k`, które robi `layAbove` w `decks.js`; usunięta ulica zabiera swoje przęsła, płyty i filary.
- Most to obiekt `{ id: 'bridge@x,z', kind: 'bridge', style, foot, rail, model, name, street, pylon, deck: [[x, z, y, lewa, prawa krawędź, normalna x, z], …] }`. Bazę mostów (`data/base/bridges.json`, 222 sztuki) i wysokości `y` krzywych leżących na płytach tworzy `map/decks.mjs`. Most z własnym modelem (`model`, klucz z `SITES`) przesuwa się i obraca w całości, a model idzie za nim (`placeBridge` w `edits.js`), usunięty trafia do `razed`.
- `style` mostu to liczba (wygląd z mapy, rysuje go `tile.js` jak dawniej) albo klucz stylu z `bridge-styles.js`. Własne style są w `atlas.spans`, w bibliotece leżą na półce Drogi, w katalogu Mosty. Stylu nie zmieniamy w miejscu, tylko przez `city.setStyles([], [], lista)`; `from` to wbudowany styl, do którego most wraca po usunięciu własnego.
- Most narysowany w edytorze albo taki, którego punkt przesunięto w bok, ma `path`: punkty `{ x, z, y, w, skew }` (`w` = szerokość), a `deck` liczy z nich `deckOf`. Kto zmienia `path`, liczy też `deck`, bo resztę kodu obchodzi tylko on. `carriedBy` mówi, dokąd idą punkty ulic leżących na takim moście.
- Przy rysowaniu drogi i mostu klawisze `[` i `]` ustawiają wysokość następnych punktów nad ziemią (`lift` w `streets.js`). Uniesiona droga leży na własnej płycie z filarami i nie łączy się z tym, co pod spodem. „Postaw most pod drogą” (`stand`) daje pod nią most-obiekt z wybieranym stylem, za którym droga dalej idzie. Ostrzeżenia (`STEEP` 12%, `CLEAR` 4,2 m prześwitu) są w panelu drogi i dotyczą tylko dróg, których położenie ktoś zmienił.
- Dwie jezdnie Mostu Dworcowego, Lecha i Berdychowskich to osobne mosty.
- 13. element wiersza `k` to głębokość ścian pod przęsłem przy ziemi (zmieniona ulica między mostem a ziemią).
- W kwadracie ze zmienionymi ulicami sygnalizator stoi tylko tam, gdzie w pobliżu jest ulica (`restreeted` w `city.js`).
- Skarp i nawierzchni w terenie usunięcie ulicy nie rusza, robi to tryb Teren.

### Sieć ruchu (graf)
Projekt zatwierdzony przez M 2026-12-31: https://claude.ai/artifact/GaW4aGNFXijRq1YnF95Ubk. Zrobione jest wszystkie sześć etapów: widok, funkcje dla gier, edycja, reguły z OpenStreetMap, przystanki i trasy, piesi i rowery.
- Sieci nigdzie nie zapisujemy: `buildGraph` liczy ją z `data/ways.json` i zmian ulic (pierwszy raz ok. 5 s, potem 2–3 s, w workerze), więc nie rozjedzie się z ulicami. `ways.json` to krzywe z bazy w jednym krótkim pliku; robi go `map/ways.mjs`, po każdej zmianie bazy trzeba go odświeżyć, a po nim przepisy (sprawdza to `node graph.mjs`).
- Krzywa dzieli się na odcinki tam, gdzie spotyka inną i gdzie zmienia się jej przekrój. Punkty wspólne poznaje się po miejscu, z dokładnością do 10 cm; `ways.mjs` odsuwa o 10 cm różne punkty, które leżą w tym samym miejscu.
- `layer` to warstwa, którą widać (`LAYERS`), `allow` to bity tych, którzy mogą się odcinkiem poruszać. Najpierw `meaningOf` bierze je z klasy drogi i pasów, potem `underLaw` dokłada przepisy z mapy, na końcu wchodzą reguły ręczne, które zawsze wygrywają. `usual` pamięta, jak było bez reguł ręcznych, a `open`, kto mógłby wjechać, gdyby mapa nikomu nie zabraniała (problemy liczymy na nim, więc prywatne podwórko nie jest odciętym kawałkiem).
- Pasy łączą się w węzłach łukami (`createLaneLinks`), liczonymi na żądanie i nigdzie nie zapisywanymi. Pas kończy się `cut` metrów przed węzłem i dalej idzie łuk do każdego pasa, na który wolno z niego wjechać: najpierw decydują strzałki z mapy, bez nich skręca skrajny pas. Przy zmianie liczby pasów reguła jest ta sama co w ruchu ulicznym (`laneOf`): 3 → 2 to lewy w lewy, środkowy i prawy w prawy.
- Skrzyżowanie ulic o dwóch jezdniach to w OpenStreetMap wiele węzłów. `lane-links.js` łączy je w całość (`gather`): z każdego wjazdu idzie jeden łuk do każdego wyjazdu, a kawałki w środku (`inside`) nie mają własnych pasów. Skrzyżowanie, którego łuki wyszłyby poza ulice, i ronda zostają przy łukach w pojedynczych węzłach. Wszystkie łuki całości są przy jednym z węzłów (`links`), `around` daje je dla każdego.
- Łuki ułożone ręcznie (`manual-links.js`) to dawny zapis: edytor już takich nie tworzy, ale wczytuje i zamienia je na życzenie, a połączenia pas do pasa oddaje sieci w tej samej postaci. To obiekt `{ kind: 'links', who: 'car' | 'tram' | 'rail' | 'walk' | 'bike', hub, from, to: [{ …, lanes: [[pas z, pas na, cięcie przed węzłem, cięcie za nim, wygięcia], …] }, …] }`: jeden na wlot, z całą listą jego łuków i wszystkimi wylotami, także tymi, do których nic nie prowadzi. Pasy liczone są od lewej tak, jak widzi kierowca. Wlot bez takiego obiektu ma łuki jak zwykle. Gdy wlot ma inną liczbę pasów niż w chwili zapisu, obiekt odpoczywa i wracają zwykłe łuki; to samo dotyczy pojedynczego wylotu.
- Łuk podzielony na odcinki to łuk idący przez podziały: `{ kind: 'seam', who, x, z, dir, both, in: [odcinek, …], out: [odcinek, …] }`. `joined` w `manual-links.js` składa z nich zwykłe łuki (`via`), więc sieć, trasy i ruch o podziałach nie wiedzą. Odcinek między dwoma podziałami jest zapisany raz, w `in` późniejszego. Łuk z podziałem nie stoi już na liście swojego wlotu.
- Podział zwykłej linii (ulicy, toru) to `{ kind: 'cut', way, x, z }`: w tym miejscu sieć ma węzeł (`divide` w `graph.js`), więc mogą się tam zaczynać i kończyć połączenia. Kształt ulicy się nie zmienia. Ta zmiana liczy sieć od nowa (2–3 s).
- Sieć jest rysowana kwadratami 500 m. Odcinki leżą w kwadracie według środków swoich kawałków (`cells`), a węzły według własnego położenia (`knots`), więc kwadrat z węzłem może nie mieć żadnego jego odcinka. Kto szuka węzłów, bierze je z `knots`.
- Klik bierze najpierw łuk, a węzeł pod nim dopiero kolejnym kliknięciem (`heap` w `network-view.js`).
- Czerwony węzeł to węzeł z zakazem skrętu (`banned`). Węzeł wewnątrz połączonego skrzyżowania podświetla jego łuki, a nie ukryte kawałki ulic w środku.
- Edytor pracuje na tym, co widać: `pieces(węzeł)` w `lane-links.js` daje łuki i ich odcinki, `stubs(węzeł)` końce pasów, z których usunięto wszystkie łuki (czerwone kropki). Taki pas kończy się przed węzłem jak dawniej, żeby przerwa była widoczna.
- Końce łuku leżą dokładnie na końcach linii (`placesOf` w `network-view.js`), także na moście, gdzie sam łuk nie zna wysokości.
- Ścieżki i drogi rowerowe z własną linią schodzą się w węźle, każda z każdą innym łukiem. Ścieżka z jezdnią i z chodnikiem przy ulicy spotykają się w węźle bez łuku, więc obiekt `links` pieszych i rowerów wymienia tylko wyloty, które miały albo mają łuk: pozostałe są otwarte jak zwykle. Reguła pieszych na ścieżce obowiązuje też rowery. Dojazdy należą do `car`.
- Zmiana samych łuków nie liczy sieci od nowa: `relink` w `network-view.js` podmienia `g.links` i pyta `lane-links.js` jeszcze raz (`again`). Zakaz skrętu nadal wygrywa z łukiem.
- Trasy z takiego wlotu idą wprost do wylotów, do których prowadzi jakiś łuk (`leadsOf`, `lead` w `routing.js`), chyba że gra poda `free: true`. W ruchu ulicznym każdy łuk to krótka uliczka z `via: true` i numerem za ostatnią ulicą (`linkStreets`), której nie ma w `E`; `laneAlong` w `junctions.js` mówi, gdzie na niej jest auto. Auto szuka pasa, z którego jest łuk (`settle` w `traffic.js`), a z pasa donikąd czeka na lukę obok (`astray`). Bez ręcznych łuków ruch jest dokładnie taki jak wcześniej.
- Sieć ulic dla ruchu ma mniej węzłów niż pełna. Gdy ręczny łuk zaczyna się albo kończy w środku ulicy, `streetMarks` podaje to miejsce, a `rewire` dzieli tam ulicę (`marks`). Wlot bez żadnego łuku jest dla aut zamknięty razem z ulicami, które prowadzą tylko do niego (`led` w `flow.js`). Dojazdów w ruchu nie ma. Łuk prowadzący przez cudze skrzyżowanie nie pilnuje jego świateł.
- Tramwaje i pociągi jadą po krzywych łuków (`followLinks`), a usunięty łuk omijają jak zamknięty tor (`brokenBy` i `roundOf`); gdy objazdu nie ma, linia trafia do „Problemów”. Autobusy omijają wlot dopiero wtedy, gdy nie prowadzi z niego żaden pas.
- Przepisy są w `data/laws.json` (pełna sieć, po numerach krzywych) i `data/street-laws.json` (ulice z `traffic.json`, po ich numerach). Robią je `map/laws.py` i `map/laws.mjs` z pliku OpenStreetMap; po każdej zmianie `ways.json` albo `traffic.json` trzeba je zrobić od nowa (sprawdza to `node laws.mjs` w `tests/`).
- `limit` w pełnej sieci i `sign` w ulicach to ograniczenie z mapy, `speed` i `limit` w ulicach to prędkość ustawiona ręcznie. Auta w ruchu jadą z prędkością znaku, czas trasy liczy `pace` (średnia, wolniejsza niż znak). Liczba aut na ulicach nie zależy od znaków, żeby wydajność się nie zmieniła.
- `ahead` i `against` to strzałki pasów w obu kierunkach (1 lewo, 2 prosto, 4 prawo), liczone od lewej tak, jak widzi kierowca. Odpadają, gdy w edytorze zmieniono liczbę pasów. Auto wybiera po nich pas (`laneFor`).
- Zakaz skrętu z mapy (`law` w sieci) znosi ręczna reguła `turn` z pustym `deny`.
- Gry pytają `map.network` (`navigation.js`): `ready`, `nearest`, `route`, `follow`, `spread`, `lines`, `close`, `onChange`. Działa bez ruchu ulicznego i bez grafiki. Kto się porusza (`USES` w `routing.js`), wybiera jedną z dwóch sieci: `street` to szkielet ulic z `traffic.json` po zmianach z edytora (`street-network.js`), wspólny z ruchem, z wysokościami, gotowy od razu; `car`, `walk`, `bike`, `tram`, `rail` to pełny graf, liczony w workerze po `ready('walk')`.
- Kurier i pościg używają `street` z własnym kosztem (`DRIVE` w `courier.js`): jazda pod prąd jest dozwolona, tylko droższa. Własny koszt to `rate` (sekundy na metr) i `toll` (sekundy za wjazd na odcinek); bez `fastest` szukanie jest wolniejsze.
- Reguły ręczne (`rules.js`) leżą w `objects`: `{ kind: 'use', way, x, z, whole, spots, allow, closed, speed, rank, tags }` o odcinku albo całej krzywej i `{ kind: 'turn', x, z, at, from, to, ways, deny }` o zakazie skrętu. Pełna sieć znajduje odcinek po krzywej i środku, a sieć ulic z `traffic.json` nie zna krzywych, więc po miejscach `spots`, `from`, `to`. Po zmianie kształtu ulic edytor sam poprawia te miejsca (`follow` w `network-edit.js`), poza historią.
- Zakaz skrętu dotyczy dwóch sąsiednich odcinków w jednym węźle. Trasy go stosują, chyba że gra poda `free: true` (robi tak kurier). Ruch uliczny jedzie mimo zakazu tylko wtedy, gdy nie ma innego wyjazdu.
- Własna ścieżka to krzywa `type: 'line'` z listą `use` (kto się nią porusza), a do tego `speed`, `tags`, `closed`. W grze jej nie widać, zna ją tylko pełna sieć (`own`). Punkt z `tie` (identyfikator krzywej) jest przyklejony do najbliższego miejsca tej krzywej, o ile leży do 3 m od niej: `tie` w `graph.js` dodaje tam węzeł, a ulica zostaje nieruszona.
- Własny rodzaj ruchu to obiekt `{ kind: 'mover', name, speed }`. Jego identyfikator stoi w `use` i `allow` obok `car` czy `walk`, a gra pyta o niego po nazwie: `route(a, b, { use: 'łodzie' })`. Najwyżej 24, bo każdy ma bit.
- Przystanki i linie są w `data/transit.json` (`map/transit.py`): `routes` opisuje wiersze `t` z `traffic.json` w tej samej kolejności, więc oba pliki muszą pochodzić z jednego przebiegu. Punkt przystanku leży zwykle na osi ulicy, wspólnej dla obu kierunków; o tym, w którą stronę jedzie się przez przystanek, mówią linie, które na nim stają.
- Zmiany są w `objects`: przystanek `{ id: 'stop:…', kind: 'stop', x, z, name, wait }` (`wait` w sekundach), linia `{ id: 'route:…', kind: 'route', use: 'bus' | 'tram' | 'rail', ref, ends, color, night, count, stops: [identyfikatory], points: [[x, z], …] }`. Dla rzeczy z mapy `{ id, set, was }` albo `{ id, gone: true }`. Drogę między `points` znajduje pełna sieć; bez nich linia ma przebieg z mapy.
- Linia omija zamkniętą albo usuniętą ulicę tylko w tym miejscu (`roundOf`), reszta przebiegu zostaje co do metra. Gdy objazdu nie ma, jeździ dłuższą częścią, a edytor pokazuje ją w „Problemach”. Bez zmian w liniach i ulicach pełna sieć nie jest potrzebna, więc gra jej wtedy nie liczy.
- Liczba pojazdów linii to `count` albo jeden na `GAP` metrów trasy.
- Etykiety (`tags`) nic nie znaczą dla mapy, gra wybiera po nich odcinki: `map.network.lines({ tag })`.
- `y` = NaN oznacza „na ziemi”. Tramwaj i pociąg nie skręcają ostro (`bend`), więc nie zawracają na rozjeździe.
- Zamknięta droga jest zapamiętana jako miejsce, a nie numer, bo w obu sieciach dzieli się inaczej. Ruch uliczny omija ją razem z ulicami, które prowadzą tylko do niej (`close` w `flow.js`).
- Problemy (`check`): `gap` koniec ścieżki bliżej niż 5 m od innej drogi, `piece` część odcięta od reszty, `trap` miejsce, z którego nie da się wyjechać albo do którego nie da się wjechać, `end` ślepy koniec ulicy albo toru. Przy krawędzi mapy ich nie zgłaszamy, a kawałki krótsze niż 10 m (`minor`) mają kolor, ale nie są na liście.
- Place są w `data/squares.json` (`map/squares.py`): `[numer, nazwa, bity (1 peron, 2 rowery), poziom, obrys, przeszkoda, …]`, obrysy w decymetrach, każdy punkt względem poprzedniego. Import wycina z nich budynki, wodę i trawniki, które leżą w środku. Obiekt w `objects`: `{ id: 'square:…', kind: 'square', name, use, rings: [obrys, przeszkoda, …], closed, level }`, a dla placu z mapy `{ id, set, was }` albo `{ id, gone: true, was }` (`was` = cały plac).
- Pełna sieć ma na placu tylko kilka linii (`weave`), żeby trasy znały wejścia i mniej więcej odległości. Prostą drogę przez środek liczy dopiero trasa (`straighten`, `around`), a `nearest` daje na placu dokładnie pytane miejsce (`free: true`). Placu z mapy, do którego nic nie prowadzi, `nearest` nie zwraca.
- To, co się styka, sieć łączy sama, choć OpenStreetMap nie ma tam wspólnego punktu (`contact` w `graph.js`): ścieżkę przecinającą obrys placu, koniec ścieżki na jezdni albo chodniku innej drogi, plac przy samej ulicy. Dalsze przerwy łączy reguła `{ id: 'join', kind: 'join', size: metry, except: [[x, z], …] }`: jedna na cały świat, z listą miejsc, które zostają rozłączone.
- `follow(path, { side: 'walk' | 'bike' })` prowadzi po chodniku, po pasie dla rowerów albo prawą stroną jezdni i przechodzi między nimi płynnie. Bez `side` porusza się po osi.

### Teren zmieniony ręcznie
- Wysokość = `mix(teren z mapy, cel, siła) + przesunięcie`, trzy liczby co 1 m (`goal`, `hold`, `lift` w `relief.js`), tylko w kawałkach 50 m, po których szedł pędzel. Teren z mapy zostaje pod spodem, więc nowy import nie kasuje pagórków. W pliku: `terrain`, `ground` (nawierzchnie co 0,5 m i ich lista `palette`).
- Kawałków nie zmieniamy w miejscu: pociągnięcie pędzla kopiuje kawałek przy pierwszym dotknięciu, a historia trzyma dawne.
- Kwadrat z takim kawałkiem ma siatkę co 1 m (`t.n` = 500), pozostałe co 5 m (`GN` = 100). Kto czyta `h` kwadratu, bierze rozmiar z `t.n` albo `cellsOf(h)`.
- Za ziemią idzie wszystko bez własnej wysokości `y`, a także ulice, tory, przewody i ruch (`riseAt`, `city.rise`). Mosty zostają. Nad tunelami i garażami pędzel nie działa (`t.held`, `city.fixedAt`).

### Tunele z edytora
- Obiekt `kind: 'tunnel'` w `objects`: `points`, czyli przekroje `{ x, z, y, g, r, h }`: `y` = wysokość nawierzchni (`null` = na ziemi, wtedy `g` pamięta wysokość ziemi), `r` = promień, `h` = wysokość sklepienia (`null` = ze stylu), `corner` = załom zamiast łuku, `mode` = `under` albo `open` dla odcinka za punktem (brak = dobiera się sam). `style` w punkcie dotyczy odcinka za nim, a `blend` to metry, na których kształt przechodzi z poprzedniego stylu (0 = ostra granica z pierścieniem). Do tego w tunelu `style`, `texture` (zastępuje ściany stylu), `lamps` i `ends`: wygląd początku i końca (`null` = jak chce styl, w budynku `flush`). Tunele zapisane dawniej (`a`, `b`, `width`…) zamienia `modern`. Tunele drogowe z OpenStreetMap to co innego: robi je `map/tunnels.py`, a edytor zamienia je na zwykłe na życzenie (niżej).
- `planOf` liczy przebieg i przekrój co `STEP` metrów; `along` zamienia miejsce na mapie na drogę od wlotu i odległość od osi, `place` odwrotnie. Style odcinków (`STYLES`) i zakończeń (`ENDS`) są w `tunnel-styles.js`; Obrys stylu to `nodes`: `[w bok, w górę, wygięcie]` w jednostkach promienia, a wygięcie to strzałka łuku w połówkach cięciwy (1 = półkole); `styleOf` robi z nich `outline`. Skała, żebra i chodniki są tylko na obrazie, kolizje idą po obrysie. Materiały (`SKINS`) są w `tunnel-view.js`, cegła bez okien i płytki to warstwy `LINING_LAYERS`. Kluczy stylów nie zmieniamy, bo są w zapisach.
- Własne style są w `atlas.linings` (odcinki) i `atlas.portals` (zakończenia), w kodzie `linings` i `portals` w `tunnel-styles.js`. Stylu nie zmieniamy w miejscu, tylko podmieniamy przez `city.setStyles`: tunele, które go używają, budują się wtedy od nowa. `from` to wbudowany styl, do którego tunel wraca po usunięciu własnego. `prop` w stylu to model z atlasu powtarzany wzdłuż tunelu, `model` w zakończeniu stoi przed murem i ma wycięty otwór. Oba są częścią siatki tunelu, więc nie da się ich rozbić; najwyżej `MOST` prostokątów na tunel.
- Teren jest cały, a wykop to komórki bez ziemi w masce otworów (`trenches`). Komórka nad rurą, która wychodzi ze zbocza, ma tylko dziurę do wysokości `OVER` nad sklepieniem (drugi kanał `cutMap`), zbocze wyżej zostaje. Pod ziemią jest ta część, nad którą zostaje co najmniej `ROOF` metrów; reszta to otwarty wykop z murkami. `survey` liczy to na nowo po każdej zmianie terenu.
- `city.H(x, z)` bez wysokości daje nad tunelem powierzchnię, z wysokością podłogę tunelu. Tunel działa dopiero, gdy wczytane są wszystkie kwadraty, na których leży. Kolejność: `createTunnels(…).sync` w `city.update`.
- Tam, gdzie tunel przy ziemi trafia na budynek z mapy, powstaje przejazd: `house` w `survey`, otwór w ścianach z `doors` w `edits.js` (liczony z tuneli, nie zapisywany). Klik w ścianę robi przejazd na wylot (`through` w `bore.js`). Zabytków i modeli z kostek tunel nie wycina.
- Ziemia jest wycinana komórkami 0,5 m, więc przy wlocie nie da się jej uciąć równo ze skosem tunelu: nawierzchnia wychodzi `SILL` metrów przed wlot i `BRIM` na boki, `RISE` nad ziemią, i zakrywa te komórki. To tylko obraz, kolizje kończą się na wlocie.
- `mouths: [początek, koniec]`: ile metrów od końca krzywej stoi ściana wlotu; od niej do zbocza idzie rura także tam, gdzie nie ma nad nią ziemi. `-1` = przy zboczu, `null` = nikt nie wybierał (wtedy przeciągnięcie końca po płaskim zabiera ścianę ze sobą). Ściana wlotu rośnie ze zboczem najwyżej `FOLLOW` metrów nad sklepienie; przy stromszym `reach` przedłuża rurę do stóp zbocza.
- Nad tunelem wybuch nie robi leja.
- Ulica albo tor w tunelu: punkty krzywej mają `in` (identyfikator tunelu) i `y` = podłoga, a punkty tunelu mają `pt` (identyfikator punktu ulicy). Kształt należy do tunelu: `threaded` w `streets.js` przelicza z niego punkty ulicy, także pośrednie `tunel/…` co ok. 8 m. Kto zmienia tunel poza `write` w `bore.js`, woła `streets.rethread`. Kawałek między punktami o tym samym `in` ma w kwadracie tylko wiersz `r` z bitem 2 (nic nie leży na ziemi), a nawierzchnię, pasy i tory rysuje `roadwayOf` w `tunnel-view.js`. Szersza droga poszerza tunel (`roomy`). Ruch i trasa kuriera jadą po wysokościach punktów. Jednym tunelem może biec kilka ulic jedna za drugą (`streetsIn` ma ich listę).
- O tym, że droga idzie tunelem, decyduje węzeł w tunelu, a nie to, że biegnie nad nim (decyzja M 2026-12-31). Przy rysowaniu i przeciąganiu punktu `entry` w `streets.js` łapie wloty i środek tunelu, `routed` ustala, z której strony droga wchodzi, a `laidOut` składa ją z punktami tunelu i dołącza do dróg przy wlotach. Tunel, którym biegnie już droga, nie przyjmuje drugiej.
- „Zmień ten tunel” (`convert` w `streets.js`) zamienia tunel z mapy razem z sąsiadami bliżej niż `CLOSE` metrów: ulice idące jedna w drugą dostają wspólny tunel, `from` w tunelu to lista ulic, do których wraca „Przywróć tunel z mapy”. Krzywa ma wtedy `on: 'ground'` zamiast `'tunnel'`, a `reopen.js` zdejmuje z kwadratu jej `g` i `gw` i zasypuje wykop wysokościami z `v`. Rozgałęzionych (odcinek tramwaju na Franowo) nie zamienia. Przejść pieszych i dróg serwisowych z `tunnel` mapa nie rysuje, więc zostają zablokowane.

### Atlas
- `atlas.models`: kostki, nazwa, autor, licencja i `source` (projekt Blockbench, skala, bok kostki), dzięki któremu kostki można przeliczyć na nowo. Klucz jest stały, nie zależy od treści: podmiana pliku zmienia wszystkie kopie. `landmark:klucz` zamiast klucza z atlasu to kopia zabytku, którego kształt bierze się z kodu.
- Model zrobiony z budynku ma `building: true` (trafia do katalogu Budynki) i `glass`: numery kolorów z `pal`, które są szybami i świecą w nocy. Osie modelu idą wzdłuż najdłuższej ściany, kostka ma 20 cm, w dużych budynkach więcej (`MOST_CELLS`). Budynek z mapy dostaje wtedy `gone`, więc poprawki z OpenStreetMap już go nie dotyczą.
- `kinds` w modelu to powierzchnia każdego koloru z `pal` (numery z `PAL` w `landmarks.js`: 4 szyba, 5 świeci w nocy); gdy jest, `glass` się nie liczy. `from` to zabytek, z którego model powstał: bierze z niego wieże do zwalenia (`tow`), gładką nawierzchnię (`gl`) i promień.
- Edycja kostek: budynek i zabytek stają się najpierw modelem (`toModel` w `objects.js`), a gdy nic nie zmieniono, wracają. W trakcie model rysuje `carve.js`, a ten z mapy jest ukryty (`lm.veil`). Miasto dostaje kształt po 4 s bez zmian i na końcu (`commit`), całość to jeden krok historii; Ctrl+Z w trakcie cofa pojedyncze pociągnięcia. Po edycji model traci `source`, więc nie da się go już przeliczyć z projektu Blockbench.
- `atlas.folders`: katalogi biblioteki, osobno `models`, `textures`, `tunnels` (style tuneli) i `streets` (rodzaje dróg): `{ id, name, items: ['rodzaj:klucz'] }`. Dopóki M ich nie zmieni, nie ma ich w pliku, a edytor pokazuje zestaw początkowy ze `shelf.js`. Po pierwszej zmianie nowa rzecz dopisana w kodzie pojawi się tylko na liście wszystkich.
- `atlas.textures`: obraz (klucz z `atlas.pictures`, każdy obraz raz), ile metrów ściany zajmuje w poziomie, szorstkość, świecenie w nocy, `tint` (mnożenie przez kolor budynku) i średni kolor na attyki, cokoły i gruz. Najwyżej 64.
- Drzewa, auta, słupy i inne rzeczy z mapy są w bibliotece z listy `MAP_THINGS` w `names.js`. Postawiona rzecz to zwykły nowy obiekt z `kind`, a nie model. Bryłę rzeczy, której jeszcze nie ma na mapie, daje `city.sample`. Nowy rodzaj drobiazgu dopisz też do tej listy. Nie ma na niej sygnalizatorów (należą do skrzyżowań), przejść dla pieszych, przewodów i fontann (mapa ich nie rysuje).
- Tekstury miasta są w bibliotece pod kluczami `built:…`, których nie ma w `atlas.textures`. Ściana (`texture: 'built:slab'`) zachowuje balkony i gzymsy swojego rodzaju, dach zmienia `cover`. Każdą teksturę można położyć na ścianie i na dachu; ziemię maluje się pędzlem w trybie Teren.
- `faces` w budynku to tekstury pojedynczych powierzchni: `{ 'pierścień:krawędź obrysu' albo 'roof': { texture, u, v, size, rot } }`; `u`, `v` to przesunięcie w metrach, `size` 1 = naturalna wielkość, `rot` w stopniach wokół środka. Wygrywają z `texture` budynku, a ta z `atlas.materials`. W wierszu `b` są czwartym elementem pola z wysokościami. Zmiana obrysu budynku musi je przeliczyć.
- `wallColor` i `roofColor` w budynku to kolor (`#rrggbb`), przez który mnożona jest tekstura ścian i dachu; `#ffffff` = bez zabarwienia, brak = kolor wylosowany z palety (`WALL`, `ROOF` w `tile.js`). W wierszu `b` piąty i szósty element pola z wysokościami. Nawierzchnie i obrazy bez `tint` zostają przy swoim kolorze.
- Warstwy tekstur rysowanych kodem mają numery poniżej `OWN` w `tile.js`, wczytane obrazy od `OWN` w górę. W `emi` (świecenie) cała jest tylko warstwa 15. W południe świecenia nie widać, więc nową warstwę oglądaj też o złotej godzinie i w nocy (`T=0`, `T=2`).
- `atlas.materials`: rodzaj ściany (`WALLS` w `world.js`) → tekstura w całym mieście. Kamienice na Starym Rynku zostają przy swoich kolorach. Pojedynczy budynek ma zmianę `set: { texture }`, w wierszu `b` klucz tekstury jest trzecim elementem pola z wysokościami. Ściana z wczytanym obrazem traci balkony i gzymsy, bo pasowały do okien z dawnej tekstury.
- Kopie jednego modelu mają wspólne kostki i jeden `Pool` na poziom szczegółów (`shapes` w `landmark-view.js`). Trafiona kopia dostaje własne kostki i siatkę (`detach`). `SITES[…].shape` to `klucz@numer`, numer rośnie przy zmianie kształtu.

### Świat: baza, zmiany, kwadraty
Projekt formatu i etapy (zatwierdzone przez M 2026-12-29): https://claude.ai/artifact/XJ4PbNtLA6GayFXcLihKL7. Kolejność etapów i wygląd edytora ustala nowszy projekt, zatwierdzony przez M 2026-12-30: https://claude.ai/artifact/KRzh3oEhLbWp7rBvYYo8vL. Wszystkie osiem etapów jest zrobionych (drogi według https://claude.ai/artifact/9gZSYJ9BHPSYxrMYjY5wgU), poza osobnym repozytorium mapy. M 2026-12-30: kolejne etapy robimy po kolei, bez czekania na ocenę każdego.
- `data/base/I_J.json` to baza: obiekty z importu, których nikt nie edytuje ręcznie. Budynki, płoty, obszary i krzywe są w tabelach (`columns`, `rows`), rzeczy (drzewa, latarnie, detale) w listach liczb z identyfikatorami tam, gdzie zna je OpenStreetMap. `ground` to teren bez dróg, zapisany jak `h`. `base/world.json` ma punkt zero, datę danych i trasy.
- Czytaj bazę tylko przez `readBase`. Krzywa ma tam punkty (identyfikator punktu jest wspólny dla ulic, które się w nim łączą) i odcinki z pasami od lewej do prawej.
- Identyfikator: `osm:w…`/`r…`/`n…`, `u:…` dodane ręcznie, `rodzaj@x,z` dla rzeczy bez własnego numeru (krzaki, auta), `landmark:klucz` dla zabytków, `osm:w…/x,z` dla kawałka płotu.
- Zmiana: `{ id, gone: true }`, `{ id, set, was }` (`was` = wartości z mapy w chwili edycji, potrzebne przy nowym imporcie) albo cały nowy obiekt z `kind`. Zmiana obiektu z bazy ma też `home`, czyli kwadrat, w którego pliku on leży.
- `compileTile` przelicza na wiersze: `b`, `f`, `t`, `o`, `s`, `u`, `c`, `x`, `p`, `z`. Pozostałe klucze (teren, ulice, tory, mosty, tunele, linie, zieleń) przechodzą z kwadratu bez zmian, dopóki nie powstaną ich etapy. Worker robi to tylko dla kwadratów, w których są zmiany obiektów, reszta gry nie pobiera bazy.

### Poziomy szczegółów
- Najwięcej kosztuje procesor, czyli liczba wywołań rysowania i obiektów w scenie, a nie trójkąty. Nowy drobiazg dopisuj do `PROPS`, nie twórz dla niego osobnej siatki w kwadracie.
- Sąsiednie poziomy przenikają się wzorem punktów według odległości od kamery. Cień rzuca tylko to, co leży w zasięgu mapy cienia.

### Materiały a wydajność
three.js przelicza ustawienia materiału przy każdej zmianie rodzaju obiektu lub zestawu świateł, więc:
- osobny materiał dla siatek zwykłych, `InstancedMesh` i `InstancedMesh` z kolorami (każdy `Pool` ma własny), a dla `InstancedMesh` rzucających cień `shadowInstanced`;
- nowe światło ma być na warstwach 0 i 1 (`layers.enable(1)`);
- przezroczysty materiał dwustronny z mieszaniem addytywnym ma `forceSinglePass`.

### Ruch uliczny
- Rozkład dobowy (`HOURS`) jest zmierzony: kordon centralny Poznania, 8 maja 2019. Natężenie na poszczególnych ulicach jest oszacowane przez `map/flow.mjs`: podróże między budynkami i wlotami na mapę, najszybszą trasą z omijaniem korków. Sprawdzają je pomiary na mostach i ulicach centrum (`COUNTS`), model myli się na nich zwykle do dwóch razy, a na kilku ulicach (Święty Marcin, Strzelecka) dużo bardziej.
- Gra nie ma zegara. Pora dnia w `TIMES` ma godzinę `hr`: złota godzina 16 (szczyt), południe 12, noc 23.
- Auto nie jedzie wprost po linii ulicy (ma ona załamania i uskoki): przednia oś goni punkt przed sobą, tylna jest ciągnięta (`steer`). Bliżej niż `look` metrów przed zakrętem auto już skręca, a przy dużym skręcie (`bend`) zwalnia.
- Gdy pasów ubywa, auta z pasów, które się łączą, jadą na suwak przez ostatnie 35 m (`merging` w `driveCar`); gdy przybywa, każde auto losuje jeden z pasów, na które dzieli się jego pas (`spread`). Mierzy to `node merge.mjs`.
- `SHOWN` to liczba aut w grze na jedno prawdziwe. Limit aut (`NC`) jest osiągany tylko w szczycie w centrum.

### Trudność kuriera
- Liczby są w `CC` w `courier.js`, liczba ścigających i blokady w `JOBS` (`caps`, `blocks`). Zlecenie ma być napięte, ale do przejścia, także dla kogoś, kto strzela przez połowę czasu.
- Ścigający ginie, gdy skończy mu się wytrzymałość albo zostanie mu mniej niż połowa kostek (`CFG.wreck`). Ranny jest wolniejszy, lżejszy i słabiej taranuje (`vigour`).
- Gdy auto stoi dociśnięte do przeszkody, pościg po `pin.after` sekundach cofa się na `pin.room` sekund i daje się odepchnąć (`pinTick`).

### Garaże podziemne
- Powstają tylko ze zdjęć i danych od M. Repozytorium jest publiczne: zdjęć do niego nie dodajemy, prawdziwych tablic rejestracyjnych i osób nie odtwarzamy.
- Nowy garaż to funkcja w `garages.js` złożona z gotowych elementów (`pillar`, `bays`, `lockers`, `stairs`, `tubes`, `grate`…) i wpis w `GARAGES`. Kurier dostaje go sam (`PL`), osobno dopisuje się tylko zlecenie. Plan ma własne osie: u od bramy w głąb, v w prawo, wysokości od podłogi głównej hali.
- Prześwit jest większy niż w rzeczywistości (3 m zamiast ok. 2,2 m), żeby zmieściła się kamera za autem.
- `city.H(x, z, y)` bez `y` daje ulicę, z `y` podłogę garażu pod nią. Kto pyta o teren dla czegoś, co może być pod ziemią, podaje `y`.
- Wnętrze nie używa świateł: jasność liczy raz `bake`, dlatego jest niezależna od pory dnia. Auta w środku oświetla tylko światło nieba, które `index.html` podnosi, gdy gracz jest pod ziemią.
- Ściany, słupy i komórki są niezniszczalne, zaparkowane auta nie. Wybuch na powierzchni nie robi leja nad garażem.

### Skrzyżowania i światła
- Skrzyżowanie to grupa bliskich węzłów (`LINK_LIT`, `LINK`, `SPAN` w `junctions.js`), np. obie jezdnie razem. Wjeżdża się w nie z linii zatrzymania dopiero wtedy, gdy jest zielone, tor nie przecina się z torem kogoś, kto już jedzie, a za skrzyżowaniem jest miejsce (`mayEnter` w `traffic.js`). Dotyczy to też autobusów i tramwajów.
- Bez świateł kolejno: rondo, klasa ulicy, dużo większy ruch, prawa ręka; skręcający w lewo ustępuje jadącym z naprzeciwka. Kto utknął przed linią, traci kolejkę (`revoke`).
- Autobus i tramwaj zajmują naraz kilka skrzyżowań, jeśli nie mieszczą się między nimi (`enterAll`). Linia zatrzymania może leżeć na wcześniejszym odcinku (`way`, `room` w `junctions.js`), bo mapa dzieli ulice na krótkie kawałki. Autobus lub tramwaj, który utknął na ponad 80 s z dala od gracza, przenosi się w inne miejsce trasy (`leave`).
- Każde skrzyżowanie ma ten sam cykl 60 s i własne przesunięcie. Fazy (1 do 3) wynikają z tego, które wloty na wprost się nie przecinają, a długość zielonego z natężenia ruchu. Regułę `light` powtarza shader w `signals.js`: zmieniaj obie naraz.
- Gdy w `edits.json` są ulice albo skrzyżowania, `rewire` w `network.js` przerabia sieć przy starcie (ok. 0,2 s): dawne ulice rozpoznaje po położeniu (`was`), nowe łączy tam, gdzie wspólny jest identyfikator punktu. Dwie jezdnie jednej krzywej to dwie ulice jednokierunkowe, rondo to ulice w pierścieniu, połączone węzły to jedno skrzyżowanie (`joined`). Natężenie nowej ulicy to największe z usuniętych równoległych ulic do 25 m, a bez nich zwykłe dla klasy. Światła: `lights` w skrzyżowaniu, a gdy go brak, świecą tam, gdzie świeciły. Bez takich zmian sieć jest dokładnie ta z plików.
- `nodes` w `signals.json` mówi, który węzeł należy do którego skrzyżowania z pliku.
- `signals.json` pasuje tylko do `traffic.json`, z którego powstał; po każdej zmianie mapy uruchom `map/signals.mjs`.

### Nowy pojazd
Wpis w `FLEET` i funkcja modelu w `buildVehicle`. Nie przybywa od tego wywołań rysowania, ale każde auto przelicza wierzchołki całego swojego zestawu, więc z daleka podobne rodzaje pożyczają model (`far`). Udziały może podmienić drugi argument `pickKind`.

### Nowy model
Funkcja zwraca `Vol(...).finish(h)`, a wpis w `SITES3` podaje środek, oś `a`, promień `r`, budynki do pominięcia `skip` i wieże do zwalenia `tow`. `gl` to gładka powierzchnia pod koła, bo stopnie kostek zatrzymują auto. Duże obrysy wypełniaj `prism`, nie `Vol.poly`.

## Przeliczanie mapy
Całość z nowego pliku robi `PYTHON=python3 bash rebuild.sh PLIK.osm.pbf` w `map/` (ok. 10 minut): punkty 3–10 poniżej, `data/history` i przeniesienie zmian. Datę bierze z pliku. Potem w `tests/`: `node world.mjs`, `node overview.mjs` i test `carry`. Nowsze dane pobieramy tylko na prośbę M.

1. `pip install -r map/requirements.txt`, potem w `map/`: `gcc -O3 -shared -fPIC burn.c -o burn.so -lm`.
2. Do `map/` wrzuć `poznan.osm.pbf` (wycinek BBBike, ok. 43 MB, nie trzymamy go w repo).
3. `python3 prep.py` (ok. 2,5 min) tworzy `out/`. Woła `traffic.py` (a ten `transit.py`) i `details.py`.
4. `python3 bridge_data.py` odświeża `game/city/bridge-data.js`.
5. `node flow.mjs out --streets` (ok. 45 s) tworzy `out/flow.json` i porównuje go z pomiarami. `flow.json` musi pochodzić z tego samego przebiegu co `traffic.json`.
6. W `tests/`: `node clean.mjs ../map/out` usuwa drobiazgi stojące w modelach.
7. W `map/`: `node junctions.mjs out` porządkuje skrzyżowania i mosty: linie, barierki, płoty, sygnalizację i słupy na jezdni, wjazdy. Uruchamiaj raz, na świeżych danych.
8. W `map/`: `node signals.mjs out` (ok. 10 s) tworzy `out/signals.json`.
9. Skopiuj `map/out` do `game/city/data`, ale nie kasuj tam `edits.json` ani `atlas/`: to zmiany z edytora, `map/` ich nie tworzy.
10. Najpierw baza i kształt ulic, potem reszta; dokładną kolejność (`sides.py`, `shape.mjs`, `joints.mjs`, `bake.mjs` po `decks.mjs`; `joints.mjs` potrzebuje sieci i przepisów, dlatego `ways.mjs` i `laws.mjs` idą dwa razy; a `signals.mjs` dopiero po nich) ma `rebuild.sh`. `bake.mjs` uruchamiaj raz, na świeżych danych. W `map/`: `node base.mjs ../game/city/data ../game/city/data/base` tworzy bazę z gotowych kwadratów i pliku `source.json`, który zapisuje `prep.py` (`source.py`). Potem `node decks.mjs ../game/city/data` (mosty i wysokości ulic na płytach, raz na świeżej bazie), `node passing.mjs ../game/city/data` (krzywe wchodzące do sąsiednich kwadratów), `node places.mjs ../game/city/data` (nazwy ulic do szukania w edytorze), `node ways.mjs ../game/city/data` (krzywe dla sieci ruchu), `python3 laws.py poznan.osm.pbf laws.json` z `node laws.mjs laws.json ../game/city/data` (przepisy), `python3 squares.py poznan.osm.pbf ../game/city/data` (place, ok. 20 s) i w `tests/`: `node world.mjs` oraz `node overview.mjs` (obraz miasta do mapy w rogu edytora, `data/overview.webp`). Datę danych podaje zmienna `MAP_DATE`.

Po zmianie danych losowe drzewa mogą stanąć w modelu. Sprawdza to `pr.mjs`, a wyjątki są w `NOTREE`.

## Testy
`cd tests && npm install`, potem `bash t.sh NAZWA`:
- `fin`: trzy zlecenia do garażu; `reg`: trasy, pościg, wyspa; `ga`: garaże
- `gar`: garaże podziemne (`PART=view|flat|drive|over|job` = zrzuty `output/gar_*.jpg`, migoczące ściany w jednej płaszczyźnie, przejazd przez hale, upadki na dach i lot pod sufitem, zlecenie do garażu i z garażu; `T=2` = noc, `W=gate,aisle` = wybrane widoki)
- `m2`: zrzuty z `views.mjs` do `output/n_*.jpg` (`T=2` = noc); `z3`: jazda, lądowanie i walenie z `cases.mjs`; `dbg`: przejazd po mostach
- `pf`: trójkąty i wywołania rysowania; `brk`: rozbijanie detali
- `foe`: czas zniszczenia ścigających działkiem, szkody od muru, wyjazd spod ściany przy 0–3 ścigających (`PART=gun|wall|pin`)
- `bot`: całe zlecenia przejechane przez automat, z przyczynami strat (`JOBS=0,1,2`, `V=` prędkość w m/s, `DUTY=.5` = strzela przez połowę czasu, `LIM=` limit w sekundach; stadion trwa ok. 9 min, więc uruchamiaj `node test.mjs bot`, bo `t.sh` przerywa po 290 s)
- `fleet`: zrzuty wszystkich pojazdów do `output/fleet_*.jpg`, strzały i siła zderzenia potrzebne do rozbicia każdego rodzaju
- `rk`: celność rakiet względem celownika i zrzuty szuflad do `output/rk_*.jpg` (`PART=aim|foes|fly|road` = jedna część)
- `slow`: wolny lot, hamowanie i lądowanie na S; linie `untouched` (lot bez S) mają być identyczne przed zmianą i po niej
- `tun`: przejazd autem przez każdy tunel i lądowanie nad nim (`FROM=0 W=3` = co trzeci)
- `wire`: zrzuty podglądu siatki i zgodność krawędzi z trójkątami (`W=park` = jeden widok)
- `traf`: ruch przy Kaponierze o trzech porach dnia, zrzuty `output/traf_*.jpg`
- `lights-view`: zrzuty po podanym czasie ruchu (`F=widoki.json` jak w `spot`, `S=60,80` sekundy, `T=2` = noc)
- `free`: wolna kamera: sterowanie, zatrzymana gra, doczytywanie wokół kamery, link do miejsca i powrót, zrzuty `output/free_*.jpg` (`PART=play|link` = jedna część)
- `ramp`: jazda pod górę po przechylonych płytach z atlasu, postój na nich i zeskok
- `hill`: jazda przez usypany pagórek w parku i na ulicy (szarpnięcia, odległość od ziemi, trójkąty) i lej w pagórku
- `tunnel`: tunel z edytora w grze: przejazd w obie strony, jazda po zboczu nad nim, tunel pod płaskim terenem, brama w budynku, zrzuty `output/tunnel_*.jpg`
- `prof`: profiler znajduje podłożone przycięcia i sprząta po sobie (`FLY=20` = dodatkowo 20 s lotu)
- `lod`: trójkąty, wywołania i obiekty w siedmiu miejscach z podziałem na rodzaje, zrzuty do `output/lod_*.jpg` (`W=park` = jedno miejsce, `P=` przedrostek, `T=2` = noc); `lodfly`: koszt wybierania poziomów w szybkim locie
- `spot`: zrzuty dowolnych miejsc z pliku `F=widoki.json`, `{nazwa: [x, y, z, cel x, y, z]}`
- `gt`: trójkąty terenu, zrzuty z siatką i leje po wybuchach (`W=crater` = jeden widok)
- `node editor.mjs` (ok. 15 min, `PART=blank|whole|apart|tracks|taking|joining|arriving|feet|slips|review|move|select|frame|kinds|cuts|gates|tunnel|mouths|lining|style|passage|roads|lanes|junctions|mapped|avenida|bridges|spans|under|nodes|network|rules|paths|links|squares|trace|lines|tubes|library|folders|pose|solid|things|build|groups|voxels|carved|built|paint|terrain|views|play` = jedna część, `whole` skrzyżowanie przesuwane, obracane, kopiowane i usuwane (ok. 1 min), `arriving` drogi doprowadzane do innych, przedłużane i scalane, nowe pasy, odwracanie kierunku i przejście bez chodnika po jednej stronie (ok. 2 min), `blank` pusty świat z ruchem, `taking` skrzyżowania z mapy przejęte, zamienione w ronda i przywrócone, rondo położone na Kaponierze, dawna wersja robocza (`PLACE=corner|big|ring|switches|laid|tracks|old` = jedno miejsce; zapisuje `output/edits_taken_*.json` dla `lights.mjs` i `network.mjs`), `apart` odłączanie dróg, droga z połączeń, strzałki na podjeździe (`ONLY=blank|map`), `tracks` tory: pojedyncze z podwójnym, z chodnikiem na końcu, przed Mostem Dworcowym, na rozjazdach i w środku ciągu (`ONLY=blank|map|switches`), `joining` Most Dworcowy zbudowany od zera z połączeń pasów (ok. 1 min), `frame` ramka zaznacza to samo co klik (`W=low` = jeden widok), `slips` strona poszerzenia i łącznice dołączane do pasów, `review` wersja robocza po nowych danych i lista do sprawdzenia, `avenida` to sprzątanie i rysowanie od nowa skrzyżowania z Mostem Dworcowym, `bridges` zwykły most, `spans` nowy most i style mostów, `under` ulice i tory w tunelach, `nodes` droga prowadzona przez węzeł w tunelu, `network` tryb „Sieć ruchu”, `rules` reguły odcinków i zakazy skrętu, `paths` własne ścieżki i rodzaje ruchu, `feet` chodniki, drogi rowerowe i przejścia, `links` łuk z sieci ruchu przejęty do zmiany (`ONLY=rail|lanes|paths` = jedno miejsce), `squares` place i zbiorcze łączenie przerw, `trace` narzędzie „Sprawdź trasę”, `lines` przystanki i linie, `tubes` tunele z mapy zamienione i przywrócone (`ONLY=Hetmańska` = jeden, `ALL=1/2` = pierwsza połowa wszystkich na mapie), `mouths` wloty przy stromym zboczu i ich wysuwanie, `lining` gotowe style tuneli i zakończeń, `style` edytor własnych stylów, `lanes` rodzaje dróg i przekrój, `junctions` skrzyżowania, które powstają same, `mapped` skrzyżowanie z mapy kliknięte, zmienione i przywrócone, `move` mierzy kamerę z siedmiu wysokości i kątów, `KINDS=tree,bench` = wybrane rodzaje, `pose` to przechylanie i skala, `solid` budynek zamieniony na model, `build` budynki z obrysu, dziedzińce i dachy, `groups` grupy i rozsypywanie, `voxels` edycja kostek w nowym modelu i kopiach, `carved` w budynku i zabytku, `QUICK=1` pomija w nim próbę każdego rodzaju; najwyżej dwie części naraz, bo inaczej miasto nie zdąży się wczytać): edytor świata: zaznaczanie, przesuwanie, obrót, powielanie, usuwanie i przywracanie każdego rodzaju obiektu, otwory, atlas ze stu kopiami i teksturami, zapis, odczyt i `publish.mjs`, „Zagraj tutaj”, zrzuty `output/editor_*`
- `node loading.mjs`: jak szybko edytor wczytuje miasto po skoku i w locie (`NET=` opóźnienie sieci w ms, `MBPS=` łącze)
- `node city.mjs` (ok. 1 min): mapa bez gry: granica importów, demo z warstwami i bez, zrzuty `output/city_*.jpg`
- `node people.mjs` (ok. 1 min): piesi i rowerzyści w demie: ruch bez przeskoków, wysokość, zrzuty `output/people_*.jpg`
- `through`: przejazdy narzędziem „Tunel” przez wiele budynków: jazda środkiem, bokiem i na skos, ukryte ściany, gruz po trafieniu obok
- `undergo`: najdłuższa ulica pierwszego zlecenia schowana w tunelu: trasa, auta i przejazd gracza po jego podłodze
- `tubes`: ruch i przejazd gracza przez zmienione tunele Hetmańskiej (najpierw `ONLY=Hetmańska PART=tubes node editor.mjs`, zapisuje `output/edits_tubes.json`)
- `detour`: pierwsze zlecenie kuriera na ulicy wygiętej w edytorze: trasa, jej wysokość i auta
- bez przeglądarki: `node riding.mjs [sekundy]` (ok. 20 s, `PART=bridge|ring|avenue|lines` = jedno miejsce, `V=1` = liczba przejazdów po każdym połączeniu) ruch po połączeniach pas do pasa: sieć i trasy zgodne z nawierzchnią, auta na skrzyżowaniu, rondzie i w poprzek alei, linie tramwajów i autobusów; `node rights.mjs [sekundy]` (ok. 1 min) pierwszeństwo, stop i fazy świateł ustawione na końcach dróg; `node paving.mjs` (ok. 5 s) nawierzchnia z połączeń pasów: Most Dworcowy i rondo z `joined.mjs`, szerokości na stykach, wyspy, chodniki, wysokości; `node linked.mjs` (chwila) rachunki łączenia pasów; `node onward.mjs` (chwila) dwie drogi zamienione w jedną; `node ends.mjs [ile]` (ok. 5 s) nowa droga i nowy tor dołączone do końców z całego miasta: wolnych, na rozjazdach i w środku ciągu, razem z siecią ruchu; `node shape.mjs [-v]` (ok. 40 s) poszerzenia i łącznice całego miasta: kwadraty zgodne ze swoimi surowymi wierszami, jezdnie w budynkach, skoki szerokości, skrzyżowania z kilku węzłów (obrysy, budynki, latarnie i sygnalizatory na jezdni) (`-v` = lista miejsc do obejrzenia); `node slips.mjs [sekundy]` (ok. 15 s) poszerzenia i łącznice dołączone do pasa: kształt, połączenia, auta na łuku; `node squares.mjs` (ok. 25 s) place i łączenie przerw w sieci, trasy przez place i wokół przeszkód; `node transit.mjs [minuty]` (ok. 30 s) przystanki i linie: dane, zmiany z edytora, objazdy, postoje w ruchu; `node routes.mjs` (ok. 10 s) sieć dla gier: trasy dla każdego, kto się porusza, zakazy wjazdu, zamykanie ulic i ruch, który je omija; `node links.mjs [minuty]` (ok. 40 s) ręczne połączenia pasów: łuki, trasy i auta, które po nich jadą bez przeskoków; `node drive.mjs [sekundy]` (ok. 2 min, `PART=link|track|street` = jedna część) tramwaje i auta na ręcznych połączeniach: kształt, objazd po usunięciu, tor przepięty na sąsiedni, ulica podzielona w środku, zamknięty wlot; `node rules.mjs` (ok. 15 s) reguły z edytora w obu sieciach, w trasach i w ruchu; `node laws.mjs` (ok. 15 s) przepisy z OpenStreetMap w obu sieciach i w ruchu, zniesione i zostawione po zmianie ulicy; `node carry.mjs` (ok. 1 s) zmiany przeniesione na nowsze dane: numery, podziały, sprzeczności, skrzyżowania, grupy; `node graph.mjs` (ok. 10 s) sieć wszystkiego, co się porusza: zgodność `ways.json` z bazą, pasy, problemy, zmiany z edytora; `node network.mjs [sekundy]` (ok. 20 s) sieć ruchu po zmianach ulic: kopie bez zmian, usunięcie, nowe skrzyżowanie, dwie jezdnie, rondo, autobus i tramwaj (`EDITS=plik.json AT=x,z` = ruch na zmianach z pliku), `node world.mjs` (ok. 5 s) baza przeliczona na kwadraty ma dać dokładnie te same wiersze, do tego zmiany obiektów i odczyt `edits.json` w wersji 1, `node streets.mjs [co który kwadrat]` czy każdy wiersz ulicy należy do jednej krzywej z bazy i czy linie wychodzą te same, `node jn.mjs ../game/city/data` barierki w poprzek jezdni, sygnalizatory i latarnie na jezdni (mają być zera), `node merge.mjs [minuty] [ile miejsc]` zwężenia i poszerzenia poza skrzyżowaniami: auta wjeżdżające w siebie i zajętość pasów, `node lights.mjs [minuty] [miejsce]` (`EDITS=plik.json AT=x,z` = miejsce ze zmianami z pliku) skrzyżowania: pojazdy wjeżdżające w siebie, przejazdy na czerwonym, przepustowość, czekanie i czas procesora (`WHERE=5` = najgorsze miejsca, `PAIRS=1` = opis par, `SEED=1` = powtarzalny przebieg; zatory widać dopiero po ok. 10 minutach ruchu na Kaponierze), `node flow.mjs [minuty] [miejsce]` ruch uliczny: liczba aut o trzech porach, postoje, zawracanie, kolejki na bocznych, przeskoki pozycji i obrotu, `node smooth.mjs ../game/city/data [-v]` równość dróg i torów: odstępstwo nawierzchni od profilu, zmiana nachylenia na 8 m, spadki (`-v` = 30 najgorszych miejsc; przy tunelach bywają fałszywe trafienia), `node terrain.mjs` dokładność i szczelność siatki terenu na wszystkich kwadratach, `node bt.mjs [modele]` rozmiary, `node sk2.mjs ../game/city/data/` budynki wchodzące w modele, `node rd.mjs [modele]` drogi i tory przez modele, `node pr.mjs ../game/city/data/` rzeczy w modelach, `node gb.mjs` garaże w budynkach

Po większej zmianie: `fin`, `reg` i zrzuty miejsc, których dotyczyła.
