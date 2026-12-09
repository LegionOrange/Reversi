# Reversi

Othello/Reversi för iPhone (optimerat för iPhone 17 Pro) — byggd med [Three.js](https://threejs.org), installeras på hemskärmen som PWA.

## Funktioner

- Bräde med animerade brickor: dropp vid placering, flip-animationer när brickor vänds, partikelexplosioner, pulserande markörer för giltiga drag
- **Datormotståndare med 4 svårigheter**: Lätt (slump), Medel (djup 3), Svår (iterativ fördjupning, alpha-beta), Omöjlig (tidsbegränsad sökning + exakt slutspelslösning). AI körs i en Web Worker så UI aldrig låser sig
- **6 teman** (inkl. **2D Light** — ren Canvas2D utan WebGL för låg prestanda), varje med eget rum/sceneri: **Classic** (trä/filt), **Västern** (salong: kvällssol genom fönster, WANTED-affischer, buffelhorn, svajande kristallkrona, cigarrök, bardisk med glödande flaskor, runt mahogny-pokerbord med grön filt, ben/sten-brickor), **Cyberpunk** (neonbar: blinkande neonskyltar, glitchande skärmar, regn utanför glasväggar, krombardisk, runt stålbord med holografisk ring), **Tron** (glödande rutnät), **Mistral** (pixel power) — byts med mjuk färgövergång
- **Multiplayer mot en vän, privat inbjudan**: spela direkt mot en annan enhet var som helst via WebRTC (P2P), helt utan konto och utan egen server. Värden skapar en inbjudningslänk, vännen öppnar den och skickar tillbaka en svarslänk, sedan kopplas partiet upp direkt mellan enheterna (publika STUN-servrar används för NAT-genomträngning, ingen TURN/server i mellanled). Revansch med färgbyte, "rage quit" blir uppgivet, och motståndarresultat hamnar i poänglistan som Människa
- **Kameravinklar**: ovanifrån, spelarvy, motståndarvy, svepande auto-rotation — plus dra för att snurra och nyp för zoom
- **Lokal poänglista** (localStorage) med namn, svårighet, tema och resultat
- **PWA**: manifest + service worker + ikoner → "Lägg till på hemskärmen" i Safari; fungerar offline
- Svenskt gränssnitt, safe-area/Dynamic Island-stöd (`viewport-fit=cover`, `100dvh`)

## Regler

8×8-bräde, svart börjar alltid, startläge svart på E4/D5 och vitt på D4/E5. Ett drag måste lägga brickan på en tom ruta så att minst en motståndarbricka stängs in i någon av de 8 riktningarna (ingen kedjereaktion inom samma drag) — alla instängda brickor vänds. Saknar en spelare giltiga drag passar turen. Spelet är slut när ingen kan spela; då tillfaller tomma rutor vinnaren och flest brickor vinner. Brädet är märkt med koordinater A–H / 1–8. AI:ns evaluering följer förbundets strategi: hörnbonus, stabila brickor vid eget hörn, mobilitet, samt extra straff för X-/C-rutor när hörnet är tomt.

## Prestanda
- Adaptiv kvalitet i 3D: pixelratio sänks och skuggor stängs av automatiskt om bildfrekvensen sjunker
- AI körs i Web Worker (blockerar aldrig UI)
- 2D Light-temat kör helt utan WebGL (Canvas2D, dpr=1)
- Raytcast-plan och partikel-system utan per-frame-allokeringar

## Multiplayer (privat inbjudan)

1. Båda spelare behöver den nya versionen av appen (ladda sidan en gång till efter uppdatering, PWA-cachen byts automatiskt)
2. Värden: Meny → Multiplayer → välj färg → "Skapa inbjudningslänk" → skicka länken (t.ex. via iMessage)
3. Vännen: öppna länken → skriv ditt namn → "Skapa svarslänk" → skicka tillbaka den länken
4. Värden: klistra in svarslänken → "Koppla ihop" → partiet börjar

Ingen inloggning, ingen server: WebRTC-erbjudandet (SDP) packas med deflate och base64url inuti länkens hash och utbyts manuellt via valfri meddelandetjänst. Speldata går sedan direkt mellan enheterna via en krypterad datakanal (DTLS). Fallgropar: bakgrundsläge på iOS kan döda anslutningen (motspelaren ser "Anslutningen bröts"), och mycket strama nätverk (symmetrisk NAT utan TURN) kan förhindra direktanslutning.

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
src/mp.js           multiplayer: WebRTC P2P-sessioner (inbjudan + svarslänk, datakanal)
src/mpcodec.js      kodning av inbjudningar: deflate + base64url i länk-hash (testbar utan DOM)
src/scene3d.js      Three.js-scen: bräde, brickor, partiklar, kamera
DESIGN.md           designdokument (krav + jämförelse)
src/themes.js       temadefinitioner
src/tween.js        tween/easing-motor
src/store.js        poänglista + inställningar (localStorage)
src/ui.js / main.js gränssnitt och spelflöde
test/               node:test-tester
tools/              ikongenerator + dev-server
```
