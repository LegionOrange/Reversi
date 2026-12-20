# Reversi

Fotorealistisk 3D Reversi byggd med React, Three.js, React Three Fiber och Vite.

**Spela:** [https://legionorange.github.io/Reversi/](https://legionorange.github.io/Reversi/)

## Funktioner

- CPU-motståndare med fyra nivåer: Lätt, Normal, Svår och Expert, samt lokalt spel för två personer
- WebRTC peer to peer med manuella inbjudnings- och svarskoder
- Ren 3D-konsol på bordet framför brädet med poäng, turstatus, ångra och fungerande nivåval
- Nytt spel och fri orbitkamera; toppmenyn dimmas under pågående spel men återställs vid hover, fokus och öppen meny
- Sammanhängande grön filtmatta med tunna, mörkgröna gridlinjer, fyra platta prickar i exakt samma material och kantocklusion
- Sömlös 1024 px PBR-filt med basfärgen `#114b2b`, 240 000 korta krusade fibrer, 600 längre fibrer, albedo, höjdderiverade normaler och roughness
- Samma filtmappar på alla LOD-nivåer, med mipmaps och hårdvarans anisotropiska filtrering
- 4×4 chunkade 3D-fiberband med högst 32 768 instanser, mjuk distans-LOD och frustum culling; översikten har noll fiber-draw calls
- Fysiskt tvåsidiga brickor med fast ljus och mörk sida, 31 punkters formsprutad profil, försänkt formring, rundad kant och mikroskopisk delningslinje
- Radiell vändningspuls från den lagda brickan med 0,12 s startfördröjning och 0,075 s per rutavstånd
- Fyra delade, deterministiskt mikroformade gjutformar och stabil slumpmässig rotation per spelruta
- Varm elfenben och varm svart plast med cirkulära hårfina repor, hanteringsmärken, kantnötning, satinroughness och clearcoat
- Procedurell studiomiljö med Lightformers, varmt huvudljus, kallt kantljus och ACES-tonmappning
- Mörk charcoal-sten, radiell studio-ljuspool och clearcoat på ramens sidor för en mindre platt bakgrund
- En instanserad draw call för brickornas kontaktocklusion samt separat kontaktskugga under ramen
- Three.js LOD för bräde, brickor och markörer samt explicit raycasting för klick och hover

Standardexponeringen är 1,20 för en något ljusare scen. Små porträttskärmar med bildförhållande under 0,85 får en 8 % närmare standardkamera, medan desktop och kvadratiska vyer behåller sina tidigare poser. Introduktion, vändningar, hover och ghost-rörelse är dämpade till långsammare standardvärden. Vid ett nytt drag vänds brickorna som en radiell puls: startfördröjningen är 0,12 s plus 0,075 s multiplicerat med det euklidiska rutavståndet från den lagda brickan. Ångra, reset och synkronisering utan ökat dragnummer startar utan pulsfördröjning. Safari kan inte markera eller visa textmenyn för spelplanen vid drag och touch; textfält behåller normal markering och kopiering.

## 3D-konsol och CPU-nivåer

De två tidigare poängplattorna är ersatta av en centrerad konsol som är en fysisk del av 3D-scenen och ligger på bordet framför brädet. En rundad grafitram, en mörk skärmyta och en CanvasTexture ger ett rent uttryck utan synlig produkttext, scanlines eller glöd. Konsolen visar aktuella poäng, aktiv spelare, status, dragnummer, **Ångra** och fyra nivåval. Den följer kamerans perspektiv och kan därför zoomas och panoreras som en del av bordet. Query-styrda macro- och disc-bilder monterar inte konsolen, så materialgranskningen förblir ostörd.

Konsolens klickzoner raycastas mot skärmens UV-koordinater. Samma spelstate och callbacks används som tidigare. **Ångra** tar ett steg i lokalt läge och två steg mot CPU, och är avstängt i P2P. En diskret HTML-panel finns kvar för tangentbord och skärmläsare och visas endast när den får tangentbordsfokus.

Nivåerna väljs direkt på konsolen. **Lätt** väljer ett slumpmässigt giltigt drag, **Normal** använder positionsvärdering med lätt slumpvariation, **Svår** använder minimax med alfa-beta-beskärning på djup 3 och **Expert** på djup 4. CPU:ns betänketid är oförändrad. Nivåknapparna är inaktiva i lokalt och P2P-läge. Toppmenyns gamla ångra- och nivåkontroller är borttagna; menyn förklarar var nivån väljs.

Filtens och pjäsernas skala, mappar, ljusrespons och prestandaval beskrivs i [materialmodellen](docs/material-model.md). Filtens genererade bildfiler återskapas och hashverifieras automatiskt före dev, test, build och preview från originalen i `scripts/materials/encoded/`. Stora förlustfria mappar lagras som base64-text i block som sätts ihop före hashverifieringen: den aktuella normalkartan använder sju numrerade block om högst 240 000 binära byte och övriga filer högst 720 000 byte per block. Plastens mikrotexturer genereras deterministiskt lokalt och kräver inga externa bildlänkar.

## Materialdebugg

Lägg till `?debug=1` i adressen för att visa ett litet inspektionspanel. Reglagen ändrar filtnormaler och sheen, fiberdensitet och LOD-avstånd, plastens roughness, clearcoat och slitage samt scenens exponering, fyllnadsljus och kameraavstånd. Fyllnadsljus och kameraavstånd har standardvärdet 1, vilket motsvarar den aktuella standardscenen och den responsiva standardkameran. Panelen visas bara när query-parametern finns, kan döljas inför bildjämförelse och kräver inget extra GUI-beroende. Resurser som delas mellan material städas separat från resurser som ägs av en enskild materialinstans.

Fiberlagret använder tunna, avsmalnande band i stället för tuber eller shell-fuzz. Endast chunks nära kameran aktiveras och instansantal samt opacitet fasas mjukt. Shell-fuzz och transmissiv SSS är fortfarande bortvalda för mobilversionen; pjäsernas form, mikrotextur och kontaktskugga ger närbilden dess djup.

## Reduced motion

När operativsystemets inställning **Reduced motion** är aktiverad följer scenen `prefers-reduced-motion: reduce`. Introduktion, pulsfördröjning, vändningar och hovermarkörer går direkt till sina funktionella slutlägen, ghost-pjäsen står stilla och kamerans dämpning stängs av. Ändringen kan ske medan appen körs. Spelregler, CPU:ns betänketid, lokal multiplayer och WebRTC P2P påverkas inte. CSS-övergångar i gränssnittet kortas också ned via samma mediafråga.

## Prestandadiagnostik

Lägg till `?perf=1` för en separat mätpanel; den kan kombineras med `?debug=1`. Panelen visar median och nearest-rank p95 för högst 240 rullande R3F-delta samt totalt antal giltiga bildrutor. Den läser även `renderer.info` för draw calls, trianglar, geometrier och texturer samt aktuell pixelratio och buffertstorlek. `renderer.info` avser senast renderade bildruta och delta är inte isolerad GPU-tid.

Mätpanelen uppdateras isolerat och ändrar inte spel- eller Canvas-renderingen. Den inför inga automatiska kvalitetsändringar eller godtyckliga FPS-gränser. Standardläget utan query-parameter aktiverar varken mätare eller panel. Demand-rendering är inte aktiverat. Mät värdena på fysiska enheter före optimeringsbeslut; CI:s programvarurendering och emulerade mobilprofil är inte en fysisk prestandabaslinje.

## Peer to peer

1. Öppna **Spelmeny → P2P** i båda webbläsarna.
2. Värden väljer **Bli värd → Skapa inbjudningskod** och skickar koden till gästen.
3. Gästen väljer **Anslut som gäst**, klistrar in inbjudan och skickar tillbaka svarskoden.
4. Värden klistrar in svarskoden och väljer **Anslut med svarskoden**.

Värden spelar ljusa brickor och är auktoritativ för spelet. Gästen spelar mörka brickor. Drag valideras mot värdens bräde och dragnummer, varefter ett kompakt speltillstånd synkas till gästen. Nytt spel synkas åt båda håll. Ångra är avstängt i P2P-läget.

Handskakningen är manuell och kräver ingen signaleringsserver. Google STUN används för att upptäcka nätverksadresser. Speltrafiken går sedan direkt och krypterat mellan webbläsarna via WebRTC. Vissa brandväggar och NAT-typer kan inte ansluta utan en TURN-relätjänst, som inte ingår. Delade koder innehåller tillfälliga nätverksuppgifter och ska bara skickas till den avsedda motspelaren.

## Köra lokalt

Använd Node 22.12 eller senare.

```bash
npm install
npm run dev
```

Skapa och förhandsgranska en produktionsbuild:

```bash
npm run build
npm run preview
```

## Visuell verifiering på testgrenen

Workflowen `.github/workflows/photorealism-preview.yml` kör tester och produktionsbuild, startar en loopback-only preview och tar standardbild, närbild, filt-macro och pjäs-macro i både Chromium och WebKit. Filtmacrot använder `?capture=macro` mot en tom ruta och pjäsmacrot `?capture=disc` mot en brickas framkant. Dessa query-parametrar påverkar inte den vanliga spelkameran och monterar inte 3D-konsolen i materialbilderna. Därefter emuleras reduced motion och `?perf=1` öppnas för strukturerade mätvärden, en DOM-kontroll och en extra skärmbild. En separat konsolkontroll verifierar 02/02, fyra nivåknappar och inaktiv ångra före första draget. CI klickar på den projicerade 3D-knappen **Expert**, kontrollerar spelets state och den dolda panelens `aria-pressed`, spelar därefter ett riktigt drag via Canvas och väntar på CPU:s svar. Resultatet ska vara 03/03, dragnummer 2, aktiv ljus spelare och header-opacity 0,42. **Ångra** klickas sedan på den projicerade 3D-knappen och måste återställa 02/02, drag 0 och odimmad header. Bilderna `preview-*-console.jpg` och `preview-*-console-active.jpg` samt all diagnostik commitas tillbaka till testgrenen för granskning. CI sparar även den ritade `preview-*-console-texture.png` och mäter ljusa pixlar och accentfärg i det faktiska skärmområdet. Området måste ändras efter draget, så att en svart eller dold skärm inte kan passera enbart genom DOM-state och osynliga klickzoner. Workflowen har ingen GitHub Pages- eller annan deploy-regel.

Fem ytterligare bilder ändrar en variabel i taget via den dolda debugpanelen: filtnormal 0,75, plastroughness 0,38, plastslitage 1,35, fyllnadsljus 1,35 och kameraavstånd 0,90. Det är A/B-kandidater med oförändrad standard, inte uppmätta förbättringar eller nya designbudgetar. Samma pose och webbläsarprofil ska jämföras med motsvarande standardbild innan något värde väljs.

WebKit-körningen använder en mobil iPhone-profil. Den är inte ett test på en fysisk iPhone eller en verifiering av en specifik iOS-version. Prestandavärdena kommer från CI:s programvaru- eller emulerade rendering och är inte en fysisk enhetsmätning. Gröna tester är inte ensamma ett visuellt godkännande, utan de faktiska bilderna ska också granskas.

## Publicering till GitHub Pages

`vite.config.ts` sätter `base` till `/Reversi/`, så att Vite skriver korrekta sökvägar för projektets Pages-adress. Den separata workflowen `.github/workflows/build.yml` kör tester, skapar produktionsbygget i `dist` och publicerar därefter resultatet med GitHub Actions. Deploy körs inte för pull requests. Photorealism-arbetet ska inte pushas till `main` eller den workflowen förrän det uttryckligen godkänts.

Under **Settings → Pages → Build and deployment → Source** måste **GitHub Actions** vara valt. **Deploy from a branch** publicerar källfilerna direkt och kan inte köra det Vite-bygge som React-versionen kräver.

## Tester

```bash
npm test
```

Testerna använder Node 22:s inbyggda TypeScript-stöd. De kontrollerar spellogik och alla fyra CPU-nivåer, 40 fullständiga partier, raycast-mappning, första dragets komponentlivscykel, kamera, LOD, material och skugginställningar. Konsoltesterna kontrollerar den fysiska 3D-placeringen, UV-zonernas mappning, rena CanvasTexture-design, riktiga state-kopplingar, tangentbordsalternativet, header-dimning samt bakgrundens material. CI klickar dessutom på de projicerade 3D-knapparna, spelar ett drag, kontrollerar dimningen och ångrar via konsolen i båda webbläsarprofilerna. Geometritesterna kör den faktiska profil- och LOD-koden, inklusive stängd UV-söm, deterministisk mikroformning, materialgrupper och delade resurser. Filttester verifierar de faktiska PBR-filernas dimensioner, SHA-256-hashar, sömlöshetsmått och texturkonfiguration. Plasttesterna kontrollerar deterministiska mappar, cirkulära repor, kantnötning och disposal. P2P-testerna kör den faktiska signal-kodningen och värdens protokollvalidering samt en komplett simulerad match där båda brädena jämförs efter varje drag. Animationstesterna kontrollerar dämpningens och vändningskurvans matematiska bildrutesekvens, de långsammare standardvärdena, pulsens avståndsberoende starttider och reduced motion. Separata tester verifierar rullande median/p95, query-styrd diagnostik och att dokumentationens värden matchar koden, manifestet och de kodade texturblocken.

## Arkiv

Den tidigare statiska PWA-versionen finns bevarad i grenen `archive/pre-react-main`, vid commit [e4f53a2](https://github.com/LegionOrange/Reversi/commit/e4f53a24122eac2d9ab02ab29fa53ccda208a686). Den innehåller bland annat teman, den ursprungliga WebRTC-implementationen, fyra AI-nivåer, lokal poänglista, service worker och den tidigare testsviten.

Den nya React-versionen på `main` har fyra CPU-nivåer, lokalt två spelarläge och en ny WebRTC P2P-implementation. Övriga funktioner från den tidigare PWA-versionen finns kvar i arkivet men inte i den nya React-versionen.

## Struktur

```text
index.html                         Vite-ingång och sidmetadata
src/main.tsx                       React-montering
src/App.tsx                        Spel, 3D-scen och gränssnitt
src/TableConsole.tsx              Fysisk 3D-konsol, CanvasTexture och projicerade kontroller
src/gameTypes.ts                  Delade spelar-, läges- och nivåtyper
src/visuals/felt.ts                Filtens texturkonfiguration och PBR-material
src/visuals/FeltLODSystem.tsx      Chunkade macrofibrer och dynamisk LOD
src/visuals/plastic.ts             Deterministiska plast- och slitagemappar
src/visuals/pieces.ts              Gjutprofiler, varianter, material och LOD
src/visuals/SceneSetup.tsx         Studioljus, kant-AO och kontaktocklusion
src/visuals/MaterialDebugPanel.tsx Query-styrd materialdebugg
src/visuals/MotionPreference.tsx   Delad reduced-motion-inställning för R3F
src/visuals/motion.ts              Testbara animations- och dämpningsfunktioner
src/visuals/tableConsole.ts        Konsollayout, UV-zoner och delade konsoltillstånd
src/visuals/PerformanceDiagnostics.tsx Opt-in mätare och isolerad mätpanel
src/visuals/performance.ts         Rullande frame-tidsstatistik
src/styles.css                     Tailwind och globala stilar
public/materials/felt/             Statiska filttexturer och verifieringsmanifest
scripts/materials/                 Texturgenerator samt textkodade original och decode-steg
docs/material-model.md             Filtens och pjäsernas materialmodell
test/                              Regressionstester för denna version
```