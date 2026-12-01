# Total Meltdown · GitHub Pages

Rozbaľ všetky dodané ZIPy do toho istého priečinka. Každý ZIP sa dá rozbaliť samostatne. Po rozbalení bude `index.html` vedľa priečinka `assets`.

1. Do koreňa vetvy `main` v repozitári nahraj `index.html`, `.nojekyll` a celý priečinok `assets`. Použi rozbalené súbory.
2. V **Settings → Pages** nastav **Deploy from a branch**, vetvu `main` a priečinok `/(root)`.
3. Otvor adresu GitHub Pages. Launcher používa relatívne odkazy, takže funguje aj v podpriečinku pomenovanom podľa repozitára.

Na lokálny test spusti v tom istom priečinku `python3 -m http.server 8000` a otvor `http://localhost:8000/`. Launcher načítava súbory cez HTTP.

V `assets` sú samostatné balíky `level-01.pck` až `level-49.pck`, spoločné balíky, Godot WebAssembly a rozhranie spúšťača. Spúšťač stiahne všetky balíky pri štarte a zloží z nich jednotný Godot projekt. Prechody medzi scénami ďalej používajú spoločný stav hry. Na mobile spúšťač počká na šírku. Intro možno preskočiť. Hra štartuje v spálni na 01 a v hornej lište ostáva **Výber scén**.
