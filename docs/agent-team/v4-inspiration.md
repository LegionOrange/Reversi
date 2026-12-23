# Reversi: v4-inspirationsreferens

**Datum:** 2026-12-23
**Projekt:** LegionOrange/Reversi
**Baslinje:** gren `vibe/v4-agent-round`, med utgångspunkt i `main` 087947f, version 2.0.0

## Vad dokumentet är

Hans har tillhandahållit en inspirationsbild (AI-genererad, "Grok Image") som riktning för v4:ans visuella känsla. Bilden är **inte** mätning, inte ett färdigt designdirektiv och inte en del av spelets nuvarande standard. Den översätts här till A/B-kandidater per profil i `agents-v4.json`. Originalbilden lagras inte i repot; vill ägaren lagra den bör det beslutas separat (upphovsrätt och publikt repo).

## Vad bilden visar

Ett Reversi-parti under gång på ett ljust, matt träbord (ek eller furu) med naturlig finish. Brädet ligger på en ljus linneduk med grov väv. Pjäshögar ligger bredvid planen. Till vänster står en stapel böcker med en mörkgrön bok överst, till höger en ljusbeige keramikkopp med mörka prickar, och bakom brädet står krukväxter i lerkrukor på bord och fönsterbräda. Ljuset är mjukt, diffust dagsljus från ett fönster till vänster, sannolikt förmiddag, med svagt markerade mjuka skuggor. Kameran är lätt förhöjd med grunt skärpedjup: brädet och brickorna är skarpa, bakgrunden mjukt oskarp. Paletten är varm och jordnära: ljust trä, gröna växter, linne, keramik och brickornas svart och vitt. Stämningen är lugn, varm och hemtrevlig.

## Skillnad mot dagens standard

| Område | Nuvarande v2-standard | Inspirationsbildens riktning |
| --- | --- | --- |
| Ljus | Procedurell studio: varmt huvudljus, kallt kantljus, Lightformers, radiell ljuspool | Naturligt fönsterljus från sidan, diffust, mjuka skuggor |
| Underlag | Mörk charcoal-sten med spegling | Ljust matt träbord på ljus linneduk |
| Plan | Grön PBR-filt, sheen i studioaktiv belysning | Matt, djupt grön, tunna tydliga svarta linjer, ingen glans |
| Pjäser | Varm plast med mikrotextur, repor, kantnötning, clearcoat | Släta, rundade, jämnt glansiga, utan synligt slitage, låg profil |
| Omgivning | Ren studio utan rekvisita | Böcker, keramikkopp, växter: en pågående eftermiddag |
| Kamera | Fri orbit, allt skarpt | Lätt förhöjd vy, grunt skärpedjup med mjuk bakgrund |

## Översättning till A/B-kandidater

Alla kandidater levereras enligt enligt v4-roadmap.md: bibehållen standard tills bilden granskats och kostnaden mätts, och alltid med bevarad spelbarhet, reduced motion och demand-rendering.

1. **Naturligt sidoljus (`board-console-integration`, `photorealism-felt-2`)**: ett mjukt fönsterliknande nyckelljus från vänster som alternativ till den radiella studioljuspoolen, med kallare dagsljusfyllning och bibehållen läsbarhet på svarta pjäser.
2. **Bord och duk (`board-console-integration`)**: ljust matt trä och grovvävd linneduk som alternativ underlag till charcoal-stenen; spegeln i underlaget utvärderas mot den mattare känslan.
3. **Filtens glans (`photorealism-felt-2`)**: lägre sheen och normalskalor för en mattare plan i linje med referensen.
4. **Pjäsernas slitage (`photorealism-plastic-2`)**: A/B mellan "nya brickor" (referensens jämna, släta yta) och dagens mikrotexturerade slitage.
5. **Rekvisita (`board-console-integration`)**: instansierade böcker, kopp och krukväxter som lågkostnadsscendekor, med culling och uppmätt kostnad per kvalitetsläge.
6. **Skärpedjup (`rendering-postprocessing`)**: diskret, avstängningsbar djupskärpa enbart på brädets bakomliggande nivåer, aldrig på spelplanens giltiga drag, avstängd vid reduced motion och i mobil reservläge.
7. **Konsolens skärmton (`console-menus-ux`)**: varmare, dämpare skärmton som A/B-kandidat med oförändrad opacitet och läsbarhet i menyer.

## Vägval att besluta av ägaren

- Ska hemmascenen bli ny standard, ett valbart tema eller bara en A/B-kandidat?
- Ska inspirationsbilden lagras i repot (offentligt) eller endast hänvisas i text?
- Ska hemmascenen kombineras med den befintliga studion som två valbara "rum" i ljusstyrkemenyn, eller ersätta den?

Ingen av dessa frågor avgörs i detta dokument; profilerna leverera underlag och ägaren beslutar.
