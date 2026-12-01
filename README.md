# Total Meltdown · GitHub Pages

Rozbaľ všetky dodané ZIPy do toho istého priečinka. Každý ZIP sa dá rozbaliť samostatne. Po rozbalení bude `index.html` vedľa priečinka `assets`.

1. Do koreňa vetvy `main` v repozitári nahraj `index.html`, `.nojekyll` a celý priečinok `assets`. Použi rozbalené súbory.
2. V **Settings → Pages** nastav **Deploy from a branch**, vetvu `main` a priečinok `/(root)`.
3. Otvor adresu GitHub Pages. Launcher používa relatívne odkazy, takže funguje aj v podpriečinku pomenovanom podľa repozitára.

Na lokálny test spusti v tom istom priečinku `python3 -m http.server 8000` a otvor `http://localhost:8000/`. Launcher načítava súbory cez HTTP.

V `assets` sú balíky `level-01.pck` až `level-49.pck`, spoločné balíky, Godot WebAssembly a spúšťač. Spúšťač zloží balíky do jedného Godot projektu. Na mobile počká na otočenie na šírku. Po načítaní tlačidlo **Spustiť intro** povolí zvuk a prehrá celé intro. Po ňom sa zobrazí marťanská obrazovka so **START**, ktoré spustí hru v spálni na obrazovke 01. Uloženie a načítanie pozície je v hornej lište hry.
