# ADR 0001 — Stałe profile gości w publicznym demo

- **Status** — zaakceptowana
- **Data** — 2026-12-04
- **Weryfikacja** — próba profili gości na adresie `/dev` głównego projektu
  Google Apps Script zakończona pomyślnie 2026-12-05

## Kontekst

Publiczne demo korzystało ze wspólnego konta `demo.demo` i klucza `demo` w
IndexedDB. Odwiedzający z różnych przeglądarek zapisywali zdarzenia na to samo
konto i widzieli wspólne wyniki indywidualne. Demo miało też specjalny profil
autora. Chcemy, aby każdy odwiedzający mógł wrócić do własnych wyników i
niewysłanych zdarzeń w tej samej przeglądarce.

## Decyzja

1. W trybie demo `init()` nadaje nowemu gościowi UUID, pseudonim oraz fikcyjny
   adres w domenie `.invalid`. Każdy odwiedzający otrzymuje profil gościa.
2. Przeglądarka przechowuje podpisany token pod kluczem `demo-profile-token`
   w IndexedDB. Bufor zdarzeń i ustawienia sklepu są zapisane pod osobnym
   kluczem opartym na `userID`.
3. Przy ponownym wejściu, wysyłce, odzyskiwaniu wysyłki i odczycie statystyk
   indywidualnych serwer sprawdza podpis tokenu i ustala z niego tożsamość
   gościa. Klucz podpisujący `DEMO_PROFILE_SECRET` jest właściwością skryptu.
4. Przed inicjalizacją przeglądarka przyznaje blokadę Web Locks jednej karcie
   korzystającej z danego obszaru danych. Kolejna karta wyświetla komunikat
   o otwartej aplikacji. Po zamknięciu pierwszej karty można odświeżyć drugą.
5. Tryb firmowy nadal używa tożsamości z sesji Google i przypisania jednostki
   z People API. Generator demo korzysta z osobnych fikcyjnych pracowników.

## Konsekwencje

- Profil jest przypisany do danych witryny w przeglądarce. Inny profil
  przeglądarki lub wyczyszczenie IndexedDB oznacza nowe konto gościa.
- Sklep można zmienić w ustawieniach bez zmiany tożsamości gościa.
- Historyczne dane wspólnego konta pozostają w arkuszach, a stary lokalny
  bufor pozostaje pod kluczem `demo`. Nowy profil ma własny bufor.
- Nowe wdrożenie odczytuje zdarzenia oczekujące z IndexedDB. Zrezygnowaliśmy
  z importu zdarzeń ze starszej wersji, która zapisywała je w `localStorage`.
- Zmiana klucza podpisującego unieważnia wydane wcześniej tokeny.
- Po przerwaniu wysyłki aplikacja sprawdza istniejące zdarzenia w arkuszu.
  Zdarzenia, których brakuje, pozostają w buforze do ponownej ręcznej wysyłki
  z nową weryfikacją Turnstile.
- Testy lokalne obejmują powrót do tego samego profilu, rozdzielenie wyników
  gości i odrzucenie nieważnego tokenu.
