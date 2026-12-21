# Materialmodell: filt, plast och ljus

## Visuellt mål och avgränsning

Ytan ska återskapa det medskickade exempelts napped cloth: tät biljardgrön filt, korta luddfibrer med en tydlig 45°-riktning, matt dielektrisk yta och mjuk sammetssheen i släpljus. Pjäserna behåller sin använda, formsprutade plast. Det är en visuell modell, inte en atom- eller fiberfysiksimulering. Spelregler, CPU, lokal multiplayer, WebRTC P2P, gränssnitt och kamerabeteende påverkas inte.

Shell-fuzz och transmissiv SSS är fortfarande bortvalda. Standardfilten använder ett enda runtime-genererat canvas-texturpaket. Det tidigare lagret med verkliga fiberband finns kvar för felsökning men är avstängt som standard, så att standardresultatet inte får två konkurrerande fibersystem.

## Filt: napped cloth från exemplet

Brädet är 8×8 världsenheter. Tre canvas i 512×512 pixlar genereras en gång när scenen skapas: albedo, bump och roughness. Texturerna repeteras 8×8, vilket ger samma texturskala som exemplet på brädet. `NAP = Math.PI * 0.25` anger 45° luggriktning.

Texturgeneratorn ritar 12 000 korta fibrer:

- 80 % ligger inom ±0,6 radianer från nap-riktningen, ungefär ±35°.
- 20 % får en helt slumpvis riktning.
- Längden är 1,5–5 canvas-pixlar och varje fiber ritas i både färg- och bump-canvas.
- Färgfibrerna växlar mellan `rgba(45, 145, 75, …)` och `rgba(5, 45, 18, …)`.
- Baspixlarna använder exempellets gröna färgintervall, bump 0–255 och roughness 210–255.

En deterministisk slumpgenerator med frö `20261221` ger samma fördelning och utseende men reproducerbara Chromium- och WebKit-bilder. Ingen slump eller texturgenerering sker i renderloopen.

| Mapp | Källa | Tolkning i Three.js |
| --- | --- | --- |
| Albedo | 512 px canvas | sRGB och basens gröna mikrovariation samt 12 000 färgfibrer. |
| Bump | 512 px canvas | Linjära data, `NoColorSpace`. Samma fiberpositioner som albedo. |
| Roughness | 512 px canvas | Linjära data, `NoColorSpace`. Matt basvariation enligt exemplet. |

## Filt: material och LOD

`src/visuals/felt.ts` samlar inställningarna för alla LOD-nivåer:

- `bumpMap` med `bumpScale = 0,015`, multiplicerad med debug-reglaget.
- `metalness = 0`, `roughness = 1` multiplicerat med roughness-mappen och `clearcoat = 0`.
- `envMapIntensity = 0` på filten. Scenens studioenvironment behålls för brickor och ram men tvättar inte ut exempellets filt- och sheenrespons.
- Sheen `#52c478`, styrka 1,0 / 0,76 på hög och medel LOD samt `sheenRoughness = 0,65`.
- Låg LOD använder `MeshStandardMaterial` utan sheen; hög och medel använder `MeshPhysicalMaterial`.
- Samma albedo-, bump- och roughness-mappar på desktop, mobil och alla LOD-nivåer.
- `generateMipmaps = true`, `LinearMipmapLinearFilter`, repeat 8 och anisotropi upp till min(8, hårdvarans max).

Brädets yta är en enda `BoxGeometry(8, 0.12, 8)` på varje LOD-nivå. Gridlinjerna är 18 instanserade plan med bredden 0,020, den enhetliga färgen `#101713`, `transparent = false` och `opacity = 1` på alla LOD-nivåer. De fyra prickarna är platta `CircleGeometry`-instanser med radie 0,058 på exakt samma Y-koordinat som linjerna. Prickarna och linjerna delar samma `MeshBasicMaterial`-instans på varje LOD-nivå, så prickarna är släta med ytan och kan inte kasta plastskuggor. Det ogenomskinliga materialet förhindrar att överlappande transparenta linjer och prickar blir mörkare i korsningarna och att färgen skiljer sig mellan LOD-nivåerna. En separat procedurell alfamapp dämpar filtens kant mjukt nära ramen. Falloff är breddad till 0,12 och den effektiva maxalpha är cirka 0,074, så att hörnen inte får mörka fläckar. Brickornas separata kontaktskuggor behålls.

## Filt: valfria macrofibrer och dynamisk LOD

`src/visuals/FeltLODSystem.tsx` är det tidigare fiberlagret och är avstängt som standard med `fiberDensity: 0`. Det kan aktiveras tillfälligt via `?debug=1` för jämförelse, men ingår inte i standardresultatet från napped cloth-exemplet.

När lagret aktiveras delas brädet i 4×4 chunks, var och en med 2×2 spelrutor. Varje chunk har 2 304 deterministiskt placerade fiberband, alltså högst 36 864 instanser. Sex delade geometrier med fyra segment ger åtta trianglar per band och högst 294 912 trianglar totalt. Slumpen ger långa strån med sannolikheten 0,002, alltså 0,2 % per instans. `lengthClass` mellan 0,002 och 0,08 ger medellånga strån med sannolikheten 7,8 % per instans, medan resten är korta. Banden är avsmalnande, lätt böjda och förankrade nära filtytan.

I översikten är alla fiber-mesh osynliga och har `count = 0`. Nära kameran fasas chunkarnas instansantal och opacitet mjukt in när debug-lagret är aktiverat. `frustumCulled = true` låter Three.js hoppa över chunks utanför kameran. Inga matris- eller vektorobjekt allokeras i renderloopen.

## Pjäser: formsprutad geometri

`src/visuals/pieces.ts` bygger en sluten lathe-profil med 31 punkter och 30 segment:

- Radie 0,382 och halv höjd 0,046 världsenheter. Delningslinjen höjer ekvatorn endast 0,001 enhet över den omgivande profilen.
- Försänkt center på 0,0405, en dämpad formring med dal på 0,0394 och upphöjd ring på 0,046. Den mindre höjdskillnaden tar bort de hårda koncentriska ringarna utan att ta bort den formsprutade profilen.
- Rundad ytterkant och en svagt upphöjd delningslinje vid ekvatorn. Brickan vilar 0,003 världsenheter ovanför filten, med kontaktocklusion som visuellt pressar den mot ytan.
- Radiella LOD-segment 96 / 48 / 24, alltså 5 760 / 2 880 / 1 440 trianglar per bricka.
- Ett fullt bräde med 64 brickor blir 368 640 trianglar på hög, 184 320 på medel och 92 160 på låg LOD.

Fyra delade geometrivarianter har deterministisk mikroformning. Den uppmätta maximala förskjutningen i testet är cirka 0,00075 världsenheter, ungefär 0,023 mm om en ruta är 30 mm. Formningen är periodisk runt omkretsen så att UV-sömmen förblir stängd. Varje cell får variant via `index % 4` och en stabil hash-baserad Y-rotation. Inga geometrier skapas om vid varje flip.

Lathe-geometrins V-koordinat räknas om från profilens verkliga båglängd i stället för punktindex. Den stora centerytan får därmed tillräckligt med texlar för plastens mikro-slitage. Efter mikroformningen medelvärdesbildas de duplicerade söm- och axelnormalerna, så att en synlig vertikal söm eller skuggartefakt inte uppstår vid macro-avstånd.

Materialgrupperna är ordnade för mörkt ansikte, mörk kant, ljus kant och ljust ansikte. Alla fyra material är fasta i geometrin: en vändning avslöjar den motsatta sidan utan att brickan eller kanten byter färg mitt i animationen. Samma LOD-objekt och samma materialuppsättning återanvänds under hela animationen.

## Pjäser: plast och mikro-slitage

`src/visuals/plastic.ts` skapar deterministiska albedo-, bump- och roughness-mappar utan externa bilder. Brickorna använder 512 px-mappar och små props 256 px. Modellens slitage består av:

- 34 smala, lätt vågiga hårstrån i lathe-UV, som blir cirkulära repor på brickans ansikte
- 18 korta nötningar nära ekvatorn
- Fem mjuka hanteringsmärken som främst påverkar roughness
- Fin orange-peel- och pit-struktur i höjd och grovhet

Standardfärgerna är varm elfenben `#ebe7de` och varm svart `#16171a`, inte helt vit och helt svart. Materialet har `metalness = 0`, `ior = 1,46`, roughness 0,30 multiplicerad med roughness-mappen, clearcoat 0,50 och clearcoat-roughness 0,24. Samma slitagemapp styr även clearcoat-roughness. Den svarta plasten får 1,15× miljörespons så att studioreflexerna förblir läsbara i de mörka ytorna. Kanten är 0,02 mattare och har 85 % av ansiktets clearcoat; delningslinjen är medvetet subtil.

Transmission, thickness och attenuation är avstängda. Det håller brickorna opaka och undviker ett extra transmissivt renderpass på mobil. En mycket svag varm emissive-terme på elfenbenssidan förhindrar att skuggade ytor blir helt döda, men ersätter inte ljus eller SSS.

## Studio, skuggor och kontakt

`src/visuals/SceneSetup.tsx` behåller en procedurell `Environment` med upplösning 256, `frames = 1` och fyra Lightformers för brickornas och ramens reflexer. Filten har `envMapIntensity = 0` och följer i stället exemplets direkta ljus:

- Ambient 0,35 och ett milt grönt fyllnadsljus med intensitet 0,35 från `[-3, 2, 3]`, färg `#cfe8d4`.
- Varmt släpljus med intensitet 18 från `[2, 5, -2]`, färg `#fff8e7`, vinkel π/4 och penumbra 0,4. Spotljuset kastar skuggor och lyfter fram fibrerna och sheen-effekten.
- `ACESFilmicToneMapping` och standardexponering 1,10.
- `PCFShadowMap`, shadow radius 4, normalBias 0,006 och bias −0,00005.
- Shadow map 2048 på smal mobilviewport och 4096 på desktop.

Brickornas kontaktocklusion är en radial gradient i en enda `InstancedMesh` med plats för 64 celler. Den ligger precis ovanför filten och uppdateras när brädet ändras. Ramen behåller en separat statisk `ContactShadows`-pass. Depth of field och bloom är inte aktiverade.

## Bakgrund, ram och 3D-konsol

Bakgrunden använder `#0b100f` och fog 32/82. Den procedurella stentexturen har charcoal-bas `#242a28`, 4 200 deterministiska mineralkorn och svala ådror. Bordsskivan har roughness 0,68, clearcoat 0,16 och envMapIntensity 0,65. En 28×22-enheter stor radiell ljuspool ligger strax ovanför bordet men under kontaktskuggan, centrerad något framför brädet. Dess textur och bordets bump map disposas med scenresurserna.

Ramens grafittextur är något ljusare än tidigare. Materialet har roughness 0,48, metalness 0,16, clearcoat 0,32, clearcoat-roughness 0,30 och envMapIntensity 0,90. Det ger kontrollerade kantreflexer utan att göra ramen till blank metall. Detta är en visuell modell som ska bedömas i de faktiska webbläsarbilderna, inte ett påstående om uppmätt fysisk reflektion.

De två separata poängplattorna är borttagna. `TableConsole.tsx` bygger en kompakt fysisk konsol med rundad grafitram, mörk inlågning, ett kortare stöd mot bordet och en lutad skärmmesh framför brädet. Wide-layouten är 2,16 × 1,08 enheter vid z 5,20; porträttlayouten är 3,28 × 1,56 enheter vid z 5,55. Det är 40 % av de tidigare linjära måtten, alltså 60 % mindre. Skärmens mitt ligger på y 0,08 mot spelplanens 0,06; det cirka 25 % kortare stödets geometri följer den nya höjden. Hela konsolen är lutad 12° så att den bortre kanten mot brädet lyfts. Skärmen använder en 1024 × 512 `CanvasTexture` med mörk grafit, neutrala vittoner och accenten `#72c495`, utan synlig produkttext, scanlines, glasreflex eller phosphor-glow. Knapparnas och popupens UI-ramar är raka rektanglar; endast den fysiska konsolramen behåller rundade hörn.

`src/visuals/tableConsole.ts` äger den responsiva fysiska layouten, knapprects, UV-träfftest och världspositioner för diagnostik. Inlågningens höjd är 0,014 och radie 0,0064, så att den rundade geometrin inte växer över skärmplanet. `RaycastController` i `App.tsx` raycastar mot samma synliga skärmmesh som visar texturen. Konsolen följer kamerans perspektiv, zoom och panorering som övriga 3D-objekt. Wide-kamerans mål behåller z 2,55 och porträttmålet z 0,85. Macro-/disc-URL:erna monterar inte konsolen alls.

Konsolen visar poäng, aktiv spelare, status och dragnummer. **Ångra** och **Nytt spel** har tydliga, separata ikoner och text. Svårighetsgrad och rumsbelysning har egna ikoner på skärmen; kameran och spelmenyn stannar utanför displayen. Båda menyerna är ogenomskinliga och delar exakt skärmens bredd, djup och centrum. Deras plan ligger på `CONSOLE_SCREEN_LOCAL_Y + 0,001` med z-offset 0, vilket endast förhindrar z-fighting. Egna `CanvasTexture`- och UV-träffzoner ger fyra val samt en explicit **Stäng**-knapp. Menyerna är ömsesidigt uteslutande och modala: tryck utanför ignoreras och lägger inget drag bakom dem. Ett val, **Stäng**, Escape eller HTML-reglaget stänger menyn. Samma state och callbacks används som i resten av spelet. Ångra är inaktiv utan historik och i P2P, medan nivåvalet är inaktivt utanför CPU-läge. En diskret HTML-panel finns för tangentbord och skärmläsare och expanderas vid `focus-within`.

Ljusstyrkan har nivåerna 0,6, 1,0, 1,4 och 1,8. Den skalar ambient-, directional- och spotljus samt `gl.toneMappingExposure = visualSettings.exposure * visualSettings.roomBrightness`. Konsolens material behåller `toneMapped={false}` så att texten inte bleks eller mörknar med rummet. Webbläsar-CI klickar på de projicerade huvud- och popupkontrollerna, kontrollerar modal/opacitet, väljer Expert, ändrar ljusstyrkan till 1,4 och återställer 1,0. Fullskärmsbildernas hash och genomsnittliga luma måste ändras och återställas. Körningen spelar även ett riktigt drag, kontrollerar header-dimning, ångra och nytt spel samt sparar konsol-, meny- och ljusstyrkebilderna och alla tre texturerna.

## Debugg och resurslivscykel

`?debug=1` visar reglage för filt-bump, sheen, valfri fiberdensitet och fiber-LOD, plastroughness, clearcoat, slitage, exponering, fyllnadsljus och kameraavstånd. De extra fiberbanden är avstängda som standard. Fyllnadsljus och kameraavstånd har standardvärdet 1. Panelen kan döljas utan att nollställa experimentvärdena. Ingen `lil-gui`-dependens krävs. Filtmaterial, plastmappar, pjäsmaterial och geometrier har separata cleanup-effekter så att ett debug-reglage inte disposar texturer som fortfarande delas.

Kamerans avståndsreglage skalar standardkamerans position kring ett oförändrat mål och ändrar varken FOV eller zoomgränser. Vid bildförhållande under 0,85 ligger standardkameran 8 % närmare målet. Desktop, kvadratiska vyer och bredare porträttvyer behåller basposerna. De uttryckliga kameralägena `capture=macro` och `capture=disc` går inte genom skalningen.

## Animation och mätning

`MotionPreference.tsx` delar operativsystemets `prefers-reduced-motion`-värde med samtliga R3F-animationer via en provider inuti Canvas. Reduced motion tar bort introduktionsförlopp, pulsfördröjning, vändningslyft, ghost-rörelse, hover-dämpning och kameradamping utan att ändra spelstate eller P2P-protokollet. De rena funktionerna i `motion.ts` regressionstestas mot den matematiska bildrutesekvensen. Normalläget använder introduktion 0,56 sekunder, flip-dämpning 6,0 för brickor och 5,5 för turmarkören, hover-dämpning 8,0 samt kameradämpning 0,06. Ghost får ett enda hover-impuls med lyft 0,035 och rotation 0,35, därefter dämpas båda med lambda 9,0 till exakt vila. Standardvärdena är långsammare än tidigare men ändrar inte spellogiken.

Varje färgbytt bricka får vid ett ökat dragnummer en starttid på 0,12 s plus 0,075 s gånger avståndet längs draglinjen från `lastMove`. Avståndet är det största av rad- och kolonnavstånden, så ortogonala och diagonala steg bildar samma vågfront. Brickans rotationsaxel beräknas samtidigt från riktningen mellan den lagda pjäsen och brickan. Alla berörda brickor vänds därför π radianer i samma vinkelrelation till draglinjen, och vågen följer den riktning vändningen sker. Målorienteringen byggs med en π-radianers quaternion före den tidigare målorienteringen, medan interpolationen startar från den faktiskt synliga orienteringen. Därför uppstår inget hopp när nästa drag använder en annan axel, inte heller vid avbrutna animationer. Brickan står stilla utan vändningslyft tills vågen når den, varefter den befintliga dämpningen 6,0 används. Ångra, reset och synkronisering utan ökat dragnummer använder noll fördröjning. Reduced motion åsidosätter både väntetiden och lyftet.

`.game-surface` och dess Canvas har `user-select: none`, `-webkit-user-select: none`, `-webkit-touch-callout: none` och transparent tap-highlight för att förhindra Safaris markering av brädet. Canvas har också `touch-action: none` och `-webkit-user-drag: none`. Textfält och redigerbart innehåll behåller uttryckligen textmarkering.

Canvas använder `frameloop="demand"`. React-state, OrbitControls, konsolens texturer och filtets LOD invaliderar renderingen uttryckligen. Brickor, turmarkören, hovermarkörer och ghost-pjäsen fortsätter bara tills dämpningen nått `MOTION_REST_EPSILON = 0.0001` och sina exakta målvärden. Ghost får en ny kort impuls vid hover eller rutbyte, men invaliderar inte kontinuerligt när pekaren står still. `DemandClock.ts` använder R3F:s `addEffect` och `addTail` för att nollställa `Clock.oldTime` när en ny renderperiod börjar. Därför ingår inte idle-tiden i nästa delta och en paus kan inte få dämpningen att hoppa till slutläget.

`?perf=1` aktiverar `PerformanceDiagnostics.tsx`. `performance.ts` behåller högst 240 giltiga R3F-delta i ett fast rullande fält och beräknar median samt nearest-rank p95 först när värdena publiceras. Panelen uppdateras var 500:e ms i egen React-komponent, medan mätaren läser `renderer.info` och buffertdata utan att ändra pixelratio, skuggor eller kvalitetsinställningar. De första tre demand-ramarna publiceras direkt så att reduced motion kan mätas även när loopen därefter stoppas. Canvas-attributet `data-perf-frames` räknar faktiska R3F-ramar för webbläsar-CI. Efter en inställningsperiod mäts ett fast fönster, så att enstaka ramar inte kan döljas genom att flytta mätningens startpunkt. CI kontrollerar noll ramar i både reduced motion och normalt rörelseläge efter introduktionen. Chromium desktop kontrollerar dessutom att hover väcker en ram och att renderingen sedan stoppas medan pekaren ligger kvar på draget. Mätvärdena har inga automatiska gränsvärden och ska inte förväxlas med isolerad GPU-tid, CPU-procent eller fysiska enhetstester.

## Återskapa och granska napped cloth

Den aktuella filten kräver inga Python-paket eller externa bildfiler. `createFeltTextures()` ritar de tre canvas-texturerna lokalt en gång med ett fast frö, och scene cleanup disposar dem med övriga filtresurser. Testerna kör den faktiska generatorn med en canvas-attrapp och kontrollerar 12 000 fibrer, fiberlängder, 45°-fördelningen, determinism, färgrymder, repeat, bump och sheen.

**Arkiverade texturfiler:** `scripts/materials/generate_felt.py`, `public/materials/felt/` och `scripts/materials/encoded/` tillhör den tidigare PBR-modellen med 1024 px-mappar och normalkarta. De används inte av den nya filten och finns kvar som historiskt referensmaterial. Appen laddar inte längre `felt-normal.webp` eller de andra arkiverade filtmapparna.

Det slutliga godkännandet ska göras på standardbild, närbild, filt-macro, pjäs-macro samt 3D-konsol-, meny- och ljusstyrkebilderna i både Chromium och WebKit. Filtmacrot använder `?capture=macro` och pjäsmacrot `?capture=disc`. WebKit-profilen är inte ett fysiskt iPhone- eller iOS-versionstest. Photorealism-workflowen deployar inte till GitHub Pages.
