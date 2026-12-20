# Reversi

Fotorealistisk 3D Reversi byggd med React, Three.js, React Three Fiber och Vite.

**Spela:** [https://legionorange.github.io/Reversi/](https://legionorange.github.io/Reversi/)

## Funktioner

- CPU-motståndare med tre nivåer och lokalt spel för två personer
- WebRTC peer to peer med manuella inbjudnings- och svarskoder
- Ångra, nytt spel och fri orbitkamera
- Sammanhängande grön filtmatta med målade svarta gridlinjer
- Sömlös 1024 px PBR-filt med 120 000 korta krusade fibrer, albedo, höjdderiverade normaler och roughness; samma material på mobilens LOD-nivåer
- Statiska texturer som laddas utan proceduriell texturgenerering vid start
- Svarta och vita vändbara brickor med symmetrisk formsprutad profil, djupare formringar, mikrotextur, satinplast och matchande kantfärg
- Solida plastmarkörer och fysiska poängskyltar
- Three.js LOD för bräde, brickor och markörer
- Explicit raycasting för spelplanens klick och hover

Filtens skala, mappar och ljusrespons beskrivs i [materialmodellen](docs/material-model.md). De genererade bildfilerna återskapas och hashverifieras automatiskt före dev, test, build och preview från originalen i `scripts/materials/encoded/`.

## Peer to peer

1. Öppna **Spelmeny → P2P** i båda webbläsarna.
2. Värden väljer **Bli värd → Skapa inbjudningskod** och skickar koden till gästen.
3. Gästen väljer **Anslut som gäst**, klistrar in inbjudan och skickar tillbaka svarskoden.
4. Värden klistrar in svarskoden och väljer **Anslut med svarskoden**.

Värden spelar ljusa brickor och är auktorativ för spelet. Gästen spelar mörka brickor. Drag valideras mot värdens bräde och dragnummer, varefter ett kompakt speltillstånd synkas till gästen. Nytt spel synkas åt båda håll. Ångra är avstängt i P2P-läget.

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

## Publicering till GitHub Pages

`vite.config.ts` sätter `base` till `/Reversi/`, så att Vite skriver korrekta sökvägar för projektets Pages-adress. Workflowen `.github/workflows/build.yml` kör tester, skapar produktionsbygget i `dist` och publicerar därefter resultatet med GitHub Actions. Deploy körs inte för pull requests.

Under **Settings → Pages → Build and deployment → Source** måste **GitHub Actions** vara valt. **Deploy from a branch** publicerar källfilerna direkt och kan inte köra det Vite-bygge som React-versionen kräver. Efter att inställningen ändrats kan workflowen köras manuellt via **Actions → Build, test and deploy → Run workflow**.

## Tester

```bash
npm test
```

Testerna använder Node 22:s inbyggda TypeScript-stöd. De kontrollerar spellogik och CPU-nivåer, 40 fullständiga partier, raycast-mappning, första dragets komponentlivscykel, kamera, LOD, material och skugginställningar. Filttester verifierar de faktiska PBR-filernas dimensioner, SHA-256-hashar, sömlöshetsmått och texturkonfiguration. P2P-testerna kör den faktiska signal-kodningen och värdens protokollvalidering samt en komplett simulerad match där båda brädena jämförs efter varje drag. Gröna tester är inte ensamma ett visuellt godkännande; preview-bilderna ska också granskas.

## Arkiv

Den tidigare statiska PWA-versionen finns bevarad i grenen `archive/pre-react-main`, vid commit [e4f53a2](https://github.com/LegionOrange/Reversi/commit/e4f53a24122eac2d9ab02ab29fa53ccda208a686). Den innehåller bland annat teman, den ursprungliga WebRTC-implementationen, fyra AI-nivåer, lokal poänglista, service worker och den tidigare testsviten.

Den nya React-versionen på `main` har tre CPU-nivåer, lokalt två spelarläge och en ny WebRTC P2P-implementation. Övriga funktioner från den tidigare PWA-versionen finns kvar i arkivet men inte i den nya React-versionen.

## Struktur

```text
index.html              Vite-ingång och sidmetadata
src/main.tsx            React-montering
src/App.tsx             Spel, 3D-scen och gränssnitt
src/visuals/felt.ts     Filtens texturkonfiguration och PBR-material
src/styles.css          Tailwind och globala stilar
public/materials/felt/  Statiska filttexturer och verifieringsmanifest
scripts/materials/      Texturgenerator samt textkodade original och decode-steg
docs/material-model.md  Filtens fysiska och digitala materialmodell
test/                   Regressionstester för denna version
```
