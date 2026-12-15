# CSV → Excel: raport sprzedaży w 10 sekund

**Demo:** https://pv-webdev.github.io/excel-raport/ (przycisk „Wypróbuj na przykładzie”)

![Raport sprzedaży z pliku CSV](docs/preview.jpg)

Narzędzie w przeglądarce: wrzucasz eksport zamówień z Allegro, sklepu albo kasy, a dostajesz gotowy raport w Excelu. Plik nie opuszcza komputera.

## Co potrafi

- Rozpoznaje kolumny po nazwach po polsku, angielsku, ukraińsku i rosyjsku; separator `;`, `,` albo tabulator
- Czyta pliki UTF-8 i Windows-1250 (domyślny zapis CSV w polskim Excelu)
- Naprawia dane: różne formaty dat, przecinki w kwotach, dopiski „zł”, spacje w nazwach, duplikaty, anulowane zamówienia
- Pokazuje, co poprawiło, a wiersze z błędami odkłada do osobnego arkusza
- Excel z trzema arkuszami: podsumowanie **na formułach** (po dopisaniu wierszy przelicza się samo), dane z filtrami, wiersze odrzucone
- Podgląd arkusza w przeglądarce renderowany z wygenerowanego pliku, z paskiem formuły
- 4 języki interfejsu i raportu

## Jakość

- `core.js` (parsowanie, czyszczenie, agregacja) ma testy: `node test.js`
- Wszystkie 48 formuł w wygenerowanym pliku zostały przeliczone niezależnie (biblioteka `formulas`) i zgadzają się z wynikami na stronie

## Uruchomienie

Strona statyczna: `python -m http.server`, potem http://localhost:8000. Zależności (ExcelJS, fonty, ikony) ładują się z CDN.

---

**EN.** A browser tool that turns a messy order export (CSV) into a clean Excel sales report: fixes dates, decimal commas, currency labels, duplicates and cancelled orders, then writes a workbook whose summary is built from live formulas. Data never leaves the computer. Tested core logic; formulas verified by an independent recalculation.
