# Reversi: agentteam och renderingsstrategi

**Datum:** 2026-12-20  
**Projekt:** LegionOrange/Reversi  
**Baslinje:** gren `vibe/photorealism-mobile`, [commit `8546dee`](https://github.com/LegionOrange/Reversi/commit/8546dee9133d78cd20b8b5617d340e01ae29b2c2)  
**Huvudbeslut:** Behåll Three.js, React Three Fiber och WebGLRenderer nu. Utvärdera WebGPU endast som en isolerad, mätbar pilot.

## Frågeställning

Hur ska Reversi arbeta med två agenter för vart och ett av områdena fotorealism, spelplan, pjäser, ljus och reflektioner, animationer samt övergripande grafisk kvalitet, och vilken renderingslösning är bäst för projektet?

Uppdraget omfattar agentprofiler och forskningsunderlag. Inga spelregler, CPU-, multiplayer- eller WebRTC-funktioner ska ändras. Ingen applikationskod eller `main` har ändrats. Ingen deploy har gjorts.

## Sammanfattning

1. **Behåll den nuvarande renderingsstacken.** Grenen har redan PBR-material, LOD, instansiering, procedurell studiomiljö, ACES-tonmappning och kontaktskuggor. De största synliga bristerna ligger i materialåtergivning, ljus och komposition, inte i att WebGL skulle sakna en nödvändig grundfunktion. Se [App.tsx](https://github.com/LegionOrange/Reversi/blob/8546dee9133d78cd20b8b5617d340e01ae29b2c2/src/App.tsx) och [SceneSetup.tsx](https://github.com/LegionOrange/Reversi/blob/8546dee9133d78cd20b8b5617d340e01ae29b2c2/src/visuals/SceneSetup.tsx).
2. **14 lokala och versionshanterbara agentprofiler har skapats.** Tolv täcker de sex funktionsområdena med två profiler per område. Ytterligare två användes för forskning om nuvarande stack respektive alternativa motorer. Detta är profiler, inte fjärragenter i Mistral Studio. De fullständiga instruktionerna finns i agentkonfigurationen `agents.json` och i canvasen **Reversi agentprofiler**.
3. **Båda forskningsspåren är slutförda och oberoende faktagranskade.** Deras rårapporter innehöll några overifierade jämförelser. Dessa har inte använts som bevis för bundle-storlek, relativ prestanda, licenser eller generell Unity-status.
4. **WebGPU är ett pilotspår, inte ett nuvarande motorbyte.** Three.js beskriver WebGPURenderer som experimentell, med asynkron initiering och möjlig WebGL 2-fallback. Egna shaders och EffectComposer kräver portering till node materials, TSL och det nya systemet för postprocessing. ([Three.js: WebGPURenderer](https://threejs.org/manual/pages/webgpurenderer))
5. **Den visuella granskningen visar att fotorealismmålet ännu inte är uppnått.** Filtens närbild har ett repetitivt vågmönster, pjäsens närbild är mycket slät med bred högdager och porträttkompositionen har stora mörka ytor. Detta är subjektiva observationer av stillbilder, inte en uppmätt kvalitetspoäng. Se [filtmakro i Chromium](https://github.com/LegionOrange/Reversi/blob/8546dee9133d78cd20b8b5617d340e01ae29b2c2/preview-chromium-desktop-macro.jpg), [pjäsnärbild i Chromium](https://github.com/LegionOrange/Reversi/blob/8546dee9133d78cd20b8b5617d340e01ae29b2c2/preview-chromium-desktop-disc.jpg) och [porträttvy i WebKit](https://github.com/LegionOrange/Reversi/blob/8546dee9133d78cd20b8b5617d340e01ae29b2c2/preview-webkit-portrait-default.png).
6. **Mät innan ytterligare optimering eller migrering.** Den befintliga [byggloggen](https://github.com/LegionOrange/Reversi/blob/8546dee9133d78cd20b8b5617d340e01ae29b2c2/preview-build.txt) registrerar 30 passerande tester och en JavaScript-bundle på 1 301,35 kB, varav 367,38 kB gzip. Chromium-körningen använde SwiftShader och WebKit-körningen var en emulerad iPhone-profil. Detta är inte fysiska GPU-mätningar. ([Preview-resultat](https://github.com/LegionOrange/Reversi/blob/8546dee9133d78cd20b8b5617d340e01ae29b2c2/preview-results.json))
7. **Dokumentationen måste stämmas av mot koden.** README och materialdokumentationen anger högst 8 192 fiberinstanser, medan den granskade koden och dess test anger 32 768. Även normalstyrka, sheen och andelen långa fibrer avviker. Ingen av värdena ska användas som ny budget innan avvikelsen är avklarad.

## Metod

### Två forskningsspår

- **Agent A, nuvarande stack:** PBR, färghantering, LOD, instansiering, mobiloptimering, WebGL och WebGPU.
- **Agent B, alternativ:** Babylon.js, PlayCanvas, Three.js WebGPURenderer, Unity Web och migreringsrisk.

Båda kördes som separata modellsessioner med `mistral-medium-latest`, temperatur 0,2 och kuraterade primärkällor. Den planerade livewebbsökningen och Conversations API-körningen misslyckades med HTTP 502. Agenternas råa svar behandlades därför som arbetshypoteser, inte som slutliga källor.

### Oberoende verifiering

Samtliga bärande påståenden har därefter kontrollerats mot öppnade primärkällor och mot projektets offentliga gren. Följande granskades:

- körningskoden för scen, material, ljus, kamera och animation
- geometri- och prestandatester
- produktionsbygge och förhandsgranskningsloggar
- åtta stillbilder: standard, närbild, närbilder av filt och pjäs i Chromium och WebKit

Alternativens funktioner jämförs kvalitativt. Den ursprungligt önskade viktningen mellan visuellt tak, mobil, migrering, React, laddning och underhåll har inte omvandlats till numeriska poäng, eftersom likvärdiga mätningar saknas. Det skulle ge skenbar precision.

### Begränsningar

- Inga fysiska desktop- eller mobilenheter har prestandatestats.
- Ingen alternativ motor har byggts eller mätts i projektet.
- Testresultaten kommer från grenens befintliga loggar och har inte körts om i en lokal klon.
- Stillbilder kan avslöja material- och kompositionsproblem men inte ensamma bevisa frame-tid, temporär stabilitet eller responsivitet.

## Resultat

### 1. Verifierat nuläge i grenen

| Område | Det som redan finns | Konsekvens för agentarbetet |
| --- | --- | --- |
| Spelplan | PBR-filt med albedo, normal och roughness, 18 instansierade rutnätslinjer, kantocklusion samt 4×4 fiberchunkar med distans-LOD. Se [felt.ts](https://github.com/LegionOrange/Reversi/blob/8546dee9133d78cd20b8b5617d340e01ae29b2c2/src/visuals/felt.ts) och [FeltLODSystem.tsx](https://github.com/LegionOrange/Reversi/blob/8546dee9133d78cd20b8b5617d340e01ae29b2c2/src/visuals/FeltLODSystem.tsx). | Förbättra befintlig yta och verifiera chunkövergångar. Skapa inte ett parallellt filtsystem. |
| Pjäser | Sluten 31-punkters lathe-profil, fyra delade gjutformar, radiella LOD-nivåer 96 / 48 / 24 och fysiska plastmaterial med clearcoat. Se [pieces.ts](https://github.com/LegionOrange/Reversi/blob/8546dee9133d78cd20b8b5617d340e01ae29b2c2/src/visuals/pieces.ts). | Pjäserna är separata LOD-objekt med delade resurser, inte ett gemensamt instansierat system. Instansiering kräver därför en egen konsekvensanalys. |
| Ljus och reflektioner | Procedurell Environment med upplösning 256 och `frames=1`, fyra Lightformers, riktningsljus, spot, ACES, PCF-skuggor samt kontaktocklusion. | Balansera befintligt ljus före nya effekter. Undvik dubbla skuggor och förlorade ramdetaljer. |
| Animation | `useFrame`, `MathUtils.damp`, en introduktionsanimation på 0,42 sekunder, sinusbaserad lyftning och kontinuerlig rörelse av ghost-pjäsen i [App.tsx](https://github.com/LegionOrange/Reversi/blob/8546dee9133d78cd20b8b5617d340e01ae29b2c2/src/App.tsx). | Inför uttryckligt reduced motion och testa avbrutna sekvenser. Demand-rendering kräver korrekt invalidering. |
| Teknisk bildkvalitet | `dpr=[1,2]`, `antialias=true`, ACES och PCFShadowMap. Ingen adaptiv PerformanceMonitor eller demand-rendering hittades. | Mät först. Inför därefter kvalitetssteg och eventuell tillfällig kvalitetssänkning under rörelse. |
| Shader- och postprocessberoenden | Inga egna `ShaderMaterial`, `RawShaderMaterial`, `onBeforeCompile` eller `EffectComposer` hittades i den granskade körningskoden. | Migreringsrisken för egna shaders är lägre än rårapporten antydde. R3F-, Drei-, Environment- och ContactShadows-kompatibilitet måste ändå verifieras. |

Färghanteringen är delvis redan korrekt: färgtexturer använder `SRGBColorSpace`, medan normal- och roughness-data använder `NoColorSpace`. Det överensstämmer med Three.js-dokumentation. Om postprocessing senare införs måste även OutputPass och precision för render targets granskas. ([Three.js: Color Management](https://threejs.org/manual/pages/color-management.html))

`MeshPhysicalMaterial` stödjer bland annat clearcoat, sheen, anisotropi och transmission, men dokumentationen anger högre kostnad per pixel när funktionerna aktiveras och rekommenderar en environment map för bästa resultat. Fler fysiska effekter är därför inte automatiskt bättre. ([Three.js: MeshPhysicalMaterial](https://threejs.org/docs/pages/MeshPhysicalMaterial.html))

### 2. Visuell granskning av testbilderna

Följande är en subjektiv granskning av de aktuella stillbilderna:

- **Standardvy:** bräde, pjäser och giltiga drag är läsbara, men filtens gröna yta upplevs relativt enhetlig och ram samt bord är mycket mörka. Resultatet ser mer stiliserat än fotorealistiskt ut. Se [desktopvy](https://github.com/LegionOrange/Reversi/blob/8546dee9133d78cd20b8b5617d340e01ae29b2c2/preview-chromium-desktop-default.png).
- **Filtmakro:** lågfrekventa vågor dominerar och de långa, ljusa fibrerna är glest utspridda. Ytan kan därför läsas som åsar eller hår snarare än tät ull. Se [Chromium](https://github.com/LegionOrange/Reversi/blob/8546dee9133d78cd20b8b5617d340e01ae29b2c2/preview-chromium-desktop-macro.jpg) och [WebKit](https://github.com/LegionOrange/Reversi/blob/8546dee9133d78cd20b8b5617d340e01ae29b2c2/preview-webkit-portrait-macro.jpg).
- **Närbild av pjäs:** den stora ytan är mycket slät och högdagern bred. Mikrorepor och variation i roughness syns svagt i denna vy. Prova texturskala, bump, roughness och ljusvinkel innan clearcoat ökas. Se [Chromium](https://github.com/LegionOrange/Reversi/blob/8546dee9133d78cd20b8b5617d340e01ae29b2c2/preview-chromium-desktop-disc.jpg) och [WebKit](https://github.com/LegionOrange/Reversi/blob/8546dee9133d78cd20b8b5617d340e01ae29b2c2/preview-webkit-portrait-disc.jpg).
- **Porträtt:** spelet är läsbart men brädet omges av stora mörka ytor. Kamera och komposition bör granskas tillsammans med gränssnittet, inte isolerat. Se [porträttvy](https://github.com/LegionOrange/Reversi/blob/8546dee9133d78cd20b8b5617d340e01ae29b2c2/preview-webkit-portrait-default.png).

Dessa observationer styr agentprofilernas första iterationer. De är inte ett slutgiltigt visuellt underkännande.

### 3. Renderingsalternativ

| Lösning | Verifierade egenskaper | Bedömning för Reversi |
| --- | --- | --- |
| **Three.js, R3F och WebGLRenderer** | Befintlig React-integrering och scenkod. PBR, LOD, instansiering, miljöljus och kontaktskuggor används redan. WebGLRenderer underhålls och rekommenderas av Three.js för rena WebGL 2-applikationer. ([Three.js](https://threejs.org/manual/pages/webgpurenderer)) | **Rekommenderas nu.** Lägst migreringsrisk och tillräcklig grund för nästa visuella iterationer. |
| **Three.js WebGPURenderer** | Experimentell renderer, asynkron initiering och automatisk WebGL 2-fallback. Egna shaders och EffectComposer stöds inte utan portering till node materials, TSL och ny postprocessing. ([Three.js](https://threejs.org/manual/pages/webgpurenderer)) | **Isolerad pilot.** Ingen produktionsmigrering före kompatibilitets- och prestandatest. |
| **Babylon.js** | WebGPU sedan version 5.0, asynkron initiering, native WGSL och fortsatt WebGL-underhåll enligt dokumentationen. ([Babylon.js](https://doc.babylonjs.com/setup/support/webGPU)) | Ett tekniskt möjligt alternativ, men inga projektmätningar motiverar en omskrivning nu. |
| **PlayCanvas** | WebGPU och WebGL 2 med fallback, MIT-licens, React och Web Components samt GLSL/WGSL och compute enligt de öppnade sidorna. ([Engine](https://developer.playcanvas.com/user-manual/engine/), [Graphics](https://developer.playcanvas.com/user-manual/graphics/)) | Trovärdigt alternativ med dokumenterade funktioner, men kräver egen prototyp och likvärdig mätning före ett byte. |
| **Unity Web** | I 6000.7 är WebGL 2 standard och WebGPU har begränsat enhets- och webbläsarstöd. I 6000.3 kallas WebGPU experimentellt. ([6000.7](https://docs.unity3d.com/6000.7/Documentation/Manual/web-graphics-apis-intro.html), [6000.3](https://docs.unity3d.com/6000.3/Documentation/Manual/WebGPU.html)) | Status är versionspecifik. Ingen generell Unity-slutsats eller bundle-jämförelse har använts. Inget byte motiveras av underlaget. |

Den aktuella byggloggen ger en projektspecifik baslinje: JavaScript 1 301,35 kB med 367,38 kB gzip, CSS 15,38 kB med 3,79 kB gzip samt en varning för kodchunkar över 500 kB. Motsvarande byggen för Babylon.js, PlayCanvas, Unity och WebGPU saknas. Påståenden om att något alternativ är större eller mindre är därför inte verifierade. ([Bygglogg](https://github.com/LegionOrange/Reversi/blob/8546dee9133d78cd20b8b5617d340e01ae29b2c2/preview-build.txt))

R3F dokumenterar instansiering, demand-rendering och tillfällig kvalitetsregression under rörelse. Guidens generella draw-call-riktvärde har inte antagits som en Reversi-budget. Demand-läget kräver manuell invalidering när kameror eller animationskod muterar värden utanför React. ([React Three Fiber: Scaling performance](https://r3f.docs.pmnd.rs/advanced/scaling-performance))

Geometrisammanslagning kan minska draw requests men gör separat animation svårare. Den bör därför främst övervägas för statiska delar, inte för oberoende vändbara pjäser. ([Three.js: Optimize Lots of Objects](https://threejs.org/manual/pages/optimize-lots-of-objects.html))

### 4. Avvikelser mellan dokumentation, kod och tester

| Mått | README/materialdokumentation | Granskad kod och test |
| --- | --- | --- |
| Fiberband per chunk | 512 | 2 048 |
| Maximalt antal fiberinstanser | 8 192 | 32 768 |
| Maximalt antal fibertrianglar | 81 920 | 327 680 |
| Andel långa fibrer | 3,5 % | 0,2 % |
| Filtnormalstyrka, hög / medel / låg | 1,15 / 0,90 / 0,45 | 1,8 / 1,35 / 0,7 |
| Sheen, hög / medel | 0,75 / 0,60 | 0,95 / 0,72 |

Källor: [README](https://github.com/LegionOrange/Reversi/blob/8546dee9133d78cd20b8b5617d340e01ae29b2c2/README.md), [materialdokumentation](https://github.com/LegionOrange/Reversi/blob/8546dee9133d78cd20b8b5617d340e01ae29b2c2/docs/material-model.md), [FeltLODSystem.tsx](https://github.com/LegionOrange/Reversi/blob/8546dee9133d78cd20b8b5617d340e01ae29b2c2/src/visuals/FeltLODSystem.tsx), [felt.ts](https://github.com/LegionOrange/Reversi/blob/8546dee9133d78cd20b8b5617d340e01ae29b2c2/src/visuals/felt.ts) och [performance.test.ts](https://github.com/LegionOrange/Reversi/blob/8546dee9133d78cd20b8b5617d340e01ae29b2c2/test/performance.test.ts).

**Åtgärd:** avgör medvetet om koden eller dokumentationen beskriver den avsedda designen. Uppdatera sedan kod, tester och dokumentation tillsammans. Sänk inte fiberbudgeten enbart för att ett äldre dokument anger ett lägre värde.

### 5. Agentteamet

| Område | Agent A | Agent B |
| --- | --- | --- |
| Fotorealism | `photorealism-materials`: PBR, texturskalor och ytrobusthet | `photorealism-camera`: fotografisk komposition, exponering och fokus |
| Spelplanen | `board-geometry`: ram, filt, fibrer och LOD | `board-gameplay`: läsbarhet, raycasting och mobilprestanda |
| Pjäserna | `pieces-model`: form, plast och mikro-slitage | `pieces-performance`: varianter, delade resurser och renderingskostnad |
| Ljus och reflektioner | `lighting-studio`: studioljus och skuggor | `lighting-reflections`: miljöreflektioner, tonmappning och postprocessing |
| Animationer | `animation-gameplay`: placering, vändning och sekvensering | `animation-camera-ui`: kamera, hover och gränssnitt |
| Grafisk kvalitet | `quality-image`: upplösning, aliasing, färg och stabilitet | `quality-assurance`: visuella regressioner, mätning och releasekriterier |
| Forskning | `research-current-stack`: optimering av nuvarande stack | `research-alternatives`: alternativa motorer och migreringsrisk |

De två forskningsprofilerna är markerade som slutförda och faktagranskade. De tolv funktionsprofilerna är redo för senare implementationsarbete. Varje par ska använda samma kameraposer, bygge och mätprotokoll så att deras resultat kan jämföras.

## Källnoter

| Källa | Trovärdighet | Senast uppdaterad |
| --- | --- | --- |
| [Three.js: MeshPhysicalMaterial](https://threejs.org/docs/pages/MeshPhysicalMaterial.html) | 5/5 | - |
| [Three.js: WebGPURenderer](https://threejs.org/manual/pages/webgpurenderer) | 5/5 | - |
| [Three.js: Color Management](https://threejs.org/manual/pages/color-management.html) | 5/5 | - |
| [Three.js: Optimize Lots of Objects](https://threejs.org/manual/pages/optimize-lots-of-objects.html) | 5/5 | - |
| [React Three Fiber: Scaling performance](https://r3f.docs.pmnd.rs/advanced/scaling-performance) | 4/5 | 2026-12-05 |
| [Babylon.js: WebGPU Support](https://doc.babylonjs.com/setup/support/webGPU) | 4/5 | 2026-12-18 |
| [PlayCanvas: Engine](https://developer.playcanvas.com/user-manual/engine/) | 4/5 | 2026-12-18 |
| [PlayCanvas: Graphics](https://developer.playcanvas.com/user-manual/graphics/) | 4/5 | 2026-12-18 |
| [Unity 6000.7: Web graphics APIs](https://docs.unity3d.com/6000.7/Documentation/Manual/web-graphics-apis-intro.html) | 4/5 | - |
| [Unity 6000.3: WebGPU](https://docs.unity3d.com/6000.3/Documentation/Manual/WebGPU.html) | 4/5 | - |
| [Reversi: bas-commit](https://github.com/LegionOrange/Reversi/commit/8546dee9133d78cd20b8b5617d340e01ae29b2c2) | 5/5 | 2026-12-20 |
| [Reversi: App.tsx](https://github.com/LegionOrange/Reversi/blob/8546dee9133d78cd20b8b5617d340e01ae29b2c2/src/App.tsx) | 5/5 | - |
| [Reversi: FeltLODSystem.tsx](https://github.com/LegionOrange/Reversi/blob/8546dee9133d78cd20b8b5617d340e01ae29b2c2/src/visuals/FeltLODSystem.tsx) | 5/5 | - |
| [Reversi: felt.ts](https://github.com/LegionOrange/Reversi/blob/8546dee9133d78cd20b8b5617d340e01ae29b2c2/src/visuals/felt.ts) | 5/5 | - |
| [Reversi: pieces.ts](https://github.com/LegionOrange/Reversi/blob/8546dee9133d78cd20b8b5617d340e01ae29b2c2/src/visuals/pieces.ts) | 5/5 | - |
| [Reversi: SceneSetup.tsx](https://github.com/LegionOrange/Reversi/blob/8546dee9133d78cd20b8b5617d340e01ae29b2c2/src/visuals/SceneSetup.tsx) | 5/5 | - |
| [Reversi: performance.test.ts](https://github.com/LegionOrange/Reversi/blob/8546dee9133d78cd20b8b5617d340e01ae29b2c2/test/performance.test.ts) | 4/5 | - |
| [Reversi: bygglogg](https://github.com/LegionOrange/Reversi/blob/8546dee9133d78cd20b8b5617d340e01ae29b2c2/preview-build.txt) | 4/5 | - |
| [Reversi: preview-resultat](https://github.com/LegionOrange/Reversi/blob/8546dee9133d78cd20b8b5617d340e01ae29b2c2/preview-results.json) | 4/5 | 2026-12-20 |
| [Reversi: README](https://github.com/LegionOrange/Reversi/blob/8546dee9133d78cd20b8b5617d340e01ae29b2c2/README.md) | 3/5 | - |
| [Reversi: materialdokumentation](https://github.com/LegionOrange/Reversi/blob/8546dee9133d78cd20b8b5617d340e01ae29b2c2/docs/material-model.md) | 3/5 | - |
| [Reversi: desktopvy](https://github.com/LegionOrange/Reversi/blob/8546dee9133d78cd20b8b5617d340e01ae29b2c2/preview-chromium-desktop-default.png) | 4/5 | - |
| [Reversi: filtmakro i Chromium](https://github.com/LegionOrange/Reversi/blob/8546dee9133d78cd20b8b5617d340e01ae29b2c2/preview-chromium-desktop-macro.jpg) | 4/5 | - |
| [Reversi: pjäsnärbild i Chromium](https://github.com/LegionOrange/Reversi/blob/8546dee9133d78cd20b8b5617d340e01ae29b2c2/preview-chromium-desktop-disc.jpg) | 4/5 | - |
| [Reversi: porträttvy i WebKit](https://github.com/LegionOrange/Reversi/blob/8546dee9133d78cd20b8b5617d340e01ae29b2c2/preview-webkit-portrait-default.png) | 4/5 | - |
| [Reversi: närbild i Chromium](https://github.com/LegionOrange/Reversi/blob/8546dee9133d78cd20b8b5617d340e01ae29b2c2/preview-chromium-desktop-close.jpg) | 4/5 | - |
| [Reversi: filtmakro i WebKit](https://github.com/LegionOrange/Reversi/blob/8546dee9133d78cd20b8b5617d340e01ae29b2c2/preview-webkit-portrait-macro.jpg) | 4/5 | - |
| [Reversi: pjäsnärbild i WebKit](https://github.com/LegionOrange/Reversi/blob/8546dee9133d78cd20b8b5617d340e01ae29b2c2/preview-webkit-portrait-disc.jpg) | 4/5 | - |
| [Reversi: närbild i WebKit](https://github.com/LegionOrange/Reversi/blob/8546dee9133d78cd20b8b5617d340e01ae29b2c2/preview-webkit-portrait-close.jpg) | 4/5 | - |

“-” betyder att ett siduppdateringsdatum inte kunde verifieras. Granskningsdatum ska inte förväxlas med källans uppdateringsdatum.

Ytterligare förbehåll:

- Agenternas rårapporter är inte källor i tabellen. Endast oberoende granskade påståenden används.
- Officiell dokumentation beskriver funktioner men bevisar inte relativ FPS eller bundle-storlek i Reversi.
- README och materialdokumentation har lägre trovärdighet för de specifika värden som konflikterar med kod och tester.
- En äldre söktext kallade PlayCanvas WebGPU för beta. Den öppnade aktuella Graphics-sidan gör inte det. Rapporten använder den öppnade sidans text.
- Unity-påståenden gäller endast de angivna dokumentationsversionerna.

## Öppna frågor

1. Vilka uppmätta värden för frame-tid (median och p95), draw calls, trianglar, texturminne och laddningstid har spelet på fysiska låg-, mellan- och högpresterande enheter?
2. Vilka acceptansgränser ska gälla för standardvy, närbild, makro och vändningsanimation innan kvalitetslägen fastställs?
3. Fungerar WebGPURenderer med projektets R3F-, Drei-, Environment- och ContactShadows-användning, inklusive asynkron initiering och WebGL 2-fallback?
4. Ger node materials och TSL visuell paritet och mätbar nytta i en liten representativ Reversi-scen?
5. Är de aktuella fiber- och materialvärdena i koden avsedda, eller är de äldre dokumentvärdena den riktiga designbudgeten?
6. Hur ska reduced motion påverka introduktion, vändning, ghost-pjäsens rörelse, hover och kamera?
7. Kan den stora JavaScript-chunken delas eller cachelagras bättre utan att fördröja den första spelbara vyn?
8. När motiverar uppmätta resultat en Babylon.js- eller PlayCanvas-prototyp, trots migreringskostnaden?

## Rekommendationer och nästa steg

1. **Lås baslinjen och städa dokumentationen.** Utgå från commit `8546dee`. Lös fiber- och materialavvikelserna innan nya budgetar kommuniceras. Ändra inte `main` och gör ingen deploy.
2. **Aktivera funktionsparen stegvis.** Börja med material, kamera, ljus och kvalitetssäkring eftersom bildgranskningen pekar dit. Ge varje par samma utgångsbilder och acceptansmall.
3. **Skapa en verklig prestandabaslinje.** Mät kall och varm laddning samt median och p95 för frame-tid på fysiska enheter. Registrera `renderer.info`, minne, texturer, pixelratio och konsolvarningar för samma kameraposer och animationer.
4. **Iterera material och ljus före motorbyte.** Minska filtens repetitiva lågfrekvensmönster, granska fiberlängd och färgspridning, stärk pjäsens läsbara mikrotextur utan överdrivet slitage samt prova ljusvinkel och porträttkomposition. Jämför alltid samma poser.
5. **Inför animations- och tillgänglighetskrav.** Specificera reduced motion, avbrytbara drag och sekvensering. Testa demand-rendering endast med uttrycklig invalidering för kamera och animation.
6. **Kör WebGPU som separat pilot.** Börja med en liten scen med filtplan, en pjäs, miljöljus och en vändning. Isolera först renderern, testa sedan R3F/Drei separat. Porteringsbehov för node materials/TSL, visuell paritet, initiering och WebGL 2-fallback ska dokumenteras.
7. **Gå inte vidare med piloten till produktion utan mätbar nytta.** WebGPU ska endast gå vidare om uppmätta resultat uppfyller fördefinierade krav och visar nytta jämfört med WebGL, utan visuell eller funktionell regression. Babylon.js och PlayCanvas kräver egna likvärdiga prototyper innan de kan rangordnas.
8. **Använd en gemensam grind för release.** Spellogik, CPU, lokal multiplayer och WebRTC P2P ska passera sina regressionstester. Standardbild, närbild samt närbilder av filt och pjäs ska granskas visuellt i Chromium, WebKit och på fysiska målenheter. Dokumentation och uppmätta värden ska vara synkade före sammanslagning. Publicering kräver separat uttryckligt godkännande.
