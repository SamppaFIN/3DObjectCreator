# 3DObjectCreator

Työkalu, joka tekee tuotekuvista tai tekstikuvauksesta 3D-mallin [WebShopiin](https://github.com/SamppaFIN/WebShop).

Sivu toimii claude.ai:n artifactina. Claude-kutsut kulkevat sivun avaajan oman Claude-tilauksen kautta, joten API-avainta tai palvelinta ei tarvita.

## Näin se toimii

1. Käyttäjä antaa kuvia, kuvauksen tai molemmat.
2. Claude kirjoittaa rakennusohjeen: JSON-muotoisen listan osista, mitoista (cm) ja pinnoista.
3. Selain rakentaa ohjeesta verkot, pintakuviot ja varjostuksen three.js:llä.
4. Jos kuvia on, Claude vertaa mallia niihin ja palauttaa korjaukset ohjeeseen.
5. Mallia voi muuttaa sanomalla tai käsin, ja sen voi viedä kauppapakettina.

Kauppapaketti on ZIP, jossa ovat `public/models/<tunnus>.glb`, `public/products/<tunnus>.webp` ja rivi WebShopin tiedostoon `src/data/products.ts`.

## Kehitys

```bash
npm install
npm test     # geometrian ja varjostuksen testit
npm start    # http://localhost:8080 (vaatii Python 3:n)
```

Push `main`-haaraan testaa koodin ja julkaisee `site/`-kansion GitHub Pagesiin: https://samppafin.github.io/3DObjectCreator/

Claude.ai:n ulkopuolella, eli omalla koneella ja GitHub Pagesissa, sivu on esittelyversio. Esimerkkimallia voi katsella, muokata käsin ja ladata, mutta uuden mallin luominen ja mallien tallennus toimivat vain claude.ai:ssa.

## Rakenne

| Tiedosto | Tehtävä |
| --- | --- |
| `site/app.js` | Sivun toiminta: kuvat, luonti, muutokset, kumoaminen, tallennus |
| `site/prompt.js` | Ohjeet Claudelle: luonti, muutos ja vertailu kuviin |
| `site/recipe.js` | Rakennusohjeen tarkistus, korjaukset ja koon muutos |
| `site/geometry.js` | Osat kolmioverkoiksi. Tiheys määräytyy esineen koosta, tavoitekatto 60 000 kolmiota |
| `site/surfaces.js` | Pintakuviot, tekstit ja valokuvasta irrotetut pinnat |
| `site/shade.js` | Syvennysten ja liitoskohtien varjostus kärkiväreihin |
| `site/stage.js` | 3D-näkymä ja kuvakaappaukset, valaistus kuten WebShopissa |
| `site/export.js` | GLB, STL, ZIP ja tuotetiedot |
| `site/vendor/` | three.js 0.188.0 (MIT), sama versio kuin WebShopissa. `three.module.js` ja `three.core.js` on pienennetty esbuildilla |

## Julkaisu artifactina

Kaikki `site/`-kansion tiedostot julkaistaan samoilla poluilla. Sivu tarvitsee nämä oikeudet:

```json
{ "sample": { "images": true }, "db": {}, "user": {}, "assets": {}, "downloads": {}, "ui": { "claims": "all" } }
```
