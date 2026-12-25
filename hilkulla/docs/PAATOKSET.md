# Päätökset

Tekniset ja suunnittelulliset ratkaisut sekä poikkeamat määrittelystä, lyhyin perusteluin.

## Rakenne ja tekniikka

- **Peli on alihakemistossa `hilkulla/`.** Säilössä oli jo toinen, tähän liittymätön projekti, johon ei haluttu koskea.
- **Palvelin lähettää jäljellä olevan ajan, ei määräaikaa.** Puhelimen kelloon ei tarvitse luottaa edes näytössä; laskuri kulkee `performance.now()`-ajassa.
- **Koko pelilogiikka on puhdasta koodia** (`server/core/`): aika annetaan parametrina, satunnaisuus siemenestä. Siksi tilakonetta voi testata ilman verkkoa ja odottelua.
- **`views.ts` on ainoa paikka, jossa tila muuttuu viesteiksi.** Tietovuoto voi syntyä vain siellä, ja testi tarkistaa puhelimen saaman liikenteen.
- **Zod ilman JIT-kääntäjää** (`shared/zod.ts`): kääntäjä kokeilee `eval`ia, jonka sisältöturvakäytäntö (CSP) estää.
- **Tiukka CSP ja ei `data:`-upotuksia**: kaikki tiedostot tulevat omalta palvelimelta, myös fontit (Sofia Sans, OFL).
- **Äänet syntetisoidaan Web Audiolla.** Ei tiedostoja, ei lisenssikysymyksiä.
- **Rajoitukset:** enintään 50 pelaajaa huoneessa ja 300 huonetta, viestimäärä rajattu yhteyttä ja pelaajaa kohti, huoneiden luonti osoitetta kohti.
- **Poistettu pelaaja ei voi liittyä samaan huoneeseen uudelleen** samalla laitteella.
- **Tunnistamattomien vastausten lokissa ei ole pelaajien nimiä.**

## Pelin kulku

- **Välilyönti paljastuksessa** hyppää ensin esityksen loppuun ja vasta toisella painalluksella etenee. Näin lopputulos ei vilahda ohi.
- **Viimeinen kutsu:** jos aika loppuu, kun joku katsoo "Tarkoititko?"-ehdotusta, hän saa 6 sekuntia aikaa vahvistaa. Vastausajaksi jää ensimmäisen lähetyksen aika.
- **Ehdotuksen hylkääminen ei maksa mitään.** Alkuperäinen teksti säilyy isännälle yhdistettäväksi.
- **Jos isäntä yhdistää kirjoitusasun**, sen jälkeen tehdyt hylätyt yritykset mitätöidään: pelaaja ei olisi tehnyt niitä, jos vastaus olisi tunnistunut.
- **Isäntä voi palata aulaan mistä tahansa vaiheesta.**
- **Sama vastaus hyppää yhdessä**, ja yli viiden ryhmästä piirretään viisi; nimet näkyvät listassa.

## Vastausten tunnistus

- **Kirjoitusasut haetaan lähteistä** (Wikidatan suomen ja englannin nimet ja vaihtoehtoiset nimet) ja karsitaan koneellisesti: alle kolmen merkin asut, maakoodit ja muut kuin latinalaiset aakkoset pois, ja kahdelle kohteelle osuva asu poistetaan. Lähteiden sivuasut (`also`) kelpaavat vain täsmälleen kirjoitettuina eivätkä koskaan ole kirjoitusvirheen korjausehdotus.
- **Sarjan tai ryhmän nimi** ("Harry Potter", "LOTR", "Hobitti") avaa valintalistan kaikista osista, vaikka niitä olisi yli kolme ("Mikä osa?").
- **Peli ei väitä, mitä se ei tiedä.** Toisesta aineistosta löytyvästä nimestä sanotaan "löytyy pelistä vain jokena", se kirjataan lokiin ja isäntä voi yhdistää sen. Poisjätetyille kohteille on syy ("on vuoristo, ei yksittäinen vuori", "on yhdiste, ei alkuaine").
- **Lakanneen kunnan seuraaja nimetään vain**, jos liitos on tehty 1967 jälkeen ja seuraajia on tasan yksi. Vanhempia kuntia on usein jaettu, eikä lähteistä voi päätellä, mihin ne päätyivät.
- **Kattavuustesti** (`tests/unit/coverage.test.ts`): 30 todennäköistä vastausta jokaiselle aineistolle sekä määrittelyn taulukko. Jokaisen on löydyttävä tai saatava selitys.

## Harjoituskierros, taputus ja lukusuora

- **Harjoitushyppy on oma vaiheensa** (INTRO, 20 s, välilyönti ohittaa), ja sen jälkeen kysytään helpoin mahdollinen ylityskysymys numerolla 0. Siitä ei kerry pisteitä eikä mainintoja. Asetus on päällä uudessa huoneessa ja sammuu, kun peli on pelattu loppuun.
- **Puhelin kuulee tuloksensa, kun oma hyppy on nähty** päälaitteella (neljännessekunti sen jälkeen). Monta hylkäystä saanut kuulee vasta viimeisen jälkeen, vastaamatta jättänyt vasta lopussa. Sijoitus ja erot muihin näytetään vasta, kun koko esitys on ohi.
- **Taputukset kulkevat omana viestinään**, enintään neljä nippua sekunnissa puhelinta kohti, eivätkä ne lähetä pelitilaa kenellekään. Palvelin niputtaa ne päälaitteelle 150 ms välein.
- **Katsomo tehtiin jo nyt** (luku 6), koska taputukset tarvitsivat näkyvän yleisön.
- **Riman tuntumassa on pystysuora asteikko** eikä vaakasuora: nimet mahtuvat kokonaisina, ja ylitys näkyy riman yläpuolella. Se avautuu 3,5 sekuntia esityksen jälkeen.
- **Vertaus** ("noin yksi Qatar") haetaan vain suureille, joilla on tuttu vertailukohde samasta suureesta: pinta-ala, väkiluku (myös puhujamäärät), pituus, korkeus ja lipputulot.
- **Sydänääni korvaa viimeisen viiden sekunnin piippaukset**, ja taustamusiikki vaikenee sen tieltä.

## Ulkoasu, toinen kierros

- **Valaistus riippuu kierroksesta**: ensimmäinen kolmannes aamussa, seuraava päivässä, sitten ilta, ja viimeinen kierros sekä palkintokoroke aina yössä. Aula, harjoitushyppy ja harjoituskierros ovat aamussa. Radalla ja taivaalla ei ole koskaan tekstiä ilman omaa pohjaa, ja testi tarkistaa sen, joten kontrasti ei riipu valosta.
- **Kierroksen paras hyppy näytetään hidastettuna** (2 s), ja muita hyppyjä lyhennettiin, jotta paljastus pysyy 15 sekunnissa. Rima tärisee sitä enemmän, mitä niukempi ylitys. Täysosumassa (paras mahdollinen vastaus) musiikki ja taputukset vaikenevat, ruutu hämärtyy, rima jää heilumaan ja juhlaääni tulee vasta sitten.
- **Tulostaulu** näyttää ensin edellisen järjestyksen, sitten rivit vaihtavat paikkaa ja pisteet juoksevat. Vähennetyllä liikkeellä näytetään suoraan lopputulos.
- **Tuuletus on seitsemäs hahmovalinta** (hyppy, pyörähdys, dab, vilkutus, hauikset, tanssi). Vanhat tallennetut hahmot hyppäävät kuten ennenkin.

## Aiheen valinta ja kultahyppy

- **Aihe on sama kuin aulan aihealue** (Maantiede, Luonto ja niin edelleen). Vaihtoehdoiksi tulee enintään kolme valituista alueista: ensin ne, joissa on kysymättömiä kysymyksiä, ja edellinen aihe vain, jos muuta ei ole. Jos aihealueita on valittu vain yksi, valintaa ei ole, mutta aihe näytetään silti 4 sekuntia kultahyppyä varten.
- **Valitsija on yhteydessä olevista vähiten pisteitä saanut**, ei koskaan kahta kertaa peräkkäin (tasatilanteessa arvotaan). Ensimmäisen aiheen arpoo peli, ja sama tapahtuu, jos aika loppuu tai valitsija poistuu.
- **Kultahypyn voi perua** niin kauan kuin aihe näkyy. Se kuluu vasta, kun kysymys avataan, ja se säilyy, jos isäntä ohittaa kysymyksen. Harjoituskierroksella ja tuplakierroksella sitä ei ole, joten viimeinen tilaisuus on tuplakierrosta edeltävä kierros.
- **Kultahyppääjät pysyvät salassa paljastukseen asti**: päälaite saa vain lukumäärän, ja puhelin vain oman tietonsa. Paljastuksessa hahmo on kultainen ja nimen edessä on tähti, jotta väri ei ole ainoa merkki.
- **”Ohita kysymys” pysyy samassa aiheessa**, jos siinä on vielä kysymättömiä kysymyksiä.

## Korotuskisa

- **Milloin**: 10 kierroksen pelin 5. ja 15 kierroksen pelin 8. kierros. Se korvaa tavallisen kierroksen: ei aiheen valintaa, ei kultahyppyä eikä tuplausta. 5 kierroksen pelissä sitä ei ole, eikä silloin, kun valituissa aihealueissa ei ole yhtään korotuskysymystä.
- **Kysymykset** ovat tiedostossa `data/raise.json` taulukkosi rimoilla. Tarkistin, että tuttujen vastausten määrät täsmäävät aineiston kanssa, ja käynnistystarkistus vaatii ylimmän riman yli vähintään viisi tuttua.
- **”Samaa vastausta ei saa käyttää kahdesti”** koskee pelaajan omia vastauksia, sekä osumia että huteja. Käytetyn kirjoittaminen uudelleen ei maksa mitään.
- **Hutit**: kaksi ensimmäistä eivät maksa pisteitä, kolmas pudottaa. Ajan loppuminen pudottaa.
- **Osallistujat** ovat ne, jotka ovat yhteydessä ensimmäisen riman auetessa. Myöhemmin liittyvä katsoo ja taputtaa. Katkennutta puhelinta odotetaan koko riman aika, koska putoaminen on lopullista.
- **Pisteet** kirjataan vasta kisan lopussa. Siksi ”Ohita kysymys” voi aloittaa koko kisan alusta toisella kysymyksellä ilman, että kukaan hyötyy tai häviää.
- **Palkintoihin** (niukin, nopein ja niin edelleen) korotuskisa ei vaikuta, koska sitä ei pisteytetä niukkuuden tai nopeuden mukaan.
- **Hypyt** näkyvät päälaitteella 3,5 sekuntia: jokaisella on oma kaistansa ja rimansa. Yli 12 hyppääjällä kaistat ovat tiiviit, ja kun rivejä on yli kolme, kaistalla näkyvät vain merkki (✓ tai ✕) ja nimi. Puhelin saa oman tuloksensa 1,8 sekunnin kohdalla, hypyn jälkeen.
- **Tunnistamattomat** vastaukset menevät lokiin, mutta niitä ei voi yhdistää kisan aikana: rima on ratkennut ennen kuin isäntä ehtisi.

## Pisteytys (poikkeamat luvun 4 kaavasta)

Satunnaistestit löysivät kaksi kohtaa, joissa kaava rikkoi omat sääntönsä:

- **Ryhmien väliin jää vähintään 2 pistettä, ei 1.** Kahden hylkäyksen jälkeen kerroin on 0,6, ja `round` voi pyöristää yhden pisteen eron tasapeliksi: parempi vastaus ei silloin saisikaan enempää.
- **Katto painaa pinoutuneet parhaat alaspäin.** Kun samalla kierroksella on monta lähes yhtä hyvää arvoa, "+10 edelliseen" veisi parhaan yli 1200 pisteen. Ylimmät puristetaan 10 pisteen välein katon alle.

Kultainen testi (luku 4) menee läpi sellaisenaan.

## Rajan arvonta

- **Kielissä epävarmuusvyöhyke koskee vain tunnettuja kieliä** (`zoneFamiliarity: 3`). Aineistossa on 455 kieltä, joten jokaisen pyöreän luvun 10 prosentin sisällä on jokin harvinainen kieli, eikä yksikään raja kelpaisi. Harvinaisen kielen vastaus arvostellaan silti pelaajan eduksi.
- **Joissa sama periaate**, marginaalina 5 %: pituudet mitataan lähteissä niin eri tavoin, että lähes jokaisen pyöreän luvun vierestä löytyy jokin joki.
- **Vaihteluvälit estävät rajan vain, kun ne muuttaisivat tuomion** (välin päät eri puolilla rajaa).
- **Ansa** = kaikkien tuntema vastaus, joka jää niukasti väärälle puolelle (logaritmisella asteikolla 1,25-kertaisen sisään, lineaarisella yhden rajavälin sisään).
- **Väkiluvuissa epävarmuus on 2 %**, vaikka määrittelyssä viralliset väkiluvut saivat nollan: käytetty sarja on vuosiarvio.
- **Tuttu vastaus lähellä rimaa.** Ensimmäisen tutun (tuttuus 3) vastauksen on oltava helpossa pelissä kolmen ja sekalaisessa kahdeksan rimaa lähimmän joukossa; vaikeassa rajoitusta ei ole. Kysymys, jolla ei ole yhtään tällaista rajaa, jää siltä tasolta pois: sekalaisesta kuntien enimmäisväkiluku, helposta lisäksi muun muassa sulamispisteet, presidentit, saaret ja kuntien pinta-alat. Jokaiseen aiheeseen jää kysymyksiä. Jos mitään reilua kysymystä ei olisi (tulevat omat kysymykset), peli kysyy silti.
- **Pyöreitä lukuja on tiheämmin** (1, 1,1, 1,2 … 9), jotta lipputuloille ja rajanaapureille on useampi kuin yksi raja. Rajanaapureissa epävarmuusvyöhyke koskee vain tunnettuja maita.
- **Puhujamäärän enimmäisrajat vaihdettiin** 3 ja 8 miljoonasta 1 ja 7 miljoonaan, koska vanhoilla yksikään tuttu kieli ei ollut lähellä rimaa.
- **Paljastus näyttää myös parhaan tutun vastauksen**, jos paras mahdollinen ei ole tuttu.

## Kunniamaininnat

- **Maininnat jaetaan mahdollisimman monelle.** Jokaiselle lasketaan paremmuusjärjestys, ja viiden mainintaa jaetaan niin, että saajia on mahdollisimman paljon; tasatilanteessa pysytään mahdollisimman lähellä järjestyksen kärkeä. Siksi tekstit eivät väitä "nopeinta" tai "lähintä".
- **"Rohkea"** on se, joka yritti eniten vastauksia, joita kaikki eivät keksi (tuttuus alle 3), osuivat ne tai eivät.

## Aineistot

- **Kaikki luvut haetaan skripteillä** (`scripts/data/`); lähde, päiväys ja määritelmä kulkevat aineiston mukana ja näkyvät paljastuksessa.
- **Maat:** npm-paketti `world-countries` (ODbL), pinta-alat, rajanaapurit ja nimet. Nimivirheet korjataan `scripts/data/curation/countries.ts`:ssä.
- **Väkiluvut:** Maailmanpankin sarja GitHub-peilin `datasets/population` kautta; Vatikaani Unicode CLDR:stä.
- **Kielten puhujamäärät:** Unicode CLDR:n alueittaiset tiedot (äidinkieli ja toinen kieli). Ethnologueta ei kopioida. Aluetta kohti lasketaan kielen suurin osuus, ettei esimerkiksi kirjanorja ja uusnorja laskeudu kahdesti.
- **Alkuaineet:** `Periodic-Table-JSON`; sen README sallii vapaan käytön, mutta lisenssitiedostoa ei saatu haettua.
- **Presidentit:** `unitedstates/congress-legislators` (CC0).
- **Vuoret, joet ja saaret:** käsin valittu nimilista, luvut Wikidatasta (CC0) ja verrattuna englanninkielisen Wikipedian tietolaatikkoon (CC BY-SA). Jos lähteet eroavat yli mittarin epävarmuuden, pelaaja saa hyödyn epäilyksestä; jos yli 25 %, kohde jätetään pois ja pelaajalle kerrotaan syy. Poikkeus: muutaman kiistanalaisen joen kohdalla (Kongo, Paraná, Saint Lawrence, Mackenzie, Taalainjoki) kuratointitiedosto sanoo, kumpaa lukua näytetään, ja toinen jää pelaajan eduksi.
- **Elokuvat:** Wikipedian tuottoisimpien 50 elokuvan lista sekä käsin valittu joukko tunnettuja elokuvia, joiden tuotto luetaan elokuvan omasta artikkelista. Jos luku on annettu välinä, käytetään keskiarvoa ja väli tallennetaan.
- **Kunnat:** Tilastokeskus, taulukko 11ra (CC BY 4.0). Ruotsinkieliset nimet hyväksytään. Kuntien tuttuus päätellään väkiluvusta, ei käsin.
- **EU-maat:** liittymisvuodet Wikidatasta, nimet ja kirjoitusasut maa-aineistosta. Perustajajäsenillä vuosi on 1958 (EEC aloitti), vaikka Rooman sopimus allekirjoitettiin 1957. Iso-Britannia on poissuljettu selityksen kanssa.
- **Olympiakaupungit:** Wikidata. Vain kisat, joilla on osallistujamäärä, lasketaan, joten perutut ja tulevat kisat putoavat pois ilman käsin kirjoitettuja vuosilukuja.
- **Puuttuu: eläinten kantoaika** (määrittelyn esimerkki 16). Wikidatassa ominaisuus puuttuu useimmilta tutuilta eläimiltä (esim. norsu, hevonen, lammas, ihminen), eikä AnAge-tietokantaa saatu tästä ympäristöstä. Lukuja ei arvattu.

## Ylläpito

- **Aineistot ovat tilannekuvia.** `npm run data` hakee ne uudelleen; `--refresh` ohittaa välimuistin. Elokuvien tuotot ja väkiluvut muuttuvat, vuoret eivät.
- **Wikipedia rajoittaa hakuja**, joten ensimmäinen ajo kestää useita kymmeniä minuutteja. Välityspalvelimen takana tarvitaan `NODE_USE_ENV_PROXY=1`.

## Ulkoasu

- **Yleisurheilukenttä:** tiilenpunainen rata, kalkkiviivat, kilpanumerot, tumma tulostaulu, keltainen rima. Ei liukuvärejä eikä lasikortteja.
- **Hahmot ovat omaa SVG:tä:** kuusi osaa, kahdeksan vaihtoehtoa kussakin.
- **Värin lisäksi aina merkki tai sana** (✓, ✕, ★, ▲ vähintään, ▼ enintään).
- **Päänäytöllä pienin teksti on 28 px** (1920 px leveällä näyttämöllä), ja selaintesti tarkistaa sen. Paljastuksen tuloslista tiivistyy portaittain mittaamalla: ensin pienempi väli, sitten nimet ja pisteet yhdelle riville, ja vasta viimeiseksi rivejä jää pois ("ja 4 muuta").
- **Radalla oleva teksti on umpinaisella taustalla**, ettei viiva kulje sen läpi. Konfetti putoaa tekstien takana.
- **`prefers-reduced-motion`:** hahmo ilmestyy suoraan hypyn huippuun ilman juoksua ja kierrettä.
