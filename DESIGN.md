# Reversi — designdokument (lead designer)

## Vision
Ett rent, fokuserat Othello/Reversi där brädet är hela scenen. Teman ger stämning utan att tävla med spelet. Inga annonser, ingen inloggning, offline först.

## Krav på spelet (designspec)
1. **Fokus på brädet** — rum och rekvisita är bortplockade (zen). Vignett + dimma runt kanterna ramar in brädet. Kamerans riktade "key light" (spotlight) ligger på brädet.
2. **Tydlig affordans** — giltiga drag markeras alltid, senaste drag har ring, hover ger highlight, ogiltiga drag ger förklarande toast (aldrig tyst).
3. **Feedback vid varje drag** — dropp-animation, flip med stagger, partikelexplosion, shockwave vid hörn (gyllene) / kant / combo (≥5 vända). Rage quit: håll 3 s, vibrera, brickor flyger av brädet.
4. **Prestanda** — mål 60 fps på iPhone 17 Pro: adaptiv kvalitet (pixelRatio/skuggor nedtrappas automatiskt), AI i Web Worker, "2D Light"-tema kör ren Canvas2D utan WebGL. Glass/transmission togs bort (för tungt).
5. **Tillgänglighet** — engelska default + svensk växlare, safe-area/Dynamic Island, peksäkra mål ≥44 px, tydlig kontrast på brickor.
6. **Regler** — enligt Svenska Othelloförbundet/WOF: svart börjar, E4/D5 svart, fånga i 8 riktningar utan kedjereaktion, pass, tomma rutor till vinnaren, slut vid fullt bräde eller när ingen kan spela.
7. **Lokal persistens** — poänglista, namn, inställningar i localStorage. PWA: manifest, service worker, hemskärmsinstallation.

## Jämförelse med liknande appar (2025)
| App | Styrkor | Saknar |
|---|---|---|
| Othello – Reversi Board Game (App Store) | enkel klassisk UI, offline, bot-nivåer | ingen tematisering, gammalt utseende |
| Reversi V+ (Zingmagic) | undo/redo, hints, 8 CPU-nivåer, snygga bakgrunder | tung, ingen PWA/offline-garanti |
| fghdev Othello (Play) | hints, realtidspoäng, mörkt läge, reklamfritt | delad skärm 2P saknar AI-balans |
| webbaserade Reversi (t.ex. AI App Lab) | "öppna och spela direkt", lättviktig | ofta enfärgad, svag feedback |

**Multiplayer-krav (tillagt dec 2026):**
8. **Privat inbjudan utan plattform** — ingen inloggning, ingen server, ingen matchmaker. Inbjudan är en länk man skickar via valfri meddelandetjänst (SDP packas i länkens hash); partiet kopplas direkt mellan enheterna (WebRTC, krypterad datakanal). Den som bjuder in väljer färg. Alla spelare når spelet via samma PWA-länk.
9. **Respekt för offline-först** — multiplayer är ett frivilligt läge bredvid AI-spelet; hela appen fungerar fortsatt offline, och motståndarpartier sparas i samma lokala poänglista (nivån "Människa").

**Vår differentiering:** teman (Classic/Västern/Cyberpunk/Tron/Mistral/2D Light), fysiska effekter (hörn/combo/rage quit), lokal poänglista, tvåspråkighet, PWA som installeras på hemskärmen — med zen-fokus på brädet.

## Ikonprincip
Stilrena linje-ikoner (inline SVG, currentColor) — inga emojis i gränssnittet. Temats accent färgar aktiv ikon/ring.
