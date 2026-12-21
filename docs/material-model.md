# Materialmodell: filt, plast och ljus

## Visuellt mål och avgränsning

Ytan ska läsas som tät, nålfiltad ull och pjäserna som använda, formsprutade ABS-/thermosetbrickor. Det är en visuell modell, inte en atom- eller fiberfysiksimulering. Spelregler, CPU, lokal multiplayer, WebRTC P2P, gränssnitt och kamerabeteende ska inte påverkas av materialarbetet.

För mobilversionen är 6–8 shell-fuzzlager och transmissiv SSS medvetet bortvalda eftersom de ger stor overdraw och extra renderpassar. Macro-detaljen kommer i stället från en liten, budgeterad samling verkliga fiberband ovanpå den mjuka PBR-basen. Pjäsernas djup kommer från verklig geometri, dielektriska material och kontaktocklusion.

## Filt: från fysisk yta till digitala mappar

Brädet är 8×8 världsenheter. Den sömlösa texturen repeteras 3×3, så en textur täcker 8/3 världsenheter. Om en spelruta motsvarar ungefär 30 mm blir en textur ungefär 80 mm bred och en 1024 px-textur cirka 0,078 mm per pixel. Fiberskalan är en visuell skala som ska överleva minifiering, inte ett mätningsanspråk.

Generatorn arbetar i 2048×2048 och downsamplar till 1024×1024. Den bygger en icke-vävd bädd av:

- 240 000 korta, krusade fibrer i slumpmässiga riktningar
- 600 längre fibrer med låg kontrast
- 700 mycket små fibernepsar
- periodiska brusfält och fiberstämplar som wrap:ar över texturkanterna

Fiberstämplarna är medvetet grunda och till 98 % upphöjda. Djupa mörka stämplar gav en sprucken stenliknande macrobild och används därför inte. Den verkliga fibersilhuetten tillhör det separata LOD-lagret nedan.

Basfärgen är `#114b2b`. Samma höjdmodell används för att härleda normaler med wrap-medvetna derivator. Därför beskriver färg, höjd, normaler och grovhet samma yta i stället för att vara oberoende effekter. Normalkartan sparas som förlustfri WebP eftersom förlustkomprimering gav mätbara artefakter i normaldata.

| Mapp | Fil | Tolkning i Three.js |
| --- | --- | --- |
| Albedo | `felt-albedo.jpg` | sRGB. Låg färgvariation och inga avsiktliga marmorfläckar. |
| Normal | `felt-normal.webp` | Förlustfria linjära normaldata, `NoColorSpace`. Härledd från fiberhöjden. |
| Roughness | `felt-roughness.jpg` | Linjära data, `NoColorSpace`. Medel cirka 230/255, alltså mycket matt. |
| Höjd | `felt-height.png` | Referens och felsökning. Den laddas inte av appen. |

Den aktuella generationen har grön albedo med standardavvikelse cirka 1,19, höjd med standardavvikelse cirka 4,84 och normalernas blåkanal i medel cirka 249,67. Den mjuka basen är avsiktlig: macrofibrerna nedan står för den synliga silhuetten. Värdena är diagnostik, inte ensamma ett visuellt godkännande.

## Filt: material och LOD

`src/visuals/felt.ts` samlar inställningarna för alla LOD-nivåer:

- Normalstyrka 1,8 / 1,35 / 0,7 för hög, medel och låg detaljnivå, multiplicerad med debug-reglaget. Den mjuka höjdmodellen och de LOD-anpassade styrkorna ska begränsa sprick- och sandpappersartefakter i närbild, men effekten kräver fortfarande bildgranskning.
- `metalness = 0`, `roughness = 1` multiplicerat med roughness-mappen och `clearcoat = 0`.
- Dielektrisk spegling med `specularIntensity = 0,18` och `ior = 1,45`.
- Sheen `#52c478`, styrka 1,0 / 0,76 på hög och medel LOD samt `sheenRoughness = 0,65`. Velvet-napped-cloth: mjukare och starkare sammetstyg i släpljus.
- Låg LOD använder `MeshStandardMaterial`; hög och medel använder `MeshPhysicalMaterial` för sheen.
- Samma albedo-, normal- och roughness-mapp på desktop, mobil och alla LOD-nivåer.
- `generateMipmaps = true`, `LinearMipmapLinearFilter` och anisotropi upp till min(16, hårdvarans max) på alla tre mapparna.

Brädets yta är en enda `BoxGeometry(8, 0.12, 8)` på varje LOD-nivå. Gridlinjerna är 18 instanserade plan med bredden 0,020, den enhetliga färgen `#101713`, `transparent = false` och `opacity = 1` på alla LOD-nivåer. De fyra prickarna är platta `CircleGeometry`-instanser med radie 0,058 på exakt samma Y-koordinat som linjerna. Prickarna och linjerna delar samma `MeshBasicMaterial`-instans på varje LOD-nivå, så prickarna är släta med ytan och kan inte kasta plastskuggor. Det ogenomskinliga materialet förhindrar att överlappande transparenta linjer och prickar blir mörkare i korsningarna och att färgen skiljer sig mellan LOD-nivåerna. Ett belyst standardmaterial fick en stark Fresnel-reflex i macro och gjorde markeringen ljus i stället för mörk. En separat procedurell alfamapp dämpar filtens kant mjukt nära ramen. Falloff är breddad till 0,12 och den effektiva maxalpha är cirka 0,074 i stället för 0,31, så att hörnen inte får mörka, onaturliga fläckar. Brickornas separata kontaktskuggor behålls.

## Filt: macrofibrer och dynamisk LOD

`src/visuals/FeltLODSystem.tsx` delar brädet i 4×4 chunks, var och en med 2×2 spelrutor. Varje chunk har 2 304 deterministiskt placerade fiberband, alltså högst 36 864 instanser. Sex delade geometrier med fyra segment ger åtta trianglar per band och högst 294 912 trianglar totalt. Slumpen ger långa strån med sannolikheten 0,002, alltså 0,2 % per instans. `lengthClass` mellan 0,002 och 0,08 ger medellånga strån med sannolikheten 7,8 % per instans, medan resten är korta. Det är sannolikheter, inte garanterat exakta antal i varje chunk. Fibrerna är smalare än i den första feedbackversionen och har kortare långa strån, varierad längd, bredd, böjning och färg för en finare närbild utan breda bladformer. Banden är avsmalnande, lätt böjda och förankrade nära filtytan; de är inte transparenta shell-lager.

I översikten är alla fiber-mesh osynliga och har `count = 0`, så lagret kostar inga fiber-draw calls. Nära kameran fasas chunkarnas instansantal och opacitet mjukt in. `frustumCulled = true` låter Three.js hoppa över chunks utanför kameran. Inga matris- eller vektorobjekt allokeras i renderloopen. Debug-reglagen styr densitet och det avstånd där lagret har fasats ut helt.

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

`src/visuals/SceneSetup.tsx` innehåller en procedurell `Environment` med upplösning 256, `frames = 1` och fyra Lightformers. Inga externa HDRI-länkar behövs. Scenen har dessutom:

- Varm riktningsljuskälla med intensitet 1,85 som huvudljus och en kall spot med intensitet 8 som kant-/fyllljus
- Ambient 0,18 och hemisfär 0,38 multiplicerade med debug-reglagets fyllnadsfaktor, som har standardvärdet 1. Lightformers behåller intensiteterna 3,4 / 4,0 / 2,4 / 1,2 och påverkas inte av fyllnadsreglaget
- `ACESFilmicToneMapping` och standardexponering 1,20 för en något ljusare scen
- `PCFShadowMap`, shadow radius 4, normalBias 0,006 och bias −0,00005
- Shadow map 2048 på smal mobilviewport och 4096 på desktop

Brickornas kontaktocklusion är en radial gradient i en enda `InstancedMesh` med plats för 64 celler. Den ligger precis ovanför filten och uppdateras när brädet ändras. Ramen behåller en separat statisk `ContactShadows`-pass. Depth of field och bloom är inte aktiverade eftersom de skulle minska läsbarheten och kosta mobilprestanda.

## Bakgrund, ram och 3D-konsol

Bakgrunden använder `#0b100f` och fog 32/82. Den procedurella stentexturen har charcoal-bas `#242a28`, 4 200 deterministiska mineralkorn och svala ådror. Bordsskivan har roughness 0,68, clearcoat 0,16 och envMapIntensity 0,65. En 28×22-enheter stor radiell ljuspool ligger strax ovanför bordet men under kontaktskuggan, centrerad något framför brädet. Dess textur och bordets bump map disposas med scenresurserna.

Ramens grafittextur är något ljusare än tidigare. Materialet har roughness 0,48, metalness 0,16, clearcoat 0,32, clearcoat-roughness 0,30 och envMapIntensity 0,90. Det ger kontrollerade kantreflexer utan att göra ramen till blank metall. Detta är en visuell modell som ska bedömas i de faktiska webbläsarbilderna, inte ett påstående om uppmätt fysisk reflektion.

De två separata poängplattorna är borttagna. `TableConsole.tsx` bygger en kompakt fysisk konsol med rundad grafitram, mörk inlågning, ett kortare stöd mot bordet och en lutad skärmmesh framför brädet. Wide-layouten är 2,16 × 1,08 enheter vid z 5,20; porträttlayouten är 3,28 × 1,56 enheter vid z 5,55. Det är 40 % av de tidigare linjära måtten, alltså 60 % mindre. Skärmens mitt ligger på y 0,08 mot spelplanens 0,06; det cirka 25 % kortare stödets geometri följer den nya höjden. Hela konsolen är lutad 12° så att den bortre kanten mot brädet lyfts. Skärmen använder en 1024 × 512 `CanvasTexture` med mörk grafit, neutrala vittoner och accenten `#72c495`, utan synlig produkttext, scanlines, glasreflex eller phosphor-glow. Knapparnas och popupens UI-ramar är raka rektanglar; endast den fysiska konsolramen behåller rundade hörn.

`src/visuals/tableConsole.ts` äger den responsiva fysiska layouten, knapprects, UV-träfftest och världspositioner för diagnostik. Inlågningens höjd är 0,014 och radie 0,0064, så att den rundade geometrin inte växer över skärmplanet. `RaycastController` i `App.tsx` raycastar mot samma synliga skärmmesh som visar texturen. Konsolen följer kamerans perspektiv, zoom och panorering som övriga 3D-objekt. Wide-kamerans mål behåller z 2,55 och porträttmålet z 0,85. Macro-/disc-URL:erna monterar inte konsolen alls.

Konsolen visar poäng, aktiv spelare, status och dragnummer. **Ångra** och **Nytt spel** har tydliga, separata ikoner och text. Svårighetsgrad och rumsbelysning har egna ikoner på skärmen; kameran och spelmenyn stannar utanför displayen. Båda menyerna är ogenomskinliga och delar exakt skärmens bredd, djup och centrum. Deras plan ligger på `CONSOLE_SCREEN_LOCAL_Y + 0,001` med z-offset 0, vilket endast förhindrar z-fighting. Egna `CanvasTexture`- och UV-träffzoner ger fyra val samt en explicit **Stäng**-knapp. Menyerna är ömsesidigt uteslutande och modala: tryck utanför ignoreras och lägger inget drag bakom dem. Ett val, **Stäng**, Escape eller HTML-reglaget stänger menyn. Samma state och callbacks används som i resten av spelet. Ångra är inaktiv utan historik och i P2P, medan nivåvalet är inaktivt utanför CPU-läge. En diskret HTML-panel finns för tangentbord och skärmläsare och expanderas vid `focus-within`.

Ljusstyrkan har nivåerna 0,6, 1,0, 1,4 och 1,8. Den skalar ambient-, hemisfär-, directional- och spotljus samt `gl.toneMappingExposure = visualSettings.exposure * visualSettings.roomBrightness`. Konsolens material behåller `toneMapped={false}` så att texten inte bleks eller mörknar med rummet. Webbläsar-CI klickar på de projicerade huvud- och popupkontrollerna, kontrollerar modal/opacitet, väljer Expert, ändrar ljusstyrkan till 1,4 och återställer 1,0. Fullskärmsbildernas hash och genomsnittliga luma måste ändras och återställas. Körningen spelar även ett riktigt drag, kontrollerar header-dimning, ångra och nytt spel samt sparar konsol-, meny- och ljusstyrkebilderna och alla tre texturerna.

## Debugg och resurslivscykel

`?debug=1` visar reglage för filtnormaler, sheen, fiberdensitet, fiber-LOD, plastroughness, clearcoat, slitage, exponering, fyllnadsljus och kameraavstånd. Fyllnadsljus och kameraavstånd har standardvärdet 1, vilket motsvarar den aktuella standardscenen och den responsiva standardkameran. Panelen kan döljas utan att nollställa experimentvärdena. Ingen `lil-gui`-dependens krävs. Filtmaterial, plastmappar, pjäsmaterial och geometrier har separata cleanup-effekter så att ett debug-reglage inte disposar texturer som fortfarande delas. Brickans fyra fasta material disposas en gång vardera.

Kamerans avståndsreglage skalar standardkamerans position kring ett oförändrat mål och ändrar varken FOV eller zoomgränser. Vid bildförhållande under 0,85 ligger standardkameran 8 % närmare målet för att brädet ska bli större på små porträttskärmar. Desktop, kvadratiska vyer och bredare porträttvyer behåller de tidigare basposerna. De uttryckliga kameralägena `capture=macro` och `capture=disc` går inte genom skalningen. Debug-reglagets standardvärde 1 behåller den nya responsiva standardposen exakt.

## Animation och mätning

`MotionPreference.tsx` delar operativsystemets `prefers-reduced-motion`-värde med samtliga R3F-animationer via en provider inuti Canvas. Reduced motion tar bort introduktionsförlopp, pulsfördröjning, vändningslyft, ghost-rörelse, hover-dämpning och kameradamping utan att ändra spelstate eller P2P-protokollet. De rena funktionerna i `motion.ts` regressionstestas mot den matematiska bildrutesekvensen. Normalläget använder introduktion 0,56 sekunder, flip-dämpning 6,0 för brickor och 5,5 för turmarkören, hover-dämpning 8,0 samt kameradämpning 0,06. Ghost får ett enda hover-impuls med lyft 0,035 och rotation 0,35, därefter dämpas båda med lambda 9,0 till exakt vila. Standardvärdena är långsammare än tidigare men ändrar inte spellogiken.

Varje färgbytt bricka får vid ett ökat dragnummer en starttid på 0,12 s plus 0,075 s gånger avståndet längs draglinjen från `lastMove`. Avståndet är det största av rad- och kolonnavstånden, så ortogonala och diagonala steg bildar samma vågfront. Brickans rotationsaxel beräknas samtidigt från riktningen mellan den lagda pjäsen och brickan. Alla berörda brickor vänds därför π radianer i samma vinkelrelation till draglinjen, och vågen följer den riktning vändningen sker. Målorienteringen byggs med en π-radianers quaternion före den tidigare målorienteringen, medan interpolationen startar från den faktiskt synliga orienteringen. Därför uppstår inget hopp när nästa drag använder en annan axel, inte heller vid avbrutna animationer. Brickan står stilla utan vändningslyft tills vågen når den, varefter den befintliga dämpningen 6,0 används. Ångra, reset och synkronisering utan ökat dragnummer använder noll fördröjning. Reduced motion åsidosätter både väntetiden och lyftet.

`.game-surface` och dess Canvas har `user-select: none`, `-webkit-user-select: none`, `-webkit-touch-callout: none` och transparent tap-highlight för att förhindra Safaris markering av brädet. Canvas har också `touch-action: none` och `-webkit-user-drag: none`. Textfält och redigerbart innehåll behåller uttryckligen textmarkering.

Canvas använder `frameloop="demand"`. React-state, OrbitControls, konsolens texturer och filtets LOD invaliderar renderingen uttryckligen. Brickor, turmarkören, hovermarkörer och ghost-pjäsen fortsätter bara tills dämpningen nått `MOTION_REST_EPSILON = 0.0001` och sina exakta målvärden. Ghost får en ny kort impuls vid hover eller rutbyte, men invaliderar inte kontinuerligt när pekaren står still. `DemandClock.ts` använder R3F:s `addEffect` och `addTail` för att nollställa `Clock.oldTime` när en ny renderperiod börjar. Därför ingår inte idle-tiden i nästa delta och en paus kan inte få dämpningen att hoppa till slutläget.

`?perf=1` aktiverar `PerformanceDiagnostics.tsx`. `performance.ts` behåller högst 240 giltiga R3F-delta i ett fast rullande fält och beräknar median samt nearest-rank p95 först när värdena publiceras. Panelen uppdateras var 500:e ms i egen React-komponent, medan mätaren läser `renderer.info` och buffertdata utan att ändra pixelratio, skuggor eller kvalitetsinställningar. De första tre demand-ramarna publiceras direkt så att reduced motion kan mätas även när loopen därefter stoppas. Canvas-attributet `data-perf-frames` räknar faktiska R3F-ramar för webbläsar-CI. Efter en inställningsperiod mäts ett fast fönster, så att enstaka ramar inte kan döljas genom att flytta mätningens startpunkt. CI kontrollerar noll ramar i både reduced motion och normalt rörelseläge efter introduktionen. Chromium desktop kontrollerar dessutom att hover väcker en ram och att renderingen sedan stoppas medan pekaren ligger kvar på draget. Mätvärdena har inga automatiska gränsvärden och ska inte förväxlas med isolerad GPU-tid, CPU-procent eller fysiska enhetstester.

## Återskapa och granska filt

Generatorn kräver Python med NumPy, SciPy och Pillow:

```bash
python scripts/materials/generate_felt.py
node scripts/materials/encode-textures.mjs
node scripts/materials/decode-textures.mjs
```

Generatorn skriver produktionsfilerna till `public/materials/felt/` och granskningsbilder till `.work/felt-preview/`. De binära filerna är genererade och ignoreras av Git. Deras exakta innehåll lagras som text i `scripts/materials/encoded/`. Normalkartan delas före base64-kodning i numrerade block om högst 240 000 binära byte; den aktuella filen använder sju block, så att den befintliga numrerade källuppsättningen kan ersättas utan obsoleta block. Övriga filer använder högst 720 000 byte per block. Varje textkälla kan därför överföras separat. `decode-textures.mjs` sätter ihop blocken och hashverifierar hela filen automatiskt före dev, test, build och preview. En filt får inte ha både en gammal enskild källa och numrerade block samtidigt.

Manifestet innehåller frön, fiberantal, bildstatistik, sömlöshetsmått och SHA-256-hashar. Tester kontrollerar filintegritet, materialkoppling, geometrins stängda söm, LOD, fiberbudget och resursägande. Det slutliga godkännandet måste göras på standardbild, närbild, filt-macro, pjäs-macro samt 3D-konsol-, meny- och ljusstyrkebilderna före och under pågående spel i både Chromium och WebKit. Filtmacrot använder `?capture=macro` med mål i en tom rutas mitt och en kamera 0,32 / 0,48 enheter ovanför och framför målet vid 30° FOV. Pjäsmacrot använder `?capture=disc` mot den första ljusa brickans framkant med offset 0,12 / 0,24 / 0,40 och 32° FOV. Ingen av query-poserna ändrar den vanliga kamerans `minDistance = 2,8`. WebKit-profilen är inte ett fysiskt iPhone- eller iOS-versionstest. Photorealism-workflowen deployar inte till GitHub Pages.