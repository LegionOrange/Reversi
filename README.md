# Reversi

Fotorealistisk 3D Reversi byggd med React, Three.js, React Three Fiber och Vite.

**Spela:** [https://legionorange.github.io/Reversi/](https://legionorange.github.io/Reversi/)

## Funktioner

- CPU-motståndare med tre nivåer och lokalt spel för två personer
- WebRTC peer to peer med manuella inbjudnings- och svarskoder
- Ångra, nytt spel och fri orbitkamera
- Sammanhängande grön filtmatta med tunna, mörkgröna gridlinjer och kantocklusion
- Sömlös 1024 px PBR-filt med basfärgen `#114b2b`, 120 000 korta krusade fibrer, albedo, höjdderiverade normaler och roughness
- Samma filtmappar på alla LOD-nivåer, med mipmaps och hårdvarans anisotropiska filtrering
- 4×4 chunkade 3D-fiberband med högst 8 192 instanser, mjuk distans-LOD och frustum culling; översikten har noll fiber-draw calls
- Vändbara brickor med 31 punkters formsprutad profil, försänkt formring, rundad kant och mikroskopisk delningslinje
- Fyra delade, deterministiskt mikroformade gjutformar och stabil slumpmässig rotation per spelruta
- Varm elfenben och varm svart plast med cirkulära hårfina repor, hanteringsmärken, kantnötning, satinroughness och clearcoat
- Procedurell studiomiljö med Lightformers, varmt huvudljus, kallt kantljus och ACES-tonmappning
- En instanserad draw call för brickornas kontaktocklusion samt separat kontaktskugga under ramen
- Three.js LOD för bräde, brickor och markörer samt explicit raycasting för klick och hover

Filtens och pjäsernas skala, mappar, ljusrespons och prestandaval beskrivs i [materialmodellen](docs/material-model.md). Filtens genererade bildfiler återskapas och hashverifieras automatiskt före dev, test, build och preview från originalen i `scripts/materials/encoded/`. Stora förlustfria mappar lagras som base64-text i block som sätts ihop före hashverifieringen: normalkartan använder fyra balanserade 240 000-bytesblock och övriga filer högst 720 000 byte per block. Plastens mikrotexturer genereras deterministiskt lokalt och kräver inga externa bildlänkar.

## Materialdebugg

Lägg till `?debug=1` i adressen för att visa ett litet inspektionspanel. Reglagen ändrar filtnormaler och sheen, fiberdensitet och LOD-avstånd, plastens roughness, clearcoat och slitage samt scenens exponering. Panelen laddas bara när query-parametern finns och kräver ingen extra GUI-beroende. Resurser som delas mellan material städas separat från resurser som ägs av en enskild materialinstans.

Fiberlagret använder tunna, avsmalnande band i stället för tuber eller shell-fuzz. Endast chunks nära kameran aktiveras och instansantal samt opacitet fasas mjukt. Shell-fuzz och transmissiv SSS är fortfarande bortvalda för mobilversionen; pjäsernas form, mikrotextur och kontaktskugga ger närbilden dess djup.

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

Workflowen `.github/workflows/photorealism-preview.yml` kör tester och produktionsbuild, startar en loopback-only preview och tar standardbild, närbild, filt-macro och pjäs-macro i både Chromium och WebKit. Filtmacrot använder `?capture=macro` mot en tom ruta och pjäsmacrot `?capture=disc` mot en brickas framkant. Dessa query-parametrar påverkar inte den vanliga spelkameran. Bilderna och diagnostiken commitas tillbaka till `vibe/photorealism-mobile` för granskning. Workflowen har ingen GitHub Pages- eller annan deploy-regel.

WebKit-körningen använder en mobil iPhone-profil. Den är inte ett test på en fysisk iPhone eller en verifiering av en specifik iOS-version. Gröna tester är inte ensamma ett visuellt godkännande, utan de faktiska bilderna ska också granskas.

## Publicering till GitHub Pages

`vite.config.ts` sätter `base` till `/Reversi/`, så att Vite skriver korrekta sökvägar för projektets Pages-adress. Den separata workflowen `.github/workflows/build.yml` kör tester, skapar produktionsbygget i `dist` och publicerar därefter resultatet med GitHub Actions. Deploy körs inte för pull requests. Photorealism-arbetet ska inte pushas till `main` eller den workflowen förrän det uttryckligen godkänts.

Under **Settings → Pages → Build and deployment → Source** måste **GitHub Actions** vara valt. **Deploy from a branch** publicerar källfilerna direkt och kan inte köra det Vite-bygge som React-versionen kräver.

## Tester

```bash
npm test
```

Testerna använder Node 22:s inbyggda TypeScript-stöd. De kontrollerar spellogik och CPU-nivåer, 40 fullständiga partier, raycast-mappning, första dragets komponentlivscykel, kamera, LOD, material och skugginställningar. Geometritesterna kör den faktiska profil- och LOD-koden, inklusive stängd UV-söm, deterministisk mikroformning, materialgrupper och delade resurser. Filttester verifierar de faktiska PBR-filernas dimensioner, SHA-256-hashar, sömlöshetsmått och texturkonfiguration. Plasttesterna kontrollerar deterministiska mappar, cirkulära repor, kantnötning och disposal. P2P-testerna kör den faktiska signal-kodningen och värdens protokollvalidering samt en komplett simulerad match där båda brädena jämförs efter varje drag.

## Arkiv

Den tidigare statiska PWA-versionen finns bevarad i grenen `archive/pre-react-main`, vid commit [e4f53a2](https://github.com/LegionOrange/Reversi/commit/e4f53a24122eac2d9ab02ab29fa53ccda208a686). Den innehåller bland annat teman, den ursprungliga WebRTC-implementationen, fyra AI-nivåer, lokal poänglista, service worker och den tidigare testsviten.

Den nya React-versionen på `main` har tre CPU-nivåer, lokalt två spelarläge och en ny WebRTC P2P-implementation. Övriga funktioner från den tidigare PWA-versionen finns kvar i arkivet men inte i den nya React-versionen.

## Struktur

```text
index.html                         Vite-ingång och sidmetadata
src/main.tsx                       React-montering
src/App.tsx                        Spel, 3D-scen och gränssnitt
src/visuals/felt.ts                Filtens texturkonfiguration och PBR-material
src/visuals/FeltLODSystem.tsx      Chunkade macrofibrer och dynamisk LOD
src/visuals/plastic.ts             Deterministiska plast- och slitagemappar
src/visuals/pieces.ts              Gjutprofiler, varianter, material och LOD
src/visuals/SceneSetup.tsx         Studioljus, kant-AO och kontaktocklusion
src/visuals/MaterialDebugPanel.tsx Query-styrd materialdebugg
src/styles.css                     Tailwind och globala stilar
public/materials/felt/             Statiska filttexturer och verifieringsmanifest
scripts/materials/                 Texturgenerator samt textkodade original och decode-steg
docs/material-model.md             Filtens och pjäsernas materialmodell
test/                              Regressionstester för denna version
```