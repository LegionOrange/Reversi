# Reversi

Fotorealistisk 3D Reversi byggd med React, Three.js, React Three Fiber och Vite.

**Spela:** [https://legionorange.github.io/Reversi/](https://legionorange.github.io/Reversi/)

## Funktioner

- CPU-motståndare med fyra nivåer: Lätt, Normal, Svår och Expert, samt lokalt spel för två personer
- WebRTC peer to peer med manuella inbjudnings- och svarskoder
- Kompakt, lutad 3D-konsol framför brädet med poäng, turstatus, tydliga Ångra/Nytt spel-ikoner samt skärmalignerade menyer för nivå och rumsbelysning
- Fri orbitkamera och spelmeny utanför displayen; toppmenyn dimmas under pågående spel men återställs vid hover, fokus och öppen meny
- Installerbar PWA för hemskärmen med offlinecache och automatisk omladdning när en senare version aktiveras
- Valbart rumstema: procedurell Studio eller Hemma med mjukt fönsterljus, ljust träbord, grovvävd linneduk, böcker, keramikkopp och krukväxter
- Sammanhängande grön filtmatta med enhetliga, ogenomskinliga mörka gridlinjer, fyra platta prickar i exakt samma material och mjuk, nedtonad kantocklusion
- Sömlös 1024 px PBR-filt med basfärgen `#114b2b`, 240 000 korta krusade fibrer, 600 längre fibrer, albedo, höjdderiverade normaler och roughness
- Samma filtmappar på alla LOD-nivåer, med mipmaps och hårdvarans anisotropiska filtrering
- 4×4 chunkade 3D-fiberband med högst 36 864 instanser, sex geometrivarianter, mjuk distans-LOD och frustum culling; översikten har noll fiber-draw calls
- Fysiskt tvåsidiga brickor med fast ljus och mörk sida, 31 punkters formsprutad profil, försänkt formring, rundad kant och mikroskopisk delningslinje
- Riktad vändningsvåg från den lagda brickan med 0,12 s startfördröjning, 0,075 s per draglinjeavstånd och rotationsaxel längs varje vändriktning
- Fyra delade, deterministiskt mikroformade gjutformar och stabil slumpmässig rotation per spelruta
- Varm elfenben och varm svart plast med cirkulära hårfina repor, hanteringsmärken, kantnötning, satinroughness och clearcoat
- Procedurell studiomiljö med Lightformers, varmt huvudljus, kallt kantljus och ACES-tonmappning
- Mörk charcoal-sten, radiell studio-ljuspool och clearcoat på ramens sidor för en mindre platt bakgrund
- En instanserad draw call för brickornas kontaktocklusion samt separat kontaktskugga under ramen
- Three.js LOD för bräde, brickor och markörer samt explicit raycasting för klick och hover

Standardexponeringen är 1,20 för en något ljusare scen. Små porträttskärmar med bildförhållande under 0,85 får en 8 % närmare standardkamera, medan desktop och kvadratiska vyer behåller sina tidigare poser. Introduktion, vändningar, hover och ghost-rörelse är dämpade till långsammare standardvärden. Vid ett nytt drag vänds brickorna som en riktad våg: startfördröjningen är 0,12 s plus 0,075 s multiplicerat med avståndet längs draglinjen från den lagda brickan. Rotationsaxeln följer samma linje, inklusive diagonala vändningar. Vändningen interpoleras som quaternion från brickans synliga orientering, så ett riktningbyte mellan drag inte ger ett orienteringshopp. Ångra, reset och synkronisering utan ökat dragnummer startar utan pulsfördröjning. Safari kan inte markera eller visa textmenyn för spelplanen vid drag och touch; textfält behåller normal markering och kopiering.

## 3D-konsol och CPU-nivåer

De två tidigare poängplattorna är ersatta av en kompakt konsol som är en fysisk del av 3D-scenen framför brädet. Dess linjära mått är 40 % av den tidigare konsolen, alltså 60 % mindre. Ett cirka 25 % kortare stöd håller skärmens mitt på y 0,08, alltså 0,02 enheter ovanför spelplanens yta, och den bortre kanten mot brädet är lyft 12°. Den fysiska grafitramen är rundad, medan knappar och popup på skärmen använder raka, kantiga rektanglar. Mörk skärmyta och CanvasTexture ger ett rent uttryck utan synlig produkttext, scanlines eller glöd. Konsolen följer kamerans perspektiv som en del av bordet. Query-styrda macro- och disc-bilder monterar den inte.

Konsolens klickzoner raycastas mot skärmens UV-koordinater. **Ångra** och **Nytt spel** är mindre ikoner på displayen. Ångra tar ett steg i lokalt läge och två steg mot CPU, och är avstängt i P2P. Kamerans reset och spelmenyn stannar utanför displayen. En diskret HTML-panel finns kvar för tangentbord och skärmläsare och visas endast när den får tangentbordsfokus.

Svårighetsgraden och rumsbelysningen har egna ikoner på skärmen. Deras ogenomskinliga menyer ligger exakt ovanpå samma skärmyta, med endast 0,001 enheters normaloffset mot z-fighting, så att inga kontroller hamnar utanför displayen. Menyerna är ömsesidigt uteslutande och modala: tryck utanför stänger dem inte och lägger inte ett drag bakom dem. De stängs efter val, med **Stäng**, Escape eller de tillgängliga HTML-reglagen. **Lätt** väljer ett slumpmässigt giltigt drag, **Normal** använder positionsvärdering med lätt slumpvariation, **Svår** använder minimax med alfa-beta-beskärning på djup 3 och **Expert** på djup 4. CPU:ns betänketid är oförändrad 700 ms. Nivåvalet är inaktivt i lokalt och P2P-läge.

Ljusstyrkemenyn har fyra tryckvänliga nivåer: **Dämpat** 60 %, **Normal** 100 %, **Ljust** 140 % och **Max** 180 %. Valet skalar rummets direkta ljus och `toneMappingExposure`; konsolens text är `toneMapped={false}` och förblir läsbar. Samma värde kan inspekteras med debug-reglaget och återställs till 100 % efter CI:s ljusa testläge.

Filtens och pjäsernas skala, mappar, ljusrespons och prestandaval beskrivs i [materialmodellen](docs/material-model.md). Filtens genererade bildfiler återskapas och hashverifieras automatiskt före dev, test, build och preview från originalen i `scripts/materials/encoded/`. Stora förlustfria mappar lagras som base64-text i block som sätts ihop före hashverifieringen: den aktuella normalkartan använder sju numrerade block om högst 240 000 binära byte och övriga filer högst 720 000 byte per block. Plastens mikrotexturer genereras deterministiskt lokalt och kräver inga externa bildlänkar.

## Rumstema

Spelmenyn har en sektion för rum. **Studio** är standard och visar den procedurella studiomiljön med radiell ljuspool och charcoal-sten. **Hemma** byter till vardagsrumsmiljön från v4-arbetets inspirationsreferens: ett mjukt, varmt fönsterljus från vänster med kall dagsljusfyllning, ett emissivt fönster som motiverar ljuset i orbitvyer, ett ljust matt träbord, en grovvävd linneduk under brädet samt böcker till vänster, en keramikkopp till höger och krukväxter bakom brädet.

Temat väljs i spelmenyn utanför displayen. Bytet påverkar inte spelregler, giltiga drag, konsolens kontroller, reduced motion eller P2P, och rot-elementet publicerar `data-theme` med `studio` eller `home`. Alla dekorationsytor i hemmascenen är raycast-avstängda så att endast spelplanen och konsolen kan träffas, och trä-, linne- och keramiktexturerna genereras deterministiskt lokalt utan externa bildkällor och frigörs när temat byts. Bytet väcker demand-renderingen med en ny bildruta och stannar därefter i vila. Direktlänken `?theme=home` väljer Hemma vid start, och den dolda tangentbordspanelen har en temaväxel med `aria-pressed`. Hemma är den första A/B-kandidaten från v4-arbetet (docs/agent-team/v4-inspiration.md) och har ännu inte godkänts som ny standard.

## Materialdebugg

Lägg till `?debug=1` i adressen för att visa ett litet inspektionspanel. Reglagen ändrar filtnormaler och sheen, fiberdensitet och LOD-avstånd, plastens roughness, clearcoat och slitage samt scenens exponering, fyllnadsljus och kameraavstånd. Fyllnadsljus och kameraavstånd har standardvärdet 1, vilket motsvarar den aktuella standardscenen och den responsiva standardkameran. Panelen visas bara när query-parametern finns, kan döljas inför bildjämförelse och kräver inget extra GUI-beroende. Resurser som delas mellan material städas separat från resurser som ägs av en enskild materialinstans.

Fiberlagret använder tunna, avsmalnande band i stället för tuber eller shell-fuzz. Endast chunks nära kameran aktiveras och instansantal samt opacitet fasas mjukt. Shell-fuzz och transmissiv SSS är fortfarande bortvalda för mobilversionen; pjäsernas form, mikrotextur och kontaktskugga ger närbilden dess djup.

## Reduced motion

När operativsystemets inställning **Reduced motion** är aktiverad följer scenen `prefers-reduced-motion: reduce`. Introduktion, pulsfördröjning, vändningar och hovermarkörer går direkt till sina funktionella slutlägen, ghost-pjäsen står stilla och kamerans dämpning stängs av. Ändringen kan ske medan appen körs. Spelregler, CPU:ns betänketid, lokal multiplayer och WebRTC P2P påverkas inte. CSS-övergångar i gränssnittet kortas också ned via samma mediafråga.

## Prestandadiagnostik

Lägg till `?perf=1` för en separat mätpanel; den kan kombineras med `?debug=1`. Panelen visar median och nearest-rank p95 för högst 240 rullande R3F-delta samt totalt antal giltiga bildrutor. Den läser även `renderer.info` för draw calls, trianglar, geometrier och texturer samt aktuell pixelratio och buffertstorlek. `renderer.info` avser senast renderade bildruta och delta är inte isolerad GPU-tid.

Mätpanelen uppdateras isolerat och ändrar inte spel- eller Canvas-renderingen. Den inför inga automatiska kvalitetsändringar eller godtyckliga FPS-gränser. Standardläget utan query-parameter aktiverar varken mätare eller panel. Mätaren publicerar även `data-perf-frames` på Canvas så att faktiska renderperioder kan räknas. Mät värdena på fysiska enheter före optimeringsbeslut; CI:s programvarurendering och emulerade mobilprofil är inte en fysisk prestandabaslinje.

Canvas använder `frameloop="demand"`. När kamera, brickor, markörer och konsol står still stoppas både WebGL-renderingen och R3F:s renderloop i stället för att rita samma bild kontinuerligt. Kameraändringar, React-state, CanvasTexture-uppdateringar samt introduktion, vändningar, hover och ghost väcker nya ramar. Ghost får en kort dämpad hover-rörelse när den visas eller byter ruta, men stannar sedan även om pekaren ligger kvar på ett giltigt drag. Animationerna dämpas till ett exakt viloläge med tröskeln 0,0001, och `DemandClock` startar om klockan vid varje ny renderperiod så att idle-tid inte får en rörelse att hoppa direkt till slutläget.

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

## Hemskärm och uppdateringar

Produktionsbygget har ett webbmanifest, 192- och 512 px-ikoner, en maskable-ikon och en versionshashad service worker. Installera via webbläsarens **Installera app** eller **Lägg till på hemskärmen**. På iOS används delningsmenyns **Lägg till på hemskärmen**. Manifest och ikoner genereras eller verifieras före dev, test, build och preview.

Service workern precachar byggets faktiska filer för offlinespel. När appen är synlig kontrolleras en ny version vid start, var 30:e sekund och när synligheten ändras. En uppdatering aktiveras direkt, tar bort den äldre Reversi-cachen och laddar om öppna klienter via `controllerchange`. Första installationen claimar inte klienter och orsakar därför ingen omladdning. Service workern registreras endast i produktionsbygget.

## Visuell verifiering på testgrenen

Workflowen `.github/workflows/photorealism-preview.yml` kör tester och produktionsbuild, startar en loopback-only preview och tar standardbild, närbild, filt-macro och pjäs-macro i både Chromium och WebKit. Den väntar på tre renderade ramar och två animation frames i stället för fasta 20-, 15- och 8-sekunderspauser. Filtmacrot använder `?capture=macro` mot en tom ruta och pjäsmacrot `?capture=disc` mot en brickas framkant. Dessa query-parametrar påverkar inte den vanliga spelkameran och monterar inte 3D-konsolen i materialbilderna. Därefter emuleras reduced motion och `?perf=1` öppnas för strukturerade mätvärden, en DOM-kontroll och en extra skärmbild. Samma körning kräver noll nya WebGL-ramar under ett fast idle-fönster både före och efter ett kameratest, samt minst en ny ram när mushjulet väcker demand-renderingen. En separat omladdning med normal rörelse måste också nå noll ramar efter introduktionen. I Chromium desktop väcks dessutom renderingen av en riktig hover över ett giltigt drag och måste därefter nå noll ramar medan pekaren ligger kvar. Det verifierar renderbeteendet, inte en viss CPU-procent på en fysisk PC. Samma körning öppnar även ljusstyrkemenyn med verkliga projicerade klick, väljer 140 % och återställer 100 %. Fullskärmsbildernas hash och genomsnittliga luma måste visa en verklig ljusändring och återställning. Ett separat prestandafönster kräver också noll nya WebGL-ramar medan ljusstyrkemenyn står öppen och orörd.

Konsolkontrollen öppnar nivåikonen, verifierar den skärmalignerade, ogenomskinliga popupen och väljer **Expert** genom projicerade 3D-klick. Den spelar därefter ett riktigt drag via Canvas och väntar på CPU:s svar. Resultatet ska vara 03/03, aktiv ljus spelare och header-opacity 0,42. **Ångra** måste återställa 02/02 och drag 0. Ett nytt drag följt av **Nytt spel** måste också återställa utgångsläget. CI kontrollerar manifest, ikoner och aktiverad service worker samt sparar `preview-*-console.jpg`, `preview-*-console-difficulty.jpg`, `preview-*-console-brightness.jpg`, `preview-*-console-active.jpg`, ljusstyrkans före/efter-bilder och alla tre CanvasTexture-bilderna. Ljusa pixlar, accentfärg, fullständig opacitet i menyerna och bildskillnad måste finnas i de faktiska skärmområdena, så att en svart eller dold skärm inte kan passera genom enbart DOM-state. Diagnostiken publiceras en gång i slutsteget. Workflowen har ingen GitHub Pages- eller annan deploy-regel.

Fem ytterligare bilder ändrar en variabel i taget via den dolda debugpanelen: filtnormal 0,75, plastroughness 0,38, plastslitage 1,35, fyllnadsljus 1,35 och kameraavstånd 0,90. Det är A/B-kandidater med oförändrad standard, inte uppmätta förbättringar eller nya designbudgetar. Samma pose och webbläsarprofil ska jämföras med motsvarande standardbild innan något värde väljs.

WebKit-körningen använder en mobil iPhone-profil. Den är inte ett test på en fysisk iPhone eller en verifiering av en specifik iOS-version. Prestandavärdena kommer från CI:s programvaru- eller emulerade rendering och är inte en fysisk enhetsmätning. Gröna tester är inte ensamma ett visuellt godkännande, utan de faktiska bilderna ska också granskas.

## Publicering till GitHub Pages

`vite.config.ts` sätter `base` till `/Reversi/`, så att Vite skriver korrekta sökvägar för projektets Pages-adress. Den separata workflowen `.github/workflows/build.yml` återanvänder npm-cachen, installerar utan audit och fund samt genererar texturer och PWA-ikoner en gång. Därefter kör den tester och produktionsbuild utan att upprepa generationsstegen, och publicerar `dist` med GitHub Actions. Deploy körs inte för pull requests. Photorealism-arbetet ska inte pushas till `main` eller den workflowen förrän det uttryckligen godkänts.

Under **Settings → Pages → Build and deployment → Source** måste **GitHub Actions** vara valt. **Deploy from a branch** publicerar källfilerna direkt och kan inte köra det Vite-bygge som React-versionen kräver.

## Tester

```bash
npm test
```

Testerna använder Node 22:s inbyggda TypeScript-stöd. De kontrollerar spellogik och alla fyra CPU-nivåer, 40 fullständiga partier, raycast-mappning, första dragets komponentlivscykel, kamera, LOD, material och skugginställningar. Konsoltesterna kontrollerar 40 % skala, 12° lutning, stöd över spelplanen, huvud- och popup-UV, skärmalignering, ogenomskinliga menyer, ljusstyrkenivåer, state-kopplingar, tangentbordsalternativ och macro-läge. Animationstesterna verifierar den riktade vågfronten, rotationsaxlarna, dämpningen, exakta vilolägen, demand-klockan och reduced motion. PWA-testerna kontrollerar manifest och PNG-ikoner samt simulerar installation, aktivering, cache-städning och client claim för första installation och senare versioner. CI-testerna kontrollerar de borttagna fasta väntorna och deploy-workflowns cache och generationssteg.

Geometritesterna kör den faktiska profil- och LOD-koden, inklusive stängd UV-söm, deterministisk mikroformning, materialgrupper och delade resurser. Filttester verifierar de faktiska PBR-filernas dimensioner, SHA-256-hashar, sömlöshetsmått och texturkonfiguration. Plasttesterna kontrollerar deterministiska mappar, cirkulära repor, kantnötning och disposal. P2P-testerna kör den faktiska signal-kodningen och värdens protokollvalidering samt en komplett simulerad match där båda brädena jämförs efter varje drag. Separata tester verifierar rullande median/p95, query-styrd diagnostik och att dokumentationens värden matchar koden, manifestet och de kodade texturblocken. Webbläsar-CI klickar dessutom på de projicerade 3D-kontrollerna i både Chromium och WebKit.

## Arkiv

Den tidigare statiska PWA-versionen finns bevarad i grenen `archive/pre-react-main`, vid commit [e4f53a2](https://github.com/LegionOrange/Reversi/commit/e4f53a24122eac2d9ab02ab29fa53ccda208a686). Den innehåller bland annat teman, den ursprungliga WebRTC-implementationen, fyra AI-nivåer, lokal poänglista, service worker och den tidigare testsviten.

Arkivet är historiskt referensmaterial. Den aktuella React-versionen har en egen PWA-implementation med versionshantering och automatisk uppdatering.

## Struktur

```text
index.html                         Vite-ingång, manifest och PWA-metadata
src/main.tsx                       React-montering och produktionsbyggets service-worker-registrering
src/pwa.ts                         Uppdateringskontroll och omladdning vid ny version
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
public/manifest.webmanifest        Installerbar webapp och hemskärmsikoner
public/materials/felt/             Statiska filttexturer och verifieringsmanifest
scripts/service-worker.mjs         Versionshashad precache och uppdateringshantering
scripts/generate-pwa-icons.mjs     Deterministisk PNG-generering utan beroenden
scripts/materials/                 Texturgenerator samt textkodade original och decode-steg
docs/material-model.md             Filtens och pjäsernas materialmodell
test/                              Regressionstester för denna version
```