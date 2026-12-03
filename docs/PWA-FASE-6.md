# PWA Improvement Program – fase 6 Games Backlog

Stand 3 december 2026. Centraal plan: [PWA-Core #71](https://github.com/Gertjun/PWA-Core/pull/71), geaccepteerde fase-0-SHA 8a976bc492ba54e4d3dc6f15b25905e35d8711b1.
Nulmeting main 1d8e762d90b915dd5a796addc50ea45abe3e4c1a, tree e3111d291bdb780eb339e8336e265f13325fd3d6. [Tests #48](https://github.com/Gertjun/Games-Backlog/actions/runs/46738109241): beide jobs groen. Core 1.4.0, schema 9; geen upgrade vóór pilotpoort. Fase 5 blijft open; [Energieverbruik #24](https://github.com/Gertjun/Energieverbruik/pull/24), CI #100: 148 Node en 14 Playwright geslaagd.

| Pakket | Bestaand / eerste bundel | Nog nodig |
|---|---|---|
| WP6.1 | Officiële Core-pin 1.4.0 | 1.6.0 na pilot; oude kluis/tombstones en T4 |
| WP6.2 | Core sync, contracttests en ledger | Gedeelde syncdetails, mutatietijd, validator, twee clients en herstel na pilot |
| WP6.3 | W13: waarschuwing in handmatige toevoeging en Versie toevoegen; gerichte tests voorbereid | CI; serie-import en bewuste edities apart beoordelen; geen automatische samenvoeging |
| WP6.4 | Responsive lijst/sidebar/boxart en statusknop | W20 audit, 320 CSS-px, focus, 44 px, contrast/200% fysiek |
| WP6.5 | Lijst, boxart, groepen en apparaatvoorkeuren | Rustige/volledige weergave toetsen zonder extra opslag |
| WP6.6 | Gecombineerd zoeken/filteren, tellers en voorkeuren in app.js | Ontgrendelde browserregressie incl. reset |
| WP6.7 | Detail, gameinfo en enrich | Ontbrekende metadata, offline en terugkeerfocus |
| WP6.8 | cycleStatus en datum bij done | Statuscyclus, opslaan en heropenen; W2/W5 blijven eigen wensen |
| WP6.9 | Analyse, W6/W7 | Bekende datums en ontbrekende scores expliciet onderscheiden |
| WP6.10 | Geen betrouwbare volledige verloopregistratie | Eerst gegevenscontract, oudere clients, verwijderingen en goedkeuring bij datamodelwijziging; geen afgeleide fictieve historie |
| WP6.11 | Groepen, lijst, boxart, analyse | Mobiel, lege toestand en behoud voorkeuren |
| WP6.12 | Geen reproduceerbare meting aangetroffen | Synthetische kleine/grote lijst: filter/render/verrijking, vijf metingen per scenario, mediaan/spreiding; finale pin opnieuw |
| WP6.13 | Unit/contract en startup-smoke Chromium/WebKit | T0–T4 op eind-HEAD, W16/W19 docs, W17, fysieke T5; geen T6 zonder akkoord |

## Uitvoeringsvolgorde
1. W13 waarschuwing en synthetische regressies. Alleen titel+overlappend bekend platform, hoofdletters/witruimte/Unicode en bestaande platformaliassen; behoud titelinterpunctie en editieaanduidingen, tombstones tellen niet mee. Bij annuleren niets schrijven; bewust apart toevoegen blijft mogelijk. Geen schema-, record-ID-, sync- of Core-wijziging.
2. W20 mobiele audit en gebundelde browserregressies (WP6.4–6.8/6.11).
3. WP6.9 statistiek uit bekende datums, WP6.12 synthetische prestatiemeting. WP6.10 ontwerp apart vóór eventueel gegevenscontract.
4. Na pilotpoort: officiële pin, sync/validator en finale regressie, offline herstart, fysieke acceptatie. W17 blijft open.

Lokale Git-toegang gecontroleerd: DNS github.com faalt. Tijdelijke CI-testafspraak geldt. De nieuwe Node- en browserproeven zijn voorbereid; geen volledige lokale suite uitgevoerd. Browserproef vervangt de startlijst door een lege synthetische fixture en blokkeert externe verzoeken; geen SyncData of productiegegevens. CI moet de volledige bestaande suite en pin/precache draaien. Alle werkpakketten blijven open totdat hun toepasselijke bewijs is bevestigd.

## CI-triage en eerste W20-correctie

- [CI #49](https://github.com/Gertjun/Games-Backlog/actions/runs/47072504852) op d6b6be2bfac1e84dd6da147a67d034405af67ba8: 92/92 Node, pin/precache groen; 2/4 Playwright. Beide W13-proeven strandden vóór kluisaanmaak op het door Core verrijkte wachtwoordlabel. Selectors op uniek formulier/input-name/type, productcode en assertions behouden.
- [CI #50](https://github.com/Gertjun/Games-Backlog/actions/runs/47072993091) op 37312436a21669e6c079972a261df3a13a2ae513: unit/contract/pin/precache geslaagd; 3/4 Playwright. Desktop-W13 geslaagd. WebKit-iPhone: de bestaande onderste navigatiebalk onderschept de klik op Game toevoegen. Dit is een applicatiefout, geen locatorprobleem. App-CSS plaatst de knop boven de balk met de bestaande Core-variabele --tabbar (terugval 0px). Geen wijziging in Core. De gewone browserklik blijft het bewijscriterium; geen force of omzeiling. W19 verouderde CSS-opmerking gecorrigeerd; roadmap blijft leidend tot release. Volledige CI opnieuw vereist.
- Verdere W20-audit: statuschips hebben 36 CSS-px minimumhoogte en vervangen de knop bij iedere filterrefresh; tabrol zonder pijlnavigatie. Toets 44 px, toetsenbord en focusbehoud. Dropdown heeft al toetsenbordbediening. Detail en statuswijzigingen hertekenen inhoud; toets terugkeerfocus en offline metadata. Jaaranalyse toont ongedateerde games al apart; valideer datumsemantiek en hergebruik de bestaande kaart. Geen claims van fysieke toegankelijkheid vóór uitvoering.

## W13-serie-import en W20-statusfilter

CI #51 op 9b9ae7fc60e05e8d835a67260a43416d31b9595c: 92/92 Node, 4/4 Playwright (Chromium/WebKit), pin/precache groen; mobiel toevoegen en handmatige duplicaatwaarschuwing technisch bewezen. In deze bundel gebruikt elke toevoegroute (handmatig, versie, serie, Controle → Series) dezelfde strikte waarschuwing. Bij serie-import telt titel + gekozen platform; een andere editie of platform wordt niet meer ten onrechte vooraf als aanwezig gemarkeerd. Bij wijziging van platform wordt de hint bijgewerkt, zonder de bewuste selectie te wijzigen. De bestaande bredere zoekheuristiek van Controle → Series blijft voor ontbrekende titels behouden; vóór opslaan volgt ook daar de strikte batchwaarschuwing. Batch vergelijkt gekozen kandidaten onderling, annuleert vóór ctx.update, behoudt nieuwe IDs, bestaande records en tombstones. Onbekend platform geeft geen stellige duplicaatwaarschuwing. Geen wijzigingen in schema, sync of Core. Nieuwe helper staat in precache. W20: statuschips zijn filterknoppen met aria-pressed, niet tabbladen, minimaal 44 CSS-px; bestaande knoppen blijven bij refresh behouden voor focus en scrollpositie. Synthetische regressies op batch, serie-import en 320 CSS-px voorbereid. Lokale DNS github.com opnieuw gecontroleerd: geen resolutie; geen lokale volledige suite uitgevoerd. Volledige CI vereist; fysieke toetsenbord-, contrast- en zoomcontrole blijft open. W13 blijft in roadmap tot release.

## WP6.6–8: filterreset, detail en status

[CI #52](https://github.com/Gertjun/Games-Backlog/actions/runs/47074524118) op 041fb6fcc4a7dc53ecfd683edcd0e3562994a446: 93/93 Node, 8/8 Playwright, pin/precache groen; serie-import en mobiele statuschips bewezen. Controle → Series gebruikt dezelfde geteste batchhelper; eigen browserroute en bewuste uitzonderingen nog open. WP6.3 blijft daarom gedeeltelijk. Nieuwe bundel: filters wissen (zoektekst en alle vijf inhoudsfilters, niet sortering/weergave); reset houdt zoekveld bruikbaar. Lijst- en detailstatus gebruiken dezelfde bestaande record-update, bepaald op het actuele conceptrecord binnen Core's geserialiseerde mutator; bestaande datumsemantiek blijft behouden. Lijstfocus op record-ID en actie, bij wegvallen op zoeken. Detailstatusfocus blijft bij hertekenen behouden; terug naar openingskaart indien beschikbaar, geen focus bij vergrendeling/ander scherm/open dialoog. Synthetische tests voor combinatie platform+zoeken, lege uitkomst, reset en weergavebehoud, status en detail, mislukte externe metadata en vergrendelen/herladen/ontgrendelen. Externe requests geblokkeerd; dit is geen volledige offline-cacheherstart (serviceworker geblokkeerd). Git-DNS opnieuw daadwerkelijk getest en niet beschikbaar. Volledige CI vereist; geen lokale volledige suite uitgevoerd.

## WP6.9: betrouwbare statistiek en CI #53-triage

[CI #53](https://github.com/Gertjun/Games-Backlog/actions/runs/47075394451) op 41a23af4023cd31d0cce28aa6b848f28d35c1f26: 93/93 Node en pin/precache groen, 10/12 Playwright. Beide WP6.7–8-proeven bereiken de juiste nieuwe status met focus, maar stranden bij de datumassertie: de binnenlocator van filter({has}) bevatte de bovenliggende dialoog; Playwright zoekt relatief binnen de tegel. Correctie: binnenlocator rechtstreeks op exacte statusknop, datum zichtbaar en tekst vastleggen; na versleutelde heropening exact dezelfde datum eisen. Geen verzwakking van de proef. WP6.6 combinatiefilters/reset in beide browsers groen. Nieuwe WP6.9-bundel: valide ISO-kalenderdatum incl. schrikkeldag, datumloze/ongeldige uitspeelregistraties apart, geen afleiding uit release- of mutatiejaar. Scores alleen eindige numerieke waarden 1–100, nul/ontbrekend niet meenemen; aantallen per gemiddelde en referentiescore inclusief GameRankings duidelijk. Ongeldige bestaande datum leidt niet tot formatteringsfout en wordt niet gewijzigd. Pure unitproeven en browserproef voor ontbrekende datum/score. Geen historie bijgemaakt, schema en Core-pin behouden. Lokale git ls-remote opnieuw uitgevoerd: DNS-fout github.com. Volledige CI vereist.
