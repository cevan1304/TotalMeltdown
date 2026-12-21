# Total Meltdown

[Spustiť hru na GitHub Pages](https://cevan1304.github.io/TotalMeltdown/)

Hra vyžaduje prehliadač s WebGL 2 a podporou DecompressionStream. Na mobile otoč zariadenie na šírku. Po výbere jazyka a intre si vyber Socializmus alebo Kapitalizmus. Obe verzie majú anglický dabing a od scény 25 pokračujú spoločne. Staršie pozície sa načítajú ako Kapitalizmus. Pozíciu z druhej verzie otvor z hlavného menu.

## Súbory hry

- `index.html` obsahuje spúšťač, zoznam kapitol, kontrolné súčty a zvukové moduly.
- `assets/data-wasm-*.bin` obsahuje Godot WebAssembly.
- `assets/data-pack-*.bin` obsahujú komprimované balíky hry. Spúšťač skladá časti v poradí uvedenom v `index.html` a kontroluje ich po rozbalení. Niektoré dáta používa viac kapitol.
- `assets/flight-v11-window-*.bin` obsahujú 7 častí intra od príletu k oknu. Načítavajú sa počas titulkov.
- `assets/editions-*` obsahujú výber verzie, úpravy spúšťania a ukladania a balík pre Socializmus. Časti `*-social.bin` sa načítajú iba pri výbere alebo obnovení tejto verzie.
- Obal hry je dostupný na adresách `cover.webp` aj `assets/cover.webp` pre existujúce odkazy.

## Lokálny test a publikovanie

V koreňovom priečinku spusti `python3 -m http.server 8000` a otvor [lokálnu stránku](http://localhost:8000/). Nahrávanie ďalších kapitol vyžaduje HTTP.

Po zmene vetvy `main` publikuje stránku GitHub Actions podľa `.github/workflows/static.yml`. Pri výmene balíkov aktualizuj aj názvy, poradie a kontrolné súčty v spúšťači.

## Dude v4

Chôdza má osem smerov a osem snímok na smer. Dvojklik používa pôvodné animácie behu s upravenou tvárou. Kapitoly načítavajú súbory `assets/dude4-*.bin` v poradí uvedenom v spúšťači. Spúšťač overuje SHA-256 pôvodných aj výsledných balíkov. Pri aktualizácii treba zachovať aj pôvodné časti `data-pack-*.bin`.
