# Reversi: v4-färdplan och agentomgång 2

**Datum:** 2026-12-23
**Projekt:** LegionOrange/Reversi
**Baslinje:** gren `main`, [commit `087947f`](https://github.com/LegionOrange/Reversi/commit/087947f1cd1bb37f9d5309bedae810e9b475ac38), version 2.0.0
**Omfattning:** Versionshanterade agentprofiler och färdplan. Ingen applikationskod, ingen deploy och ingen publicering har ändrats i denna omgång.

## Frågeställning

Hur tar Reversi spelet från version 2 till version 4 med en ny agentomgång som förbättrar samtliga områden: grafik, menyer, rendering, spelkänsla och fotorealism?

## Skillnad mot föregående omgång

Föregående omgång (`docs/agent-team/agents.json`) skapades mot `vibe/photorealism-mobile` och commit `8546dee`. Sedan dess har main implementerat stora delar av den rundens backlog: kompakt konsol på 40 % av tidigare skala med 12° lutning, skärmalignerade menyer, riktad vändningsvåg med per-linje-rotationaxlar, reduced motion, `frameloop="demand"` med exakta vilolägen, PWA med automatisk omladdning samt kraftigt utbyggd CI-verifiering med projicerade 3D-klick.

Denna omgång utgår därför från version 2.0.0:s faktiska kod och definierar vägen till 4.0.0. Profilerna finns i `docs/agent-team/agents-v4.json`.

## Vad version 4 betyder

Version 4.0.0 sätts i `package.json` först när releasegrinden i `quality-release-gate` är godkänd. Vägen dit är tre leveransvågor. Ingen våg ändrar spelregler, CPU-motståndarens nivåer, lokalt tvåspelarläge eller WebRTC P2P.

### Våg 1: Gränssnitt och spelkänsla (v2.x)

- `console-menus-ux` och `console-menus-accessibility`: menyträd, mikrofeedback vid val, tangentbords- och skärmläsarflöde samt PWA-start.
- `game-feel-motion` och `game-feel-feedback`: A/B-bedömning av placering, vändningsvåg, hover, status, Ångra, pass och partislut, med oförändrade vilotrösklar och demand-rendering.
- Acceptans: gröna tester, gröna CI-previewkörningar, projicerade klick verifierade i Chromium och WebKit, inga extra vilobildrutor, dokumentation uppdaterad.

### Våg 2: Fotorealism, omgång 2 (v3.0.0)

- `photorealism-felt-2` och `photorealism-plastic-2`: filtens repetitiva vågmönster och plastens släta närbild, genom material- och ljusjusteringar som A/B-kandidater.
- `board-console-integration` och `board-pieces-variation`: komposition, ram, konsol, ljuspool och pjäsvariation.
- Acceptans: makrobilder före/efter från samma poser, sömlöshets- och hashtester gröna, deterministisk generering bevarad, materialmodell-dokumentationen uppdaterad.

### Våg 3: Rendering och releasegrind (v4.0.0)

- `rendering-webgpu-pilot`: isolerad WebGPU-pilot bakom egen ingång, med WebGL 2-fallback och uppmätt jämförelse; standardsättaren förblir WebGLRenderer.
- `rendering-postprocessing`: utvärdering av diskret bloom, SMAA och dithering som av-och-på-kandidater med bevarad ACES- och OutputPass-hantering.
- `quality-modes`: kvalitetslägen baserade på uppmätt data från `?perf=1` på fysiska enheter.
- `quality-release-gate`: releasechecklista, utökade regressionstester och versionsbump till 4.0.0 först vid fullt godkännande.

## Leveransstatus

- 2026-12-23: Rumstemat Hemma är implementerat på denna gren som den första leveransen från ovanstående profiler: mjukt fönsterljus från vänster, emissivt fönster, ljust matt träbord, grovvävd linneduk, bokstapel, keramikkopp och krukväxter. Temat väljs i spelmenyn (Studio förblir standard), publicerar `data-theme` och vidrör inte spelregler, konsol, reduced motion eller P2P. Lokal testkörning med Node 22: 75 av 76 tester gröna; det enda fallet (`Soft fiber sheen at LOD 0`) avviker redan på `main` (koden har sheen 1,0 / `#52c478` / 0,65, testet förväntar sig 0,95 / `#3b8c5a` / 0,88) och ska avgöras av filtmaterialets profil, inte av denna gren.

## Mätprinciper

1. Alla prestandapåståenden grundas i `?perf=1` och `renderer.info` på fysiska enheter; CI:s SwiftShader- och emulerade profiler är inte en fysisk baslinje.
2. Varje visuell ändring levereras som A/B-kandidat med bibehållen standard tills bilden granskats och godkänts.
3. Gröna tester är inte ensamma ett visuellt godkännande; de faktiska bilderna ska granskas.
4. Dokumentationens värden ska fortsätta matcha koden; de befintliga dokumentationstesterna utökas för varje nytt dokumenterat värde.
5. Inga FPS-, draw-call- eller materialbudgetar anges utan mätning.

## Arbetssätt

- Varje profil arbetar på en egen gren med bas i `main`, enligt begränsningarna i `agents-v4.json`.
- Profiler som behöver ändra filer utanför sitt område flaggar beroendet för samordnaren innan ändringen.
- Pusha inte till `main`. Publicera inte utan uttryckligt godkännande; photorealism-arbete publiceras aldrig via `build.yml` förrän det godkänts.
- Forskningsresultat från föregående omgångs granskade syntes behålls: WebGPU är en pilot, inte ett motorbyte.

## Referenser

- [Föregående agentomgång](https://github.com/LegionOrange/Reversi/blob/main/docs/agent-team/agents.json)
- [Granskad forskningssyntes](https://github.com/LegionOrange/Reversi/blob/main/docs/agent-team/rendering-research.md)
- [Materialmodell](https://github.com/LegionOrange/Reversi/blob/main/docs/material-model.md)
