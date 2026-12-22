# Dawne Nazwy Miejscowości

🌍 Strona projektu: https://igorpieper.github.io/Dawne_Nazwy_Miejscowosci/

**Dawne Nazwy Miejscowości** to otwarty, prosty w użyciu projekt, którego celem jest ułatwienie identyfikacji miejscowości występujących w dawnych dokumentach, aktach archiwalnych i źródłach historycznych.

Projekt powstał z bardzo praktycznej potrzeby.
Podczas pracy z **archiwaliami, starymi aktami, księgami metrykalnymi, mapami czy dokumentami urzędowymi** regularnie pojawiają się **dawne, obcojęzyczne lub już nieużywane nazwy miejscowości**. Ich poprawne powiązanie z dzisiejszą lokalizacją bywa trudne, czasochłonne i podatne na błędy — zwłaszcza gdy ta sama nazwa występowała w wielu regionach.

Ten projekt ma to uprościć.

---

## 🎯 Cel projektu

* umożliwić **szybkie wyszukiwanie dawnych nazw miejscowości**
* powiązać je z **obecną nazwą i lokalizacją administracyjną**
* ograniczyć pomyłki wynikające z powtarzających się nazw
* stworzyć **otwartą bazę**, którą można łatwo rozwijać i poprawiać

Projekt jest skierowany m.in. do:

* archiwistów i genealogów
* historyków i regionalistów
* badaczy dawnych dokumentów
* osób pracujących z aktami parafialnymi i urzędowymi
* wszystkich, którzy „kopią w papierach” i trafiają na nazwy, których nie ma już na współczesnych mapach

---

## 🗂 Struktura danych

Pełna baza znajduje się w pliku:

```
Miejscowosci.json
```

Format jest celowo **prosty i jednoznaczny**:

```json
{
  "miejscowosci": [
    {
      "nazwa": "Wrocław",
      "lokalizacja": "woj. dolnośląskie, pow. miasto Wrocław",
      "inne_nazwy": ["Breslau", "Vratislavia"],
      "gmina": "Wrocław",
      "lokalizacje_historyczne": [
        {
          "okres": "XVIII w.",
          "powiat": "wrocławski",
          "region": "Śląsk",
          "zrodlo": "slask_18w_2180_caly0"
        }
      ]
    }
  ]
}
```

* `nazwa` – obecna, oficjalna nazwa miejscowości
* `lokalizacja` – opis administracyjny pozwalający jednoznacznie ją zidentyfikować
* `inne_nazwy` – dawne, historyczne lub obcojęzyczne nazwy
* `notka` – dodatkowa informacja
* `gmina` – współczesna gmina, jeśli udało się potwierdzić przypisanie
* `lokalizacje_historyczne` – udokumentowane dawne jednostki i regiony, z okresem i identyfikatorem źródła w danych

Współczesne gminy dopasowano do polskich miejscowości na podstawie [PRNG GUGiK](https://www.geoportal.gov.pl/pl/dane/panstwowy-rejestr-nazw-geograficznych-prng/). Dopasowanie uwzględnia nazwę, dostępną lokalizację administracyjną oraz współrzędne, jeśli są w bazie. Niejednoznaczne przypisania pozostawiono puste.

Historyczne jednostki przypisano według warstw [Atlas Fontium](https://atlasfontium.pl/historyczne-podzialy-administracyjno-polityczne/) (IH PAN, CC BY 4.0), [Internetowego Atlasu Polski Niepodległej](https://atlas1918.ihpan.edu.pl/), indeksu SGKP oraz wybranych aktów i opracowań. Rekordy przestrzenne opisują położenie punktu miejscowości względem granic źródłowych. Przy granicach pomijano przypisania wrażliwe na przesunięcie punktu. Szczegóły źródeł zawiera `metadane.zrodla` w pełnej bazie.

Historyczne gminy uzupełniono z rozporządzeń z 1934 r., uchwał wojewódzkich wprowadzających podział od 1973 r. oraz skorowidza WUS dla dawnego województwa wrocławskiego. Nazwy z wykazów porównano z danymi miejscowości i odpowiednim powiatem. Niejednoznaczne dopasowania pominięto.

Dawne lokalizacje są wyświetlane od państwa do najmniejszej dostępnej jednostki. Krótsze ścieżki zawarte w bardziej szczegółowych są pomijane na kartach. Różne jednostki tego samego szczebla, np. dwa kolejne województwa, zachowują osobne wpisy.

Podziały zaborcze uzupełniono z map [Atlas Fontium](https://atlasfontium.pl/historyczne-podzialy-administracyjno-polityczne/), wykazu [guberni i powiatów Imperium Rosyjskiego według spisu z 1897 r.](https://doi.org/10.34894/NQOASN) oraz [pruskich rejencji z 1914 r. w HistoGIS](https://histogis.acdh.oeaw.ac.at/shapes/source/detail/231).

Nazwy i historyczne jednostki uzupełniono z [Atlasu historycznego Polski XVI w.](https://data.atlasfontium.pl/documents/202/) (AHP 2.0, IH PAN, CC BY 4.0) oraz z indeksów map dostępnych w portalu [Mapy z przeszłością](https://atlas.ihpan.edu.pl/pastmaps/). Wykorzystano [mapę Gaula/Raczyńskiego](https://data.atlasfontium.pl/layers/geonode:miejscowosci_gaul), [Kartę Dawnej Polski Chrzanowskiego](https://atlasfontium.pl/karta-dawnej-polski/) oraz indeks WIG [Internetowego Atlasu Polski Niepodległej](https://atlas1918.ihpan.edu.pl/). Identyfikatory źródłowe i warianty odnotowano w `zrodla_atlasowe`. Nowe rekordy mają co najmniej dwie odrębne nazwy.

Po edycji pełnej bazy uruchom `node Pomocnicze/zapisz-dane-strony.mjs`, aby wygenerować dane przeglądarki i odświeżyć ich wersję w `index.html`.

---

## 🔍 Wyszukiwarka

Repozytorium zawiera prostą stronę WWW działającą **w 100% w przeglądarce** (bez serwera), która pozwala:

* wyszukiwać po nazwie obecnej
* wyszukiwać po nazwach dawnych / obcych
* wyszukiwać po współczesnych i historycznych jednostkach za pomocą przełącznika „Lokalizacja”
* rozwijać listę dawnych lokalizacji strzałką obok lokalizacji na karcie
* szybko skopiować wyniki

Strona została zaprojektowana tak, aby była **czytelna również dla osób nietechnicznych**.

Flagi są grafikami SVG z [flag-icons](https://flagicons.lipis.dev/) (MIT). Oznaczenia języków nazw wykorzystują [dane GeoNames](https://www.geonames.org/manual.html) i zweryfikowane nazwy historyczne. Przełącznik „Flagi” steruje ich widocznością.

---

## 🤝 Wkład i rozwój

Projekt jest **otwarty**.

Możesz:

* dodawać nowe miejscowości
* uzupełniać brakujące dawne nazwy
* poprawiać lokalizacje
* zgłaszać błędy lub wątpliwości

Jeśli korzystasz z danych w swojej pracy lub publikacjach, pamiętaj o **podaniu źródła**.

---

## 📜 Licencja

Kod projektu udostępniony na licencji **MIT License**. Dane pochodzące ze źródeł zewnętrznych podlegają warunkom tych źródeł, wskazanym w `metadane.zrodla`.

Oznacza to, że:

* możesz korzystać z kodu w dowolnym celu
* możesz go modyfikować i rozpowszechniać
* wymagane jest jedynie zachowanie informacji o autorze i źródle


— to repozytorium jest właśnie dla Ciebie.
