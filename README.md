# Dawne Nazwy Miejscowości — 2.0

[Otwórz wyszukiwarkę](https://igorpieper.github.io/Dawne_Nazwy_Miejscowosci/)

Baza do poszukiwań genealogicznych: **30 701 miejscowości** oraz **78 395 nazw alternatywnych**. Obejmuje dzisiejszą Polskę i wybrane obszary historycznie z nią związane. Nazwa główna jest polska lub historycznie polska; inne nazwy służą do odnajdywania miejsca w dawnych zapisach.

## Korzystanie

Wpisz nazwę obecną, dawną lub obcojęzyczną. Przełączniki pozwalają szukać w nazwie, innych nazwach i lokalizacji. Wyszukiwanie obsługuje zapis bez polskich znaków, cyrylicę i alfabet hebrajski. Dopisek „Od [rok] część [miejscowości].” oznacza dawniej samodzielną miejscowość włączoną do innej.

PL/EN zmienia wyłącznie interfejs. Przycisk Źródła otwiera materiały źródłowe, a Contact Me kopiuje adres e-mail. Dostępne są także przyciski wsparcia i innych aplikacji autora.

## Hosting i pliki

Strona działa w GitHub Pages z gałęzi **main**, katalogu głównego, pod dotychczasowym adresem. Nie wymaga instalacji ani procesu budowania. Można również pobrać cały projekt i otworzyć `index.html` lokalnie. Należy zachować katalog `Dane`.

- `index.html` — interfejs i wyszukiwarka.
- `Dane/miejscowosci.js` — komplet danych ładowany przez stronę.
- [Miejscowosci.json](Miejscowosci.json) — eksport nazw, lokalizacji, współrzędnych i podstaw wyboru nazwy; zachowany adres z wersji 1.0.
- `Dane/zrodla-*.json` — źródła i sumy kontrolne materiałów.
- [Dane/dawne-samodzielne.json](Dane/dawne-samodzielne.json) — dokumentacja potwierdzonych przyłączeń.
- `favicon.svg`, `VERSION`, `.nojekyll`, `CHANGELOG.md` — ikona, wersja, obsługa Pages i opis zmian.

Wydanie pomija pobrane archiwa, pamięć roboczą importera, nierozpoznane rekordy, duże raporty pośrednie i nieużywany konwerter PDF. Nie są potrzebne do działania strony.

## Źródła i ograniczenia

GeoNames, wykazy KSNG/GUGiK (2019 oraz miejscowości Ukrainy 2025), indeks i georeferencja Słownika geograficznego Królestwa Polskiego IHPAN (Grzegorz Myrda) oraz Wikidata. Odnośniki są dostępne w oknie Źródła i manifestach. Nazwy łączono identyfikatorem GeoNames albo nazwą i współrzędnymi; wpisy bez innej nazwy i rozpoznane polskie formy odmiany są wykluczone.

To indeks pomocniczy, nie kompletny spis wszystkich zapisów historycznych. Nie każdy wariant obcojęzyczny jest nazwą historyczną. Dane źródłowe mogą zawierać błędy; przy przypisywaniu metryki porównaj lokalizację, parafię i sąsiednie miejscowości. Pomocnicze mapy Historical Basemaps służyły do określenia zasięgu; nie dowodzą daty założenia osady ani szczegółowego przebiegu dawnych granic. Prusy Książęce uwzględniono jako dawne lenno Korony.

## Licencje

Kod: dotychczasowa deklaracja MIT. Dane GeoNames: [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), z atrybucją [GeoNames](https://www.geonames.org/). Wikidata: CC0. Historyczne mapy: Historical Basemaps, André Ourednik i współautorzy, GPL-3.0. Pozostałe źródła wskazano w manifestach; licencja kodu nie zmienia praw do materiałów źródłowych. Pochodzenie poszczególnych nazw pierwotnego zbioru nie zostało udokumentowane.
