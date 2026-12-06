# Active Counter-+

**Aplikacja webowa do rejestrowania wyników i prezentacji statystyk w rozproszonej sieci sklepów.**

[Demo aplikacji](https://script.google.com/macros/s/AKfycbyKzWE7rcwE2SLlrGWTZXNSlDLB58pBRlJoNWZHDtW_hOnZOfIcn_gHu2D7VsNpfcmk/exec) · [Kod źródłowy](https://github.com/pietruszkajacek/activecounter)

> Repozytorium zawiera kod wersji demonstracyjnej projektu.

## Geneza i zastosowanie

Active Counter-+ stworzyłem samodzielnie poza godzinami pracy, gdy pracowałem jako doradca sportowy w Decathlonie. Powstał w odpowiedzi na brak narzędzia pozwalającego pracownikom i menedżerom **na bieżąco sprawdzać, kto i ile kont lojalnościowych założył w danym sklepie**. Dane dostępne w dotychczasowych raportach pojawiały się z opóźnieniem wynoszącym około **24 godziny**. Active Counter-+ umożliwił rejestrowanie wyników przez pracowników i ich bieżący podgląd, bez oczekiwania na kolejny raport. Nie był to bezpośredni odczyt zdarzeń z centralnego systemu lojalnościowego — aktualność informacji zależała od ich wprowadzenia do aplikacji.

Drugim celem było ograniczenie pracy menedżerów związanej z codziennym zbieraniem wyników i przygotowywaniem zestawień na potrzeby poszczególnych sklepów. Aplikacja automatyzowała gromadzenie i prezentację tych informacji, a w trakcie rozwoju zyskała kolejne funkcjonalności.

Początkowo wyniki były przypisane do **pracownika i sklepu**. Później dodałem również możliwość wskazania **obszaru, w którym założono konto**: **POK (kasy), hala sprzedaży, serwis lub event zewnętrzny**. To informacja o miejscu rejestracji konta, a nie osobny poziom statystyk dla działu. Aplikacja prezentowała statystyki **dzienne, miesięczne i roczne** na poziomie **pracownika w sklepie, sklepu oraz całej sieci w Polsce**.

Aplikacja była używana w około **50 sklepach** sieci w Polsce, a jej użytkowanie zakończyło się, gdy odszedłem z firmy.

## Dlaczego Google Apps Script i Google Sheets?

Dobór technologii wynikał z **rzeczywistych warunków pracy i dostępnych uprawnień**, nie z przekonania, że arkusz kalkulacyjny jest optymalnym zamiennikiem relacyjnej bazy danych. W Decathlonie pracownicy — także w skali globalnej — otrzymywali firmowe konta Google z dostępem do podstawowych usług Google Workspace. Jako doradca sportowy miałem dostęp do tego środowiska, ale nie do firmowych serwerów aplikacyjnych ani baz SQL.

Wykorzystałem więc **Google Apps Script** do obsługi logiki serwerowej, **Google Sheets** do przechowywania zdarzeń i statystyk, a **Google Drive** do organizowania plików jednostek. Pozwoliło to zbudować działającą aplikację w istniejącym środowisku, bez konieczności pozyskiwania osobnej infrastruktury lub tworzenia kont użytkowników od podstaw.

Istotną zaletą była także możliwość wykorzystania **firmowego katalogu użytkowników Google Workspace**. Aplikacja odczytywała adres e-mail bieżącego użytkownika przez `Session.getActiveUser().getEmail()`, a następnie wyszukiwała odpowiedni rekord w katalogu za pośrednictwem **Google People API** (`People.People.searchDirectoryPeople`). Z informacji organizacyjnych, w szczególności pola `organizations.costCenter`, odczytywała identyfikację jednostki, do której przypisano pracownika. Pozwalało to dobrać kontekst właściwego sklepu bez ręcznej konfiguracji przypisań. Mechanizm zależał od dostępności danych w katalogu i uprawnień firmowego konta.

Architektura miała również ograniczenia: kosztowne operacje na wielu plikach, limity czasu wykonywania Google Apps Script i brak transakcji znanych z relacyjnych baz danych. Wraz ze wzrostem skali prowadziło to do kolejnych optymalizacji opisanych niżej.

## Funkcjonalności

W dokumentacji **zdarzenie** oznacza zarejestrowaną przez pracownika informację o założeniu jednego konta lojalnościowego. Nie jest to bezpośredni zapis pochodzący z centralnego systemu lojalnościowego.

- Rejestrowanie przez pracowników zdarzeń założenia konta lojalnościowego i bieżący podgląd wyników.
- Przypisywanie zdarzeń do pracownika i sklepu, a w późniejszej wersji także do obszaru założenia konta: POK (kasy), hala sprzedaży, serwis lub event zewnętrzny.
- Zmiana sklepu w ustawieniach, np. podczas oddelegowania, aby rejestrować zdarzenia dla jednostki, w której pracownik akurat pracuje.
- Zliczanie zdarzeń zarejestrowanych przez użytkownika oraz lokalny bufor zdarzeń oczekujących na synchronizację.
- Przechowywanie niewysłanych zdarzeń w IndexedDB (`idb-keyval`) i ich późniejsza synchronizacja z serwerem.
- Obsługa przerwanej lub niejednoznacznie zakończonej synchronizacji: oznaczenie zdarzeń jako wymagających weryfikacji, ponowne sprawdzenie przy starcie i usunięcie ich z lokalnego bufora po potwierdzeniu zapisu.
- Ograniczanie duplikowania zdarzeń na serwerze przez porównanie użytkownika i czasu zdarzenia.
- Statystyki oraz rankingi dzienne, miesięczne i roczne dla pracowników i sklepów; wizualizacje z użyciem Recharts.
- Okresowe odświeżanie zestawień i ograniczenie zbędnych aktualizacji danych w interfejsie przez porównanie skrótów (`xxHash32`).
- Dwa zastosowania interfejsu: **mobilny dostęp do wszystkich funkcji** (rejestracja zdarzeń, synchronizacja, statystyki indywidualne, sklepowe i krajowe) oraz **kioskowy widok statystyk sklepowych i krajowych** na dużym ekranie (aktywowany od szerokości 1536 px; bez rejestrowania kont i zakładki statystyk indywidualnych).
- Automatyczne pobieranie bieżących statystyk przez widok kioskowy co 5 minut, bez ingerencji pracownika.
- Automatyczne tworzenie pliku danych nowego sklepu na podstawie szablonu podczas pierwszej operacji wymagającej tego pliku.

## Architektura

```mermaid
flowchart TD
  U[Użytkownik / przeglądarka]
  R[React + TypeScript]
  I[IndexedDB: lokalny bufor]
  G[Google Apps Script: logika serwerowa]
  S[Google Sheets: dane jednostek i zestawienia]
  D[Google Drive: katalogi i pliki arkuszy]
  C[Arkusze zagregowanych statystyk]
  U --> R
  R <--> I
  R <-->|google.script.run| G
  G <--> S
  G <--> D
  G <--> C
```

**Frontend:** React 18, TypeScript, Tailwind CSS, Headless UI, Heroicons oraz Recharts. Stan aplikacji jest obsługiwany m.in. przez konteksty React i własne hooki.

**Komunikacja:** widok osadzony w Google Apps Script HTML Service wywołuje funkcje serwerowe przez `google.script.run`, z callbackami obsługi powodzenia i błędów.

**Backend:** Google Apps Script; kod TypeScript jest bundlowany do skryptu wykonywanego w środowisku Apps Script.

**Przechowywanie danych:** Google Sheets jako warstwa danych. Pliki jednostek są organizowane w Google Drive według roku i sklepu; w razie potrzeby powstają przez skopiowanie arkusza szablonowego. Arkusze zawierają dane miesięczne i zestawienia, a dodatkowe arkusze służą do udostępniania statystyk zbiorczych.

## Dwa scenariusze użytkowania

**Telefon pracownika.** Interfejs mobilny zapewniał dostęp do **całej funkcjonalności aplikacji**: rejestrowania zdarzeń założenia konta, lokalnego przechowywania niewysłanych zdarzeń, ich późniejszej synchronizacji oraz przeglądania statystyk indywidualnych, sklepowych i krajowych.

**Kiosk sklepowy.** Decathlon wykorzystywał w sklepach duże ekrany do prezentowania aplikacji dla pracowników i klientów. Tryb kioskowy włącza się przy szerokości obszaru wyświetlania od 1536 px (breakpoint `2xl` w Tailwind CSS). Pokazuje statystyki sklepu i całej sieci, w tym porównanie wyników jednostek. Widok ten nie oferuje rejestrowania kont ani zakładki statystyk indywidualnych. **Co 5 minut automatycznie pobiera aktualne statystyki z serwera**.

Warto odróżnić ten mechanizm od serwerowych wyzwalaczy Google Apps Script: **backend co 5 minut przygotowywał agregaty, a frontend kiosku niezależnie co 5 minut je pobierał**. Zdarzenia nie musiały więc natychmiast pojawiać się na kiosku — opóźnienie zależało od synchronizacji, agregacji i chwili następnego odświeżenia.

### Widoki mobilne z demonstracji

| Licznik zdarzeń | Potwierdzenie przed synchronizacją | Statystyki sklepu |
| --- | --- | --- |
| <img src="screenshots/demo-licznik.jpeg" alt="Licznik zdarzeń" width="230"> | <img src="screenshots/demo-przed-synchronizacja.jpeg" alt="Potwierdzenie przed synchronizacją" width="230"> | <img src="screenshots/demo-statystyki-sklepu.jpeg" alt="Statystyki sklepu" width="230"> |

**Zmiana sklepu.** W menu profilu pracownik otwiera ustawienia, wybiera sklep z listy i zatwierdza zmianę. Może w ten sposób przypisać rejestrowane konta do sklepu, do którego został oddelegowany.

| Menu profilu | Ustawienia przypisania | Lista sklepów |
| --- | --- | --- |
| <img src="screenshots/demo-menu-profilu.jpeg" alt="Menu profilu" width="230"> | <img src="screenshots/demo-ustawienia-sklepu.jpeg" alt="Ustawienia przypisania" width="230"> | <img src="screenshots/demo-lista-sklepow.jpeg" alt="Lista sklepów" width="230"> |

Zakładka **Statystyki PL** obejmuje wszystkie sklepy korzystające z aplikacji. **TOP 100** pokazuje ranking pracowników według liczby zarejestrowanych zdarzeń.

| Statystyki PL | Statystyki PL ze szczegółami | Ranking TOP 100 pracowników |
| --- | --- | --- |
| <img src="screenshots/demo-statystyki-pl.jpeg" alt="Statystyki PL" width="230"> | <img src="screenshots/demo-statystyki-pl-szczegoly.jpeg" alt="Statystyki PL ze szczegółami" width="230"> | <img src="screenshots/demo-ranking-top-100.jpeg" alt="Ranking TOP 100 pracowników" width="230"> |

### Widoki kioskowe

![Tryb kioskowy demo ze statystykami dziennymi, miesięcznymi i rocznymi dla sklepów i całej sieci](screenshots/demo-kiosk.png)

*Tryb kioskowy wersji demonstracyjnej.*

![Dwa monitory w sklepie. Po prawej widać tryb kioskowy Active Counter-+, a obraz na lewym ekranie jest rozmyty.](screenshots/kiosk-archiwalny.png)

*Archiwalne zdjęcie kiosku sklepowego.*

### Widoki z wersji produkcyjnej

Archiwalne zrzuty pokazują porównanie sklepów, podsumowania dla Polski i ranking TOP 100. Identyfikatory osób i jednostek oraz wartości liczbowe zostały ukryte. Słupki zachowują proporcje z oryginalnych wykresów.

| Porównanie miesięczne sklepów | Porównanie roczne sklepów |
| --- | --- |
| <img src="screenshots/produkcja-porownanie-sklepow.png" alt="Porównanie miesięczne sklepów" width="230"> | <img src="screenshots/produkcja-wyniki-sklepow.png" alt="Porównanie roczne sklepów" width="230"> |

| Statystyki krajowe | Ranking TOP 100 |
| --- | --- |
| <img src="screenshots/produkcja-statystyki-krajowe.png" alt="Statystyki krajowe" width="230"> | <img src="screenshots/produkcja-ranking-top-100.png" alt="Ranking TOP 100" width="230"> |

## Wybrane rozwiązania techniczne

### Synchronizacja danych i odporność na przerwanie operacji

Rejestrowanie każdego kliknięcia `+` bezpośrednio w Google Sheets okazało się niepraktyczne. Przy większej liczbie pracowników oznaczałoby wiele równoczesnych wywołań Google Apps Script i operacji na arkuszach. Dodatkową trudność stanowiły zwykłe pomyłki użytkowników — błędne kliknięcie wymagałoby skorygowania danych już zapisanych po stronie serwera, bez gwarancji transakcyjnych typowych dla relacyjnych baz danych.

Aplikacja **zapisuje zdarzenia lokalnie i synchronizuje je w pakietach**. Kliknięcie `+` dodaje do lokalnego bufora w IndexedDB **zdarzenie założenia konta** z czasem jego rejestracji, a `−` usuwa ostatnie niewysłane zdarzenie. Pracownik może więc skorygować pomyłkę przed synchronizacją, bez modyfikowania arkusza. Synchronizacja przesyła pakiet zarejestrowanych zdarzeń do Google Apps Script; rozwiązanie zmniejsza liczbę żądań zapisu i oddziela szybkość obsługi interfejsu od czasu odpowiedzi usług Google. Nie oznacza to jednak, że po synchronizacji istnieje identyczny mechanizm cofania wpisów.

W trakcie wysyłki aplikacja ustawia znacznik `needToVerifyData`. Po potwierdzeniu zapisu czyści bufor. Jeśli operacja została przerwana, następne uruchomienie może wywołać serwerową procedurę weryfikacji, a serwer kontroluje duplikaty. Rozwiązanie ogranicza ryzyko utraty zdarzeń i ponownego zapisania tych samych danych; nie jest jednak gwarancją pełnej transakcyjności.

### Automatyczna inicjalizacja nowego sklepu

Po identyfikacji użytkownika i jego przypisania organizacyjnego aplikacja mogła wywołać funkcje wymagające dostępu do danych sklepu. Serwerowa funkcja `getUnitDatabase()` korzysta z `getDatabaseFileID2()`, która sprawdza w Google Drive, czy istnieje plik danych danej jednostki dla odpowiedniego roku. Jeżeli go nie ma, wykonuje kopię arkusza-szablonu (`makeCopy()`), umieszcza ją we właściwym katalogu i inicjalizuje podstawowe dane sklepu. Tworzenie pliku jest chronione przez `LockService`, aby ograniczyć konflikt między równoczesnymi uruchomieniami.

Z punktu widzenia użytkownika nie był potrzebny osobny proces instalacji: pierwsze użycie funkcjonalności odwołującej się do danych nowego sklepu inicjowało jego magazyn, a następni pracownicy korzystali już z istniejącego pliku. Nowa jednostka mogła następnie zostać uwzględniona w statystykach zbiorczych przy ich kolejnej aktualizacji.

**Granice rozwiązania:** samo wywołanie `init()` ustala dane użytkownika i sklepu, ale nie tworzy arkusza; inicjalizacja pliku następuje dopiero przy operacji korzystającej z `getUnitDatabase()`. Mechanizm zakłada też dostępność katalogu głównego, poprawnego szablonu i wymaganych uprawnień Google Drive. Nie jest pełną transakcją ani uniwersalnym systemem automatycznego wdrażania aplikacji.

### Ochrona przed równoczesnym zapisem i duplikatami

Przed modyfikacją arkusza serwer używa `LockService`. Przesyłane zdarzenia są sprawdzane pod kątem istniejącej pary **użytkownik + czas zdarzenia** przed dopisaniem nowych wierszy. **Wersja firmowa** wymagała zalogowania na konto w domenie Decathlonu. W **publicznej wersji demonstracyjnej** serwer sprawdza token Cloudflare Turnstile przy zwykłej wysyłce zdarzeń.

### Statystyki i przyrostowa agregacja — optymalizacja wydajności

W miarę wzrostu wykorzystania aplikacji pierwotne podejście, polegające na odczycie i ponownym przeliczeniu statystyk ze wszystkich arkuszy jednostek, stało się zbyt kosztowne: aktualizacja potrafiła trwać **setki sekund**. Backend **aktualizuje agregaty przyrostowo**, a interfejs pobiera gotowe zestawienia.

Funkcje serwerowe `makeStoresStatsData_()` i `makePerPersonStatsData_()` uruchamiają się przez wyzwalacze czasowe Google Apps Script **co 5 minut**. Instalator `installStatsTriggers_()` z pliku `src/setup.ts` tworzy brakujące wyzwalacze dla obu agregatorów i generatora `generateDemoAccounts_()`. Końcowy znak `_` ukrywa te funkcje w menu **Uruchom** i blokuje ich wywołanie przez `google.script.run`.

Po wysłaniu plików przez `clasp push` dodaj w edytorze Apps Script tymczasową funkcję w kodzie deweloperskim:

```js
function installStatsTriggers() {
  installStatsTriggers_();
}
```

Uruchom `installStatsTriggers` z edytora i przyznaj zakres OAuth `https://www.googleapis.com/auth/script.scriptapp` zadeklarowany w manifeście. Po sprawdzeniu listy wyzwalaczy usuń tymczasową funkcję i zapisz projekt. Jeśli projekt ma jeszcze wyzwalacze kierujące do dawnych nazw bez `_`, usuń je po sprawdzeniu nowych.

Podczas aktualizacji funkcje przeglądają pliki jednostek w katalogu bieżącego roku i sprawdzają `file.getLastUpdated()`. **Szczegółowy odczyt arkusza** następuje tylko wtedy, gdy plik był modyfikowany w ciągu ostatnich **5 minut**. Nowe wyniki zastępują odpowiadające im wpisy w uprzednio przygotowanych zestawieniach; wyniki pozostałych jednostek są zachowywane. Dane sklepów i pracowników są przygotowywane osobno, dla ujęć dziennych, miesięcznych i rocznych.

W typowym przypadku ograniczało to liczbę szczegółowo odczytywanych plików z około 50 do kilku, a czas aktualizacji — z setek do **kilku sekund** (wartości z obserwacji podczas używania aplikacji, nie z odtworzonych pomiarów). Frontend pobiera gotowe zestawienia zamiast każdorazowo obliczać wyniki całej sieci.

**Ograniczenie implementacji:** pięciominutowe okno wyszukiwania zmian wymaga harmonogramu uruchamiania odpowiednio dopasowanego do tego okna. Przy opóźnieniu triggera lub błędzie wykonania część zmian może nie zostać uwzględniona; kod nie przechowuje trwałego znacznika czasu ostatniej *udanej* agregacji. Ponadto sprawdzenie `getLastUpdated()` wymaga przeglądania plików, mimo że tylko część z nich jest później otwierana. To elementy, które warto byłoby poprawić przy dalszym utrzymaniu tej wersji.

### Odświeżanie interfejsu

Aplikacja okresowo sprawdza statystyki (w kodzie interwał `dataRefreshTime = 1000 * 60 * 5`). Wersja kioskowa wykorzystuje ten mechanizm do automatycznego odświeżania obrazu bez interakcji pracownika. Porównywanie skrótów danych ogranicza zbędne zastępowanie stanu i ponowne renderowanie wykresów, jeśli zestawienie się nie zmieniło.

## Technologie i narzędzia

| Warstwa | Technologie |
| --- | --- |
| Interfejs | React 18, TypeScript, Tailwind CSS, Headless UI, Heroicons |
| Wykresy | Recharts |
| Bufor zdarzeń | IndexedDB, `idb-keyval` |
| Serwer i integracje | Google Apps Script, `google.script.run`, Google Drive, Google Sheets, Google People API |
| Współbieżność i kontrola danych | `LockService`, ograniczanie duplikatów zdarzeń |
| Zabezpieczenie wersji demonstracyjnej | Cloudflare Turnstile (nieobecne w oryginalnej wersji firmowej) |
| Budowanie i wdrażanie | Parcel, Webpack, clasp |
| Inne | Git, ESLint, `xxHash32` |

## Organizacja kodu

- `src/app.tsx` – inicjalizacja, migracja danych lokalnych oraz przywracanie stanu.
- `src/main-page.tsx` – widoki, pobieranie statystyk i synchronizacja danych.
- `src/counter-tab.tsx` – rejestrowanie zdarzeń założenia konta w lokalnym buforze.
- `src/main.ts` – logika Google Apps Script, zapis danych i agregacja statystyk.
- `src/lib/api.ts` – opakowanie wywołań `google.script.run`.
- `src/lib/helpers.ts` – przekształcenia danych do wizualizacji.
- `src/components/` – komponenty interfejsu i wykresów.

## Budowanie projektu

Repozytorium zawiera dwa procesy budowania:

```bash
npm install
npm run build     # frontend -> apps-script/
npm run buildwp   # kod GAS TypeScript -> apps-script/main.js i apps-script/setup.js
```

Komenda `npm run buildall` uruchamia oba procesy, a `clasp` służy do synchronizacji z projektem Google Apps Script. **Sam kod repozytorium nie wystarcza do uruchomienia kompletnego backendu**: potrzebne są odpowiednie uprawnienia Google Workspace, pliki arkuszy/szablonów, konfiguracja skryptu i wdrożenie aplikacji. Opis nie jest instrukcją wdrożenia produkcyjnego.

W trybie demo dodaj w **Ustawienia projektu → Właściwości skryptu** klucz `DEMO_PROFILE_SECRET` z losową wartością wygenerowaną przez `openssl rand -hex 32`. Zachowaj ten sam klucz między wdrożeniami, aby wcześniej wydane tokeny nadal działały. Przy aktualizacji profili demo zbuduj i wgraj razem frontend oraz backend, ponieważ przeglądarka przekazuje token do funkcji serwerowych.

Aplikacja używa Web Locks do uruchamiania jednej karty w tym samym profilu przeglądarki i pod tym samym adresem witryny. Potrzebuje przeglądarki obsługującej ten mechanizm.

## Testy

Testy backendu uruchomisz przez `npm test`. Do testów odzyskiwania synchronizacji w Chromium pobierz przeglądarkę raz poleceniem `npx playwright install --only-shell chromium`, a następnie uruchom `npm run test:browser`. Testy budują frontend lokalnie i używają atrap usług Google oraz Turnstile. Sprawdzają przerwanie wysyłki przed zapisem, częściowy zapis oraz utratę potwierdzenia po pełnym zapisie. Jeśli na Linuksie Chromium zgłosi brak bibliotek systemowych, możesz je zainstalować przez `npx playwright install-deps chromium`.

## Status projektu i dalszy rozwój

Decyzje dotyczące wersji Apps Script zapisujemy w [`docs/decisions/`](docs/decisions/).

Repozytorium zawiera wersję Active Counter-+ opartą na Google Apps Script i Google Sheets, rozwijaną pierwotnie na potrzeby sklepów Decathlon.

Aplikacja była rozwijana iteracyjnie, w odpowiedzi na potrzeby użytkowników oraz problemy techniczne pojawiające się wraz ze wzrostem skali jej wykorzystania. Kod źródłowy odzwierciedla kolejne etapy rozwoju projektu, zastosowane rozwiązania oraz decyzje architektoniczne wynikające z dostępnych zasobów i ograniczeń technologicznych.

**Planowana wersja 3.0** ma być kolejnym etapem rozwoju istniejącej aplikacji, skoncentrowanym na przeglądzie i poprawie niezawodności synchronizacji, agregacji statystyk, obsługi błędów, organizacji kodu oraz testowalności. Są to kierunki planowanych prac, a nie funkcjonalności już zaimplementowane w obecnej wersji.

Niezależnie od tego istnieje koncepcja **osobnej implementacji** wykorzystującej relacyjną bazę SQL (Turso). Nie należy utożsamiać jej z planowaną modernizacją kodu Google Apps Script; jej architektura i funkcjonalności nie są przedmiotem tego README.
