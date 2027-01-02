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
- Pełny edytor świata (`game/city/editor.html`), etapami. Projekt zatwierdzony przez M 2026-12-30: https://claude.ai/artifact/KRzh3oEhLbWp7rBvYYo8vL. Każdy etap trafia do podglądu. M 2026-12-30: robić dalej według planu, bez pośpiechu.
  1. Obiekty i nowy układ ekranu: zrobione, czeka na ocenę M.
  2. Biblioteka z katalogami, obrót w każdej osi, skalowanie, budynek zamieniany na model: zrobione, czeka na ocenę M.
  3. Teren: pędzle, rampa, garby, malowanie nawierzchni: zrobione, czeka na ocenę M.
  4. Otwory z zakresem wysokości i tunele: zrobione, czeka na ocenę M.
  5. Drogi, tory i mosty: krzywe z pasami, sprzątanie resztek i mosty zrobione, czekają na ocenę M; dalsze kroki niżej. 6. Budowanie od zera (budynek z obrysu, dziedzińce, dachy, rozsypywanie drzew) i grupy: zrobione, czeka na ocenę M. 7. Edycja kostek w modelach, budynkach i zabytkach: zrobione, czeka na ocenę M. 8. Nowe dane OpenStreetMap i inne światy: zrobione, czeka na ocenę M.
- Zostało z etapu 1: słup energetyczny przesuwa się bez przewodów; komin, maszt i słup nie mają podglądu w ruchu; sygnalizatory można tylko usuwać; ruch uliczny nie wie o przesuniętych obiektach.
- Do sprawdzenia na prawdziwym modelu od M. Dotąd edytor widział tylko model próbny, napisany ręcznie według źródeł Blockbench.
- Uwagi M z 2026-12-30, zrobione: szybsze wczytywanie, mapa 2D w rogu, drzewa, auta i słupy w bibliotece, malowanie teksturami (ściana, wszystkie ściany, cały budynek, rodzaj ścian w całym mieście; przesunięcie, obrót, skala, dopasowanie).
- Edycja kostek, zostało: wielkości kostki nie da się zmienić w gotowym modelu; nie ma zaznaczania i kopiowania fragmentu; mostów z własnym modelem nie da się edytować.
- Tekstury: zabytki i modele maluje się narzędziem „Kostki”. Balkony i gzymsy znikają pod teksturą, która nie jest ścianą z miasta.
- Otwory i tunele, zostało: tunele się nie rozgałęziają; pod budynkiem przechodzi, ale jego fundamentów nie widać; auta jeżdżą tunelem, gdy poprowadzi się nim drogę, przy wlocie nie ma skrzyżowań pod ziemią; tunel nie omija tuneli drogowych i garaży, na które trafi.
- Tunel przez budynek (uwaga M z 2026-12-30): zrobiony przejazd. Po zburzeniu budynku obudowa przejazdu zostaje.
- Tunele od nowa (życzenie M z 2026-12-30): krzywa z punktami przekroju (promień, wysokość nawierzchni), loft między nimi, style segmentów i zakończeń do tworzenia. Projekt zaakceptowany przez M 2026-12-30: https://claude.ai/artifact/5c64kqpakEe7rQ1UvNAiHm. Kroki: krzywa i punkty (zrobione, czeka na ocenę M), gotowe style (zrobione, czeka na ocenę M), edytor stylów (zrobiony, czeka na ocenę M), tunele drogowe z mapy (zrobione, czeka na ocenę M). Zostało w stylach: w portalu i jako słup można użyć tylko własnych modeli z kostek, nie zabytków ani rzeczy z mapy; modele w tunelu są niezniszczalne.
- Drogi, tory i mosty od nowa (życzenie M z 2026-12-30): projekt zaakceptowany przez M 2026-12-30: https://claude.ai/artifact/9gZSYJ9BHPSYxrMYjY5wgU. Kroki: wspólna krzywa z tunelami, sprzątanie resztek i mosty jako obiekty (zrobione, czeka na ocenę M), rodzaje i pasy (zrobione, czeka na ocenę M), skrzyżowania (zrobione, czeka na ocenę M), ruch (zrobione, czeka na ocenę M), style mostów i nowe mosty (zrobione, czeka na ocenę M), drogi w tunelach z edytora (zrobione, czeka na ocenę M), tunele drogowe z mapy (zrobione, czeka na ocenę M). Zostało: rozgałęziony odcinek tunelu na Franowo; woda na jezdni w tunelach położonych niżej niż Warta (Zagórze), także w wersji z mapy; między zamienionymi tunelami obok siebie (Hetmańska) stoi ściana zamiast otwartej przestrzeni; w teście `tun` auto zatrzymuje się w tunelu tramwaju na Franowo (3047,2122), tak samo przed tą zmianą. Zastępują części 2 i 3 etapu 5. Style tuneli robimy po kroku drugim. Sprawdzian: skrzyżowanie przy Avenidzie.
- Sieć ruchu, czyli graf dla aut, tramwajów, pieszych i gier (życzenie M z 2026-12-31): projekt zaakceptowany przez M 2026-12-31: https://claude.ai/artifact/GaW4aGNFXijRq1YnF95Ubk. Etapy: 1. widok w edytorze (zrobiony, czeka na ocenę M), 2. funkcje sieci dla gier (zrobiony, w edytorze widać go jako „Sprawdź trasę”), 3. edycja (zrobiona, czeka na ocenę M), 4. reguły z OpenStreetMap (zrobione, czeka na ocenę M), 5. przystanki i trasy (zrobione, czeka na ocenę M), 6. piesi i rowery (zrobione, czeka na ocenę M). Piesi i rowerzyści w samej grze to osobne zadanie.
- Sieć ruchu, zostało z etapu 3: reguła odcinka przeciętego później nowym skrzyżowaniem zostaje tylko na jednej z części; kto może jechać, ustala się dla całego odcinka, a nie dla pojedynczego pasa (buspas robi się w trybie „Drogi i mosty”); zakaz obejmuje dwa sąsiednie odcinki, więc na skrzyżowaniu dwujezdniowym zakaz zawracania trzeba ustawić w węźle na środku; zamiast własnych kategorii dróg są etykiety i pięć klas ruchu; po własnych ścieżkach nic jeszcze w grze nie jeździ, bo to zadanie gry.
- Sieć ruchu, zostało z etapów 1 i 2: kurier i ruch uliczny jeżdżą po wspólnym szkielecie ulic z `traffic.json`, a pełna sieć (piesi, rowery, dojazdy, tory) jest osobno, bo szkielet ma wysokości, światła i natężenie; pełna sieć nie zna wysokości tuneli z OpenStreetMap; połączeń pasów na skrzyżowaniach nie ma jeszcze w `map.network`; problemy nie biorą pod uwagę zakazów skrętu.
- Sieć ruchu, zostało z etapu 4: 158 zakazów, które w OpenStreetMap opisano przez odcinek, a nie przez punkt (głównie zawracanie na dwóch jezdniach), jest pominiętych; ulica z różnym ograniczeniem w obu kierunkach dostaje niższe; zakazy zależne od godziny albo pory roku pominięte; strzałki namalowane na jezdni w grze ich nie pokazują, widać je w panelu edytora; trzy ulice z `oneway=-1` mają w danych mapy odwrotny kierunek (do poprawienia w `prep.py` przy nowym imporcie).
- Sieć ruchu, zostało z etapu 5: rozkładu jazdy nie ma, jest tylko liczba pojazdów na linię i „tylko w nocy”; tramwaje, których tory są w OpenStreetMap w budowie (Ostrów Tumski, Wierzbięcice), jadą w danych objazdem do 5 km; zatoki i wiaty nie idą za przesuniętym przystankiem; linia nie wybiera pasa, jedzie przy krawężniku; przy Kaponierze pojazdy komunikacji częściej niż przed zmianą nachodzą na siebie, bo linii jest trzy razy więcej.
- Sieć ruchu, zostało z etapu 6: przesunięty albo nowy budynek nie jest przeszkodą na placu (trzeba ją narysować); płoty nie przeszkadzają w łączeniu przerw; 779 z 4539 placów nie ma dojścia, bo w OpenStreetMap leżą osobno, głównie na podwórkach; po łączeniu przerw kilkanaście miejsc krótszych niż 2 m trzeba połączyć ręcznie; pierwsze policzenie sieci trwa ok. 5 s zamiast 1 s, w tle; postacie w demie nie czekają na światła ani auta i przenikają się.
- Ręczne połączenia pasów i torów, przebudowa po uwagach M z 2027-01-01 (plan: https://claude.ai/artifact/MfBbbUxdWiNh1qUt6FTcyr, zatwierdzony przez M 2027-01-01). Zrobione wszystkie pięć kroków, czeka na ocenę M: wszystko pod „Wybierz” (klik, przepinanie, kształt, podział, usuwanie, nowe połączenie także ze środka linii), dla pasów, dojazdów, torów, chodników, ścieżek i dróg rowerowych, a auta, tramwaje i pociągi jadą po takich połączeniach. Zostało: połączenie pasów poprowadzone przez cudze skrzyżowanie nie pilnuje jego świateł; fazy świateł się nie zmieniają; piesi i rowerzyści w demie trzymają się tras, ale nie wygiętego kształtu łuku; łuk ze ścieżki prosto na chodnik ulicy trzeba dodać ręcznie.
- Tryby widoku w edytorze (życzenie M z 2026-12-30): zrobione, przycisk „Widok” (V).
- Wygląd ulic, kroki 1 i 2 (projekt: https://claude.ai/artifact/7TJ6UxCoLPNaDwPQr6uPEP, zatwierdzony przez M 2027-01-01): zrobione, czeka na ocenę M. Pas przybywa z jednej strony, łącznica dołącza do pasa z klinem. Od 2027-01-01 (wybór M) te reguły działają w całym mieście: 4260 odcinków, 847 łącznic, 532 kliny; miejsca do obejrzenia wypisuje `node shape.mjs -v`. Zostało z analizy (https://claude.ai/artifact/Kqjgcf958tcLnxrBG3mUt9), na znak M: strzałki i linie zatrzymania na jezdni, wyspy z obrysów OpenStreetMap i przejazdy rowerowe; sygnalizację M odłożył(a) na później.
- Duże skrzyżowania z kilku węzłów (491 w całym mieście, decyzja koordynatora z 2027-01-01, sprawdzianem był Most Dworcowy): zrobione, czeka na ocenę M. Jedna nawierzchnia z zaokrąglonymi rogami, wyspami i pasami zieleni. Zostało: na Moście Dworcowym i na innych skrzyżowaniach na płycie między torami widać kilka małych trójkątów płyty; krawężnik przy wlocie przechodzi w poprzek torów tramwajowych w zieleni; chodniki nie idą za nowymi rogami, leżą tam, gdzie je ma mapa; skrzyżowania z jednego węzła mają dawne rogi.
- Ulice, zostało: ruch jest widoczny w grze i w demie mapy, w edytorze nie; auta nie wjeżdżają w ulice bez drugiego końca; autobus, dla którego nie ma objazdu, jeździ tylko najdłuższą częścią trasy; skarpy i nawierzchnia w terenie zostają po usuniętej ulicy; jezdnie mostów podwójnych są osobnymi obiektami; mapa w rogu nie pokazuje zmian; na moście i na płycie buspas nie ma koloru; końce dróg są zaokrąglone; skrzyżowanie z mapy z jednego węzła, przy którym nic nie zmieniono, dostaje nowy kształt dopiero po „Ułóż tu skrzyżowanie”; skrzyżowanie samych chodników i dróg serwisowych nie jest obiektem; murków i barier nie da się rozbić.
- Mosty, zostało: nowy most nie robi nasypów przy końcach; most z mapy, którego punkt przesunięto w bok, traci drobne nierówności krawędzi; styl nie zmienia szerokości przęseł osobno dla każdego filara.
- Budowanie i grupy, zostało: spadzisty dach tylko na budynku zbliżonym do prostokąta; do grupy nie należą ulice, mosty i tunele; grupy nie da się odłożyć do biblioteki; rozsypywanie modeli z kostek pokazuje je dopiero po puszczeniu przycisku.
- Teren, zostało: nad tunelami drogowymi i garażami nie da się go zmieniać, a mosty nie idą za ziemią (etap 5).
- Katalogi w bibliotece, zakraplacz (I) i kopia wbudowanej tekstury zrobione 2026-12-30.
- Przechylanie w każdej osi i skalowanie zrobione 2026-12-30. Zabytki też się skalują (2026-12-31).
- Budynek zamienia się na model z kostek przyciskiem albo przy pierwszym przechyleniu (2026-12-30). W budynkach powyżej ok. 100 m kostka ma ponad 20 cm, więc okna są mniej równe.
- Z biblioteki nie da się postawić sygnalizatorów, przejść dla pieszych, przewodów i fontann; budynki z mapy się powiela, a nowe rysuje.
- Zostało z atlasu: przekroje ulic (razem z drogami), wczytywanie z atlasu tylko modeli z okolicy (dziś wszystkie są w `edits.json`, warto przy kilkudziesięciu dużych).
- Nowe dane OpenStreetMap (etap 8): przenoszenie zmian, lista do sprawdzenia w edytorze i pusty świat zrobione 2026-12-31, czeka na ocenę M. Mapa zostaje na danych z 26.12.2026, dopóki M nie poprosi o nowsze (potrzebny nowy plik `Poznan.osm.pbf` z BBBike).
- Nowe dane, zostało: przy pierwszym nowym imporcie krzaki i zaparkowane auta staną w innych miejscach; kształt skrzyżowania zmienionego ręcznie przelicza się dopiero po ruszeniu ulicy; pusty świat ma stałą wielkość 18 km i nie ma w nim kuriera ani auta, tylko demo mapy.
- Na końcu: osobne repozytorium z `game/city/`, `map/` i testami mapy. Większość testów mapy nadal uruchamia całą grę, trzeba je wtedy przenieść na demo.

## Potem: dalsze zmniejszanie liczby wywołań rysowania
- Zostały głównie dalekie budynki i teren (po jednym na kwadrat) oraz auto gracza (ok. 33 części).
- Pomysły: łączenie dalekich budynków z kilku kwadratów, jedna siatka auta, wyłączanie miasta pod ziemią.

## Znane uproszczenia
- Rozstaw filarów mostów Chrobrego, Mieszka I i Królowej Jadwigi jest przybliżony, mosty Berdychowskie są za niskie.
- Teren pochodzi z rzadkiej siatki. Lepszy byłby numeryczny model terenu z Geoportalu.
- Wydajność mierzona tylko programowym rysowaniem, nie na prawdziwej karcie.

## Drogi i ruch od nowa („pas do pasa”)
Projekt zatwierdzony przez M 2027-01-02: https://claude.ai/artifact/PDexVy6udzqsqYruVdYC97. Etapy po kolei, bez czekania na ocenę każdego.
1. Nawierzchnia z połączeń pasów, chodniki tylko z przekroju: zrobione (`paving.js`), narzędzie jest z etapu 2.
2. Jeden tryb „Drogi”, łączenie pasów myszką, zwykłe połączenia nowej drogi, przekrój ze stronami: zrobione, czeka na ocenę M. Sprawdzian (Most Dworcowy od zera w pustym świecie) jest w `PART=joining`. Zostało: łącznice rysuje się po staremu, a skrzyżowania z mapy dopiero w etapie 4 będą miały kropki.
3. Ruch po połączeniach, strzałki i linie zatrzymania: zrobione, czeka na ocenę M. Sprawdzian: `node riding.mjs`. Zostało: duże rondo jest dla aut jednym skrzyżowaniem i przepuszcza mniej, niż mogłoby (do etapu 4); sygnalizacji nie da się jeszcze ustawić ręcznie (świeci tam, gdzie była w pobliżu); strzałki są tylko na drogach z połączeniami pas do pasa (reszta miasta w etapie 5); pas, z którego zjeżdża się w środku drogi, nie ma strzałki.
4. Przejmowanie skrzyżowań z mapy i ronda. Sprawdzian: Kaponiera.
5. Cała mapa na nowej regule, usunięcie starego kodu. Najpierw zrzuty trudnych miejsc przed i po.
6. Chodniki, przejścia i rowery na tych samych połączeniach.

## Zrobione
Miasto, ruch, niszczenie, kurier, 50 modeli zabytków i mostów, mapa z 26.12.2026, detale, poziomy szczegółów (LOD).
