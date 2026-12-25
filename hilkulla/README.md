# Hilkulla – tietovisa, jossa voittaa se, joka ylittää riman niukimmin

1. Käynnistä tietokoneella: `npm install` (vain ensimmäisellä kerralla) ja sitten `npm start` – isäntäruutu aukeaa selaimeen.
2. Liity puhelimella: skannaa ruudun QR-koodi tai kirjoita selaimeen ruudulla näkyvä osoite (puhelin samaan Wi-Fi-verkkoon).
3. Kirjoita nimi, paina **Mukaan** ja odota, että isäntä aloittaa – 2–50 pelaajaa, ei asennuksia eikä tunnuksia.

## Jos puhelin ei pääse peliin

- Windowsin palomuuri kysyy ensimmäisellä kerralla: salli Node.js yksityisissä verkoissa.
- Vierasverkoissa laitteet eivät usein näe toisiaan. Käytä kotiverkkoa tai puhelimen jakamaa yhteyttä.
- Jos koneessa on useita verkkoja (VPN, WSL, Docker), valitse aulassa oikea osoite valikosta.

## Näppäimet isäntäruudulla

Välilyönti = seuraava, P = tauko, F = koko näyttö, M = äänet.

## Docker

```sh
docker build -t hilkulla .
docker run -p 3000:3000 -e PUBLIC_URL=http://192.168.1.10:3000 hilkulla
```

`PUBLIC_URL` on osoite, jolla puhelimet pääsevät peliin. Kontti ei voi päätellä sitä itse.

## Ympäristömuuttujat

| Muuttuja | Merkitys |
|---|---|
| `PORT` | Portti (oletus 3000 tai seuraava vapaa) |
| `PUBLIC_URL` | Liittymisosoite, jos palvelin on välityspalvelimen tai kontin takana |
| `NO_OPEN` | `1`, jos selainta ei saa avata |

## Kehittäjälle

```sh
npm run dev          # palvelin ja Vite muutosten seurannalla
npm run typecheck && npm test
npm run e2e          # Playwright: yksi isäntä ja kolme puhelinta, saavutettavuustarkistus
npm run bots -- 30   # kuormatesti; lisää huonekoodi, niin botit liittyvät käynnissä olevaan peliin
npm run screenshots  # jokainen vaihe kuvina hakemistoon screenshots/
npm run validate     # aineistojen ja kysymysten tarkistus
```

Ratkaisut ja poikkeamat määrittelystä: [docs/PAATOKSET.md](docs/PAATOKSET.md).
