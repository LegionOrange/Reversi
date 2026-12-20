# Materialmodell: grön filt

## Visuellt mål

Ytan ska läsas som tät, nålfiltad ull: matt, lätt fjunig och utan vävmönster. Det är en visuell modell, inte en atom- eller fiberfysiksimulering. Målet är att fibrerna ska ge fin relief i ljuset utan att färgen blir fläckig.

## Från fysisk yta till digitala mappar

Brädet är 8×8 världsenheter. Den sömlösa texturen repeteras 3×3, så en textur täcker 8/3 världsenheter. Om en spelruta motsvarar ungefär 30 mm blir en textur ungefär 80 mm bred och en 1024 px-textur cirka 0,08 mm per pixel. Fiberskalan är avsiktligt något förstorad för att överleva webbläsarens minifiering; det är en visuell skala, inte ett mätningsanspråk.

Generatorn bygger en icke-vävd bädd av:

- 120 000 korta, krusade fibrer i slumpmässiga riktningar
- 1 500 längre fibrer med låg kontrast
- 700 mycket små fibernepsar
- periodiska brusfält och fiberstämplar som wrap:ar över texturkanterna

Samma höjdmodell används för att härleda normaler med wrap-medvetna derivator. Därför beskriver färg, höjd, normaler och grovhet samma yta i stället för att vara oberoende effekter.

| Mapp | Fil | Tolkning i Three.js |
| --- | --- | --- |
| Albedo | `felt-albedo.jpg` | sRGB. Mycket låg färgvariation; inga stora makrofläckar. |
| Normal | `felt-normal.webp` | Förlustfria linjära normaldata, `NoColorSpace`. Härledd från fiberhöjden. |
| Roughness | `felt-roughness.jpg` | Linjära data, `NoColorSpace`. Medel cirka 0,885, alltså mycket matt. |
| Höjd | `felt-height.png` | Referens och felsökning. Den laddas inte av appen. |

## Materialrespons

`src/visuals/felt.ts` samlar inställningarna för alla LOD-nivåer:

- Normalstyrka 1,8 / 1,4 / 0,85 för hög, medel och låg detaljnivå.
- `metalness = 0`, `roughness = 1` multiplicerat med roughness-mappen och `clearcoat = 0`.
- Låg dielektrisk spegling (`specularIntensity = 0,18`, `ior = 1,45`).
- Mjuk fibersheen med hög sheen-grovhet, inte plast- eller metallglans.
- Samma albedo-, normal- och roughness-map på desktop och mobil.

## Återskapa och granska

Generatorn kräver Python med NumPy, SciPy och Pillow:

```bash
python scripts/materials/generate_felt.py
node scripts/materials/encode-textures.mjs
node scripts/materials/decode-textures.mjs
```

Generatorn skriver produktionsfilerna till `public/materials/felt/` och granskningsbilder till `.work/felt-preview/`. De binära filerna är genererade och ignoreras av Git. Deras exakta innehåll lagras som text i `scripts/materials/encoded/`; `decode-textures.mjs` återskapar och hashverifierar dem automatiskt före dev, test, build och preview.

Manifestet innehåller frön, fiberantal, bildstatistik, sömlöshetsmått och SHA-256-hashar. Tester kontrollerar filintegritet och materialkoppling, men det slutliga godkännandet måste göras på de faktiska webbläsarbilderna.
