# Reversi 3D

3D Othello/Reversi för iPhone (optimerat för iPhone 17 Pro) — byggd med [Three.js](https://threejs.org), installeras på hemskärmen som PWA.

## Funktioner

- **3D-bräde** med animerade brickor: dropp vid placering, flip-animationer när brickor vänds, partikelexplosioner, pulserande markörer för giltiga drag
- **Datormotståndare med 4 svårigheter**: Lätt (slump), Medel (djup 3), Svår (iterativ fördjupning, alpha-beta), Omöjlig (tidsbegränsad sökning + exakt slutspelslösning). AI körs i en Web Worker så UI aldrig låser sig
- **7 teman** (inkl. **2D Light** — ren Canvas2D utan WebGL för låg prestanda), varje med eget rum/sceneri: **Classic** (trä/filt), **Västern** (salong: kvällssol genom fönster, WANTED-affischer, buffelhorn, svajande kristallkrona, cigarrök, bardisk med glödande flaskor, runt mahogny-pokerbord med grön filt, ben/sten-brickor), **Cyberpunk** (neonbar: blinkande neonskyltar, glitchande skärmar, regn utanför glasväggar, krombardisk, runt stålbord med holografisk ring), **Tron** (glödande rutnät), **Mistral** (pixel power), **Glass** (Liquid Glass: genomskinligt glasbord med pastell-ljus under, frostade glasrutor, lätt rök vid hover) — byts med mjuk färgövergång
- **Kameravinklar**: ovanifrån, spelarvy, motståndarvy, svepande auto-rotation — plus dra för att snurra och nyp för zoom
- **Lokal poänglista** (localStorage) med namn, svårighet, tema och resultat
- **PWA**: manifest + service worker + ikoner → "Lägg till på hemskärmen" i Safari; fungerar offline
- Svenskt gränssnitt, safe-area/Dynamic Island-stöd (`viewport-fit=cover`, `100dvh`)

## Regler

Enligt Svenska Othelloförbundet ([svenskothello.com](https://svenskothello.com/index.php/spelregler/)) och [Wikipedia](https://sv.wikipedia.org/wiki/Othello_(spel)): 8×8-bräde, svart börjar alltid, startläge svart på E4/D5 och vitt på D4/E5. Ett drag måste lägga brickan på en tom ruta så att minst en motståndarbricka stängs in i någon av de 8 riktningarna (ingen kedjereaktion inom samma drag) — alla instängda brickor vänds. Saknar en spelare giltiga drag passar turen. Spelet är slut när ingen kan spela; då tillfaller tomma rutor vinnaren och flest brickor vinner. Brädet är märkt med koordinater A–H / 1–8. AI:ns evaluering följer förbundets strategi: hörnbonus, stabila brickor vid eget hörn, mobilitet, samt extra straff för X-/C-rutor när hörnet är tomt.

## Prestanda
- Adaptiv kvalitet i 3D: pixelratio sänks och skuggor stängs av automatiskt om bildfrekvensen sjunker
- AI körs i Web Worker (blockerar aldrig UI)
- 2D Light-temat kör helt utan WebGL (Canvas2D, dpr=1)
- Raytcast-plan och partikel-system utan per-frame-allokeringar

## Köra lokalt

```bash
npm run serve     # http://127.0.0.1:8080 (endast statiska filer, inga beroenden)
```

Öppna i Safari på iPhone (samma nätverk) eller lokalt, välj dela → "Lägg till på hemskärmen".

## Tester

```bash
npm test          # enhetstester för spellogik och AI (node:test)
```

## Struktur

```
index.html          PWA-skal + importmap
styles.css          UI (safe-area, tema-variabler)
manifest.webmanifest / sw.js
icons/              genererade PNG-ikoner (npm run icons)
vendor/             Three.js r187 (lokalt, fungerar offline)
src/othello.js      ren spellogik (testbar utan DOM)
src/ai.js           minimax/alpha-beta + svårigheter
src/ai-worker.js    Web Worker för AI
src/scene3d.js      Three.js-scen: bräde, brickor, partiklar, kamera
src/themes.js       temadefinitioner
src/tween.js        tween/easing-motor
src/store.js        poänglista + inställningar (localStorage)
src/ui.js / main.js gränssnitt och spelflöde
test/               node:test-tester
tools/              ikongenerator + dev-server
```
