# Reversi — AAA design doc (design innan kod)

## End goal — "över molnen"
 kännas som en **premium native AAA-brädspelsapp** på iPhone 17 Pro: filmisk ljussättning, taktila material, 60 fps, omedelbar start, offline-PWA. **Originalspelet och dess regler (WOF/svenskothello) är heliga** — `othello.js` rör vi inte; bara presentationslagret byggs ut.

## Hårda begränsningar (varför "AAA" här betyder smart, inte tungt)
- **WebGL2 på iOS Safari har ingen hårdvaru-ray tracing.** Ersättningar som faktiskt fungerar på mobil:
  - **PMREM env-maps** (per-tema env-scener) — ger "reflektioner" i metall/glans (clearcoat) utan extra pass.
  - **Planar reflection (`THREE.Reflector`)** — äkta spegling för en plan yta (bord/golv), men renderar scenen 2× → bara på hög kvalitetnivå, låg upplösning (256–384 px), och bara i teman där det gör skillnad (Tron-glas, Cyberpunk-lack, ev. Classic blank bord). Aldrig på låg nivå.
  - **SSR (screen-space reflections)** — för tungt för helskärm på mobil; hoppa över, env-map fallback räcker (research: Frostbite-kaskad behöver reprojection + denoise = för mycket för A-chip i helskärm).
  - **Bloom** — ingen postprocessing på mobil; fejkat glow via emissive + additiva sprites (chockvågor/partiklar redan).
- **Inga externa assets** — allt proceduralt (canvas-texturer, enkel geometri). Håller repot litet, laddning omedelbar, offline säkert.
- **Perf-budget mobil:** ≤50 draw calls, texturer ≤512 px (canvas), DPR ≤1.75 (adaptivt ner till 1), en skugg-kastande ljus 1024 px, ~6 ljus max.

## Renderings-pipeline per kvalitetnivå
| Nivå | DPR | Skuggor | Planar reflector | Extra ljus (rim) | Målgrupp |
|---|---|---|---|---|---|
| High | 1.75 | 1024 på | på (tron/cyberpunk/classic) | på | iPhone 17 Pro, nyare A-chip |
| Med | 1.5 | 1024 på | av | av | mellanklass |
| Low | 1.0 | av | av | av | äldre / lågenergiläge |
GPU-klassning via `WEBGL_debug_renderer_info` (Apple A/M-chip) + rullande FPS (finns redan) → välj nivå sällan (inga synliga hopp).

## Ljussättning (per tema)
- Befintlig rigg: hemi + ambient + sun (skugga) + fill + key spot. Läggs till: **rim/back light** (låg intensitet, från bakom) på High — ger brickor kant-separation.
- Per-tema env-scener i PMREM (dag/kväll/neon) istället för dagens enda vita — varje tema får sitt eget "rum" i reflektionerna.
- Befintligt: fog, vignett (CSS), light pool (additiv), dammpartiklar, chockvågor. Behålls.

## Material & modeller per tema (alla procedurala)
- **Classic:** valnötsbord (träkorn + roughness via canvas), grön filt (brus), mässingsram (metalness ~0.9 + env), brickor av bakelit (clearcoat — redan klart).
- **Western:** mörkare ek, läderinlägg på ramen (brus+bump-liknande skuggning), rund bar-bordning (finns), varma lamp-glow (emissive sprites).
- **Cyberpunk bar:** högglansigt lackbord (clearcoat + ev. Reflector), neon-kanter runt brädet (emissive), magenta/cyan-ljus, "våt gata"-känsla via env.
- **Tron:** svart glasbord — **hero-temat för äkta reflektion** (Reflector på High), glödande rutgolv (finns), emissiv ram.
- **Mistral:** behåll platt pixel-look medvetet (kontrast mot PBR-temana), kantiga markörer.
- **2D Light:** oförändrad Canvas2D, ingen WebGL.

## Modelluppgraderingar (geometri)
- Rutor: 64 separata meshes → **InstancedMesh med instanceColor** (1 draw call istället för 64).
- Brickor: redan 40-seg + clearcoat + ring-textur (klart). Kant-avfasning bakas i face-texturen (Lathe skulle kräva ombyggnad av material-grupper — inte värt det).
- Ram: lägg till tunn avfasad list (bevel) runt brädet. Hörnkulor finns.
- Bord: Apron/ben finns; ev. duk-överhäng för western — låg prio.
- Props hålls zen (inga), men bakgrund per tema får mer kärlek: golvtextur per tema, väggar där det passar.

## UI-placering (nuvarande → föreslaget)
Nuvarande: HUD topp-centrerad, disc-bar under HUD, kamerarad under den, fabs nere (meny vänster, tips mitten, ångra+rage höger).
Föreslaget AAA-layout:
- **Toppen:** kompakt HUD; disc-bar blir en tunn sub-rad direkt i headern (hela HUD-bredden) — ett enda block, ingen separat rad.
- **Kamerarad:** smalare (40 px-knappar), samma plats; döljs i 2D (redan gjort).
- **Nere:** klunga i ett genomskinligt "dock"-pill: vänster meny, mitten tips, höger ångra + rage. Alla ≥44 px, inom tumspannet, safe-area.
- **Overlays:** glaspaneler med temats accent-kant, animerad entré (finns), stäng med X/backdrop.
- **Typografi:** SF Pro (system), gradient-titlar, tabular-nums på poäng.
- **Rörelse:** 200–400 ms mjuka kurvor, temabyte crossfade i 3D (finns via färgtween).

## Implementationsfaser (efter godkännande)
1. InstancedMesh-rutor + draw-call-audit (`renderer.info` loggas i dev).
2. Ljus-rigg per tema + rim light på High + per-tema env/PMREM.
3. Planar Reflector på High för tron/cyberpunk/classic-bord (låg res, toggle i kod per nivå).
4. Materialuppgraderingar per tema (läder, mässing, lack, glas).
5. UI-layout enligt ovan (disc-bar i header, dock nere, smal kamerarad).
6. Kvalitetnivåer + GPU-detektion; tester; DESIGN.md uppdateras.

## Research-källor (hämtade 2026-12)
- WebGL2 saknar RT; SSR/planar Reflector/env-PMREM är rätt verktyg på mobil (ben3d.ca, pmndrs/reflections, threejsresources).
- Mobila budgetar: <50 draw calls, InstancedMesh/BatchedMesh, atlaser, KTX2, DPR-cap, skuggkartor små, disposa resurser (utsubo 100 tips 2026, threejsresources mobile, discourse).
- AAA-känsla i brädspel: PBR-material (trä/filt/mässing/läder/marmor), kontaktskuggor, env-reflektioner, behärskad palett och en tydlig ljusriktning (klyo, aaagameartstudio).

## Status 2026-12 (implementerat)
- Fas 1: rutor → 2× InstancedMesh (64 draw calls → 2).
- Fas 2: per-tema PMREM env-maps (cachade), rim light (endast High).
- Fas 3: `vendor/Reflector.js` — planar reflektion 384px, endast kvalitet High + tema `reflect:true` (tron, cyberpunk).
- Fas 4: mässingskant (classic/western metalness 0.85), lack-bord via clearcoat (cyberpunk/tron 0.9).
- Fas 5: disc-bar flyttad in i header; kamerarad oförändrad (44px touch targets).
- Fas 6: `detectQuality()` via WEBGL_debug_renderer_info (Apple GPU → High), nivåer High/Med/Low (DPR 1.75/1.5/1, skuggor på/av, reflector endast High), auto-nedväxling finns kvar.

---

# Del 2 — 20 steg vidare (responsivt: små/stora skärmar · touch + mus + tangentbord)

Gäller för nyare mobiler (iPhone 17 Pro, iPad) och PC (små fönster → stora skärmar). Inmatning: touch, mus och tangentbord ska alla kännas förstklassiga.

## A. Responsiv layout (steg 1–5)
1. **Breakpoints definierade i CSS:** ≤360 px (liten mobil), 361–430 (mobil), 431–768 (iPad portrait), 769–1280 (liten laptop), >1280 (desktop). Alla mått via `clamp()` + dessa brytpunkter; HUD/chips krymper progressivt (redan delvis gjort).
2. **Liggende läge (landscape):** HUD flyttas till vänsterkant vertikalt centrerad på smala liggande mobiler; brädet centreras; fabs flyttas ner. Testa på iPhone liggande — brädet ska alltid få plats utan att HUD täcker det.
3. **Stora skärmar (PC/iPad landskap):** meny/overlays får max-bredd 520 px och centreras; i spelet på bred skärm visas **draghistorik som sidopanel höger** (istället för i menyn) när bredd > 900 px.
4. **Pekare-typ:** `@media (pointer: fine)` → hover-markörer och kamerazoom via hjul; `pointer: coarse` → bara touch. På desktop utan touch ska allt gå med mus.
5. **Canvas fyller alltid viewport:** `resize()` körs på `resize` + `orientationchange` + `visualViewport` — redan finns, verifiera i liggande läge.

## B. Inmatning: mus & tangentbord (steg 6–10)
6. **Tangentbordsgenvägar (globala):** `1/2/3/4` = kameravinkel, `H` = tips, `U` = ångra, `M` eller `Esc` = meny/overlay, `Enter` = starta/fortsätt, `L` = topplista. Genvägar ska inte triggas när fokus är i textfält.
7. **Fokus & tab-ordning:** alla knappar/kort är riktiga `<button>` (ok), lägg till synlig `:focus-visible` (finns) och logisk ordning; `Esc` stänger overlay (saknas idag).
8. **Mus:** hover-markör finns; lägg till **höger-drag = orbita**, **hjul = zoom** (finns), dubbelklick på ruta = spela drag (samma som enkelklick). Markörstorlek animeras vid hover.
9. **Klickljud/haptik bara vid faktisk interaktion** (finns); lägg till kort "pressed"-animation på kort (finns via :active).
10. **Inga hover-tillstånd på touch:** markers visas ändå vid tryck (tap), inte bara hover.

## C. Nya spellägen & funktioner (steg 11–16)
11. **Lokalt 2-spelarläge (pass-and-play)** på samma enhet: tur-pill visar "Svart/Vit", inga AI-drag, undo fungerar för båda, ingen rage quit.
12. **Demo/spectate-läge:** AI vs AI som spelas automatiskt (användbart i butik/onboarding) — startar från menyn "Watch AI vs AI".
13. **Revy-läge (game review):** efter game over, stega igenom historiken med pilar/tangentbord (←/→) och se brädet hoppa mellan lägen; "Examine" som i schackappar.
14. **Första-gången-onboarding:** regler-overlayn visas automatiskt första gången + "Visa inte igen" (sparas i settings); kort pekpinne på giltiga drag.
15. **Delningslänkar för inställningar:** URL-parametrar `?theme=tron&diff=hard&lang=sv` appliceras vid laddning (shareable setups, t.ex. mp-länkar funkar redan).
16. **"Ny version"-toast:** när SW hittar ny cache, visa toast "Ny version — ladda om" med reload-knapp.

## D. Kvalitet, inställningar, robusthet (steg 17–20)
17. **Inställningspanel:** Kvalitet (Auto/High/Med/Low), Reflektioner (Auto/På/Av), Ljud (finns), Minska rörelse (`prefers-reduced-motion` + manuell toggle → stänger av camShake/partiklar/tweens blir direkta), Textstorlek (100/110/120 %).
18. **PC-prestanda:** på desktop High → DPR upp till 2, reflector 512 px, fler dammpartiklar (90→160), skuggor 2048. Allt bakom kvalitetnivån, aldrig hårdkodat.
19. **Tillgänglighet:** `prefers-reduced-motion`, `prefers-contrast`, aria-live (finns), alla interaktiva element ≥44px och nåbara med tangentbord, färg + alltid ikon/text (aldrig bara färg).
20. **Robusthet:** offline-indikator (toast när `navigator.onLine` false), localStorage-kvot try/catch (finns i store), errbox finns; säkerställ att spelet startar även om en modul failar (fallback 2D finns).

## Prioriteringsordning vid implementation
Prio 1 (känsla direkt): 6, 7, 10, 2, 1. Prio 2 (värde): 11, 13, 14, 17. Prio 3 (nice): 3, 12, 15, 16, 18, 8, 9, 19, 20, 4, 5.
