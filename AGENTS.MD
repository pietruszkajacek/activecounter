Active Counter-+ — instrukcje dla Codexa

Kontekst projektu

Active Counter-+ jest aplikacją opracowaną i rozwijaną samodzielnie, pierwotnie wykorzystywaną w około 50 sklepach Decathlon w Polsce.

Umożliwiała pracownikom rejestrowanie zdarzeń założenia konta lojalnościowego oraz przeglądanie statystyk indywidualnych, sklepowych i krajowych.

Architektura

Frontend: React, TypeScript.

Backend: Google Apps Script, TypeScript kompilowany przez Webpack.

Przechowywanie danych: Google Sheets i Google Drive.

Lokalny bufor zdarzeń: IndexedDB.

Identyfikacja pracowników: Google Workspace i People API.

Google Apps Script i Google Sheets wybrano ze względu na ograniczenia dostępu do firmowej infrastruktury IT, a nie jako docelowy zamiennik relacyjnej bazy danych.

Najważniejsze rozwiązania

Zdarzenia założenia konta są najpierw przechowywane lokalnie, a następnie synchronizowane z serwerem.

Aplikacja umożliwia korygowanie błędnych kliknięć przed synchronizacją.

Dane nowego sklepu są inicjalizowane automatycznie podczas pierwszego korzystania z aplikacji.

Statystyki zbiorcze są aktualizowane przyrostowo przez wyzwalacze Google Apps Script co 5 minut.

Interfejs kioskowy automatycznie pobiera statystyki co 5 minut.

Przy szerokości ekranu od 1536 px stosowany jest wariant kioskowy, bez rejestrowania kont i statystyk indywidualnych.

Interfejs mobilny zapewnia dostęp zarówno do rejestracji kont, jak i wszystkich kategorii statystyk.

Bezpieczeństwo

W oryginalnej aplikacji wykorzystywano firmowe konta Google Workspace. Cloudflare Turnstile dodano dopiero do publicznej wersji demonstracyjnej.

Znane obszary do przeanalizowania

Obsługa błędów i zwalnianie blokad LockService.

Niezawodność synchronizacji i zabezpieczenie przed duplikatami.

Zastąpienie pięciominutowego okna modyfikacji trwałymi punktami kontrolnymi agregacji.

Podział dużych modułów backendowych na mniejsze odpowiedzialności.

Testy automatyczne logiki biznesowej.

Bezpieczeństwo punktów wejścia publicznej wersji demonstracyjnej.

Powyższe punkty są tematami do analizy, a nie potwierdzonymi błędami we wszystkich przypadkach.

Zasady współpracy

Najpierw analizuj istniejącą implementację, dopiero potem proponuj zmiany.

Nie przepisuj aplikacji od zera.

Wyjaśniaj przyczyny problemów i konsekwencje proponowanych rozwiązań.

Rozdzielaj błędy potwierdzone analizą kodu od potencjalnych zagrożeń.

Zachowuj istniejącą funkcjonalność.

Nie modyfikuj kodu bez wyraźnej prośby.

Preferuj niewielkie, możliwe do przetestowania zmiany.

Nie zakładaj, że obecna publiczna wersja demonstracyjna ma identyczne zabezpieczenia jak historyczna wersja firmowa.