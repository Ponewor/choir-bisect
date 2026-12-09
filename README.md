# Chór na Pół

Prosta aplikacja mobilna (PWA) dla 8-głosowego zespołu chóralnego (**SSAATTBB**), która pozwala szybko zaznaczyć nieobecnych na próbie i losowo podzielić obecnych chórzystów na dwa równe składy (**Grupa A** i **Grupa B**).

## Najważniejsze funkcje

- **8 głosów (SSAATTBB)**: Sopran 1, Sopran 2, Alt 1, Alt 2, Tenor 1, Tenor 2, Bas 1, Bas 2 — z możliwością edycji nazw i skrótów.
- **Szybkie zaznaczanie nieobecnych**: Domyślnie wszyscy ze stałego składu są obecni; jednym dotknięciem odklikujesz nieobecnych (jest też wyszukiwarka i filtr głosów).
- **Zrównoważony algorytm losowania**:
  - Dzieli każdy głos na pół (`|A - B| <= 1` w każdym głosie).
  - Równoważy pary głosów (`S1+S2`, `A1+A2`, `T1+T2`, `B1+B2`) oraz łączną liczbę osób w obu grupach (`|suma A - suma B| <= 1`).
  - Pozwala na **ręczne przeniesienie** pojedynczej osoby między Grupą A i Grupą B już po losowaniu.
- **Udostępnianie / kopiowanie**: Jednym kliknięciem skopiujesz sformatowany podział np. na WhatsApp lub Messenger.
- **Działanie offline, udostępnianie linkiem i kopia zapasowa**: Zapis w pamięci telefonu (`localStorage`), obsługa offline (Service Worker), udostępnianie całego składu jednym linkiem (`#sklad=...`, bez serwera) oraz eksport/import do pliku JSON.

## Uruchomienie lokalne

Aplikacja nie wymaga budowania ani Node.js. Wystarczy dowolny serwer HTTP, np. Python:

```bash
python3 -m http.server 8080
```

Następnie otwórz w przeglądarce `http://localhost:8080`.

## Instalacja na telefonie (PWA)

Aby zainstalować aplikację na telefonie bez sklepu z aplikacjami, opublikuj zawartość katalogu na dowolnym darmowym hostingu HTTPS (np. **GitHub Pages**, **Netlify Drop** lub **Cloudflare Pages**):

- **Android (Chrome)**: Otwórz adres strony → menu `⋮` → **Dodaj do ekranu głównego** / **Zainstaluj aplikację**.
- **iPhone / iPad (Safari)**: Otwórz adres strony → przycisk **Udostępnij** → **Do ekranu początkowego**.
