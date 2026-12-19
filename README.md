# Reversi

Fotorealistisk 3D Reversi byggd med React, Three.js, React Three Fiber och Vite.

## Funktioner

- CPU-motståndare med tre nivåer och lokalt spel för två personer
- Ångra, nytt spel och fri orbitkamera
- Sammanhängande grön filtmatta med målade svarta gridlinjer
- Icke-repeterande procedurell färg- och bumptextur
- Svarta och vita vändbara brickor med satinplastmaterial
- Solida plastmarkörer och fysiska poängskyltar
- Three.js LOD för bräde, brickor och markörer
- Explicit raycasting för spelplanens klick och hover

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

## Tester

```bash
npm test
```

Testerna använder Node 22:s inbyggda TypeScript-stöd. De kontrollerar spellogik och CPU-nivåer, 40 fullständiga partier, raycast-mappning, första dragets komponentlivscykel, kamera, LOD, material, skugginställningar och den procedurella filttexturen.

## Arkiv

Den tidigare statiska PWA-versionen finns bevarad i grenen `archive/pre-react-main`, vid commit [e4f53a2](https://github.com/LegionOrange/Reversi/commit/e4f53a24122eac2d9ab02ab29fa53ccda208a686). Den innehåller bland annat teman, WebRTC-multiplayer, fyra AI-nivåer, lokal poänglista, service worker och den tidigare testsviten.

Den nya React-versionen på `main` har tre CPU-nivåer och lokalt två spelarläge. Funktionerna från den tidigare PWA-versionen finns alltså kvar i arkivet men inte i den nya React-versionen.

## Struktur

```text
index.html              Vite-ingång och sidmetadata
src/main.tsx            React-montering
src/App.tsx             Spel, 3D-scen och gränssnitt
src/styles.css          Tailwind och globala stilar
test/                   Regressionstester för denna version
```
