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

## WP6.5/11/12: bestaande weergaven en prestatievergelijking

[CI #54](https://github.com/Gertjun/Games-Backlog/actions/runs/47076233384) op a150842b2acd83a7b65840d0b31ea286f3e7db16: 95/95 Node, 14/14 Playwright, pin/precache groen. WP6.6–9 gerichte scope bevestigd; offline cache, fysieke acceptatie en oudere kluis nog apart. Weergaven behouden (serie, platform, releasejaar, lijst, boxart), inklapstatus en voorkeuren blijven per apparaat op bestaande sleutels. Resultatenteller telt unieke kaarten (ook bij meerdere platformgroepen). Ingeklapte groepen maken pas kaarten bij openen. Facet-aantallen berekenen eenmaal per facet per refresh met dezelfde filtersemantiek; unit-equivalentie met individuele filters. Browserproef wisselt weergaven en heropent kluis met behouden voorkeur. Prestatieproef vergelijkt de onveranderlijke nulmeting 1d8e762d90b915dd5a796addc50ea45abe3e4c1a met kandidaat in dezelfde Chromium/WebKit-runner, 100/1000 synthetische kaarten, vijf afwisselende metingen; import, eerste en warme app-render, filter en echte verrijkingsworker met 12 gesimuleerde metadata-aanvragen. Meet min/mediaan/max, DOM-knooppunten, aanvragen en opslagbatches; >10% mediaanverschil expliciet voor beoordeling. Geen echte netwerkaanvragen naar Wikimedia, geen SyncData, geen echte seed; niet gelijk aan volledige koude PWA/kluisstart of heapmeting. Workflow gebruikt bestaande gepinde checkoutactie voor exacte basis; lokale prestatieproef vereist een checkout van de nulmeting in .perf-baseline. Lokale git ls-remote bevestigt DNS-blokkade. CI-bewijs en beoordeling nog nodig.

## CI #55 en prestatieherhaling; WP6.10 ontwerp

[CI #55](https://github.com/Gertjun/Games-Backlog/actions/runs/47076970220) op 059315964454e6f2181bd46f4696202913a31bf0: 96/96 Node, 18/18 Playwright en pin/precache groen. Mediane tijden (oud → nieuw, ms):
| Browser | N | Import | Eerste render | Warme render | Filter | Verrijking |
|---|---:|---|---|---|---|---|
| Chromium | 100 | 85,9→69,5 | 27,8→28,2 | 22,2→25,1 | 6,3→5,6 | 10,7→10,6 |
| Chromium | 1000 | 70→79,9 | 171,6→245,8 | 170→220,7 | 46,2→27,2 | 14,1→10,7 |
| WebKit | 100 | 97→89 | 49→56 | 51→50 | 11→10 | 15→13 |
| WebKit | 1000 | 64→73 | 296→297 | 287→298 | 54→55 | 21→12 |

Alle scenario's 12 aanvragen en 2 opslagbatches; 1000 kaarten na filter 1247→1250 DOM-knooppunten. >10% signalen: Chromium 100 warme render; 1000 import/eerste/warme render; WebKit 100 eerste render, 1000 import. Onverklaard; geen prestatieacceptatie. De eerdere meting liep in dezelfde parallelle suite en gebruikte een ongestileerde app-root. Gecontroleerde herhaling in dezelfde workflow maar afzonderlijke stap, één worker en echte app-CSS voor beide versies; vijf metingen per variant behouden. Functionaliteit niet uitgesloten: volledige bestaande browserproeven in eerdere stap, afzonderlijke artefacten. Voeg ingeklapte DOM/render en expliciet uitklappen toe; geen ruimere grens of andere baseline. Zie logs/JSON voor min/max. Geen productwijzigingen in deze bundel.

WP6.5/11: weergaven, aantallen en apparaatvoorkeuren browsermatig bevestigd. WP6.6 en WP6.8 functionele scope bevestigd, WP6.9 valide datums/scores bevestigd. Voor WP6.7 offline metadata aanwezig als ontbrekend; volledige offline PWA-herstart nog open. WP6.3 eigen Versie toevoegen/Controle → Series-proef en WP6.4 fysiek/contrast/zoom nog open. WP6.10: [conceptontwerp](WP6.10-HISTORIE-ONTWERP.md) gereed voor review; schema-10 voorstel vereist expliciete toestemming conform CLAUDE.md, geen implementatie. Lokale git ls-remote in deze sessie daadwerkelijk uitgevoerd: DNS-fout. 

## CI #56 en aanvullende W13/offline-regressies

[CI #56](https://github.com/Gertjun/Games-Backlog/actions/runs/47077656825) op 83abed0377a17dca3dd35a23324c6bf4a166e733: 96/96 Node, 16/16 functionele browserproeven, 2/2 geïsoleerde prestatieproeven. Mediane prestaties bij N=1000 (ms):
| Browser | Import | Eerste render | Warm | Filter | Ingeklapt | Uitklappen |
|---|---|---|---|---|---|---|
| Chromium | 41,6→47 | 240,4→220,3 | 228,1→232,9 | 48,2→35,6 | 14,4→8 | 16,5→21,6 |
| WebKit | 73→79 | 372→378 | 335→348 | 64→62 | 27→12 | 26→30 |

Ingeklapt na filter: 1247→117 DOM-knooppunten; 12 metadata-aanvragen/2 opslagbatches ongewijzigd. Eerdere grote Chromium-renderregressie niet gereproduceerd. Signalen >10% in #56: Chromium 100 uitklappen (2,7→3 ms), 1000 import en uitklappen; WebKit 100 warm (42→52 ms), filter (8→9 ms), uitklappen (4→5 ms); 1000 uitklappen. Uitklapvertraging verklaard door uitgestelde opbouw; voor andere signalen nog geen bewezen oorzaak. Niet als acceptatie beschouwen. WP6.12 blijft open tot besluit/definitieve pin en volledige PWA-opstart/heapcontrole. Geen grens aangepast.

WP6.3: twee browserproeven toegevoegd voor Versie toevoegen en Controle → Series (dubbele kandidaten in batch), beide annuleren en bewust toevoegen; behoud koppeling en aantal kaarten. WP6.7: offline detail toont passende opgeslagen kern direct, zonder automatische zoek-/verrijkingsaanvraag; onbekende info expliciet, samenvatting niet als lokaal beschikbaar voorgesteld. Prefetch slaat offline over. Echte serviceworkerproef in afzonderlijke tijdelijke statische appkopie met synthetische lege seed, mock Wikipedia-score 83, eigen notitie, netwerk uit, cacheherstart en opnieuw ontgrendelen, lokale statuswijziging en tweede offline heropening. Geen echte seed gekopieerd, geen SyncData of live externe metadata; geen Core/schemawijziging. Lokale git ls-remote in deze sessie daadwerkelijk uitgevoerd: DNS-fout. CI vereist.

## CI #57-triage en W20

[CI #57](https://github.com/Gertjun/Games-Backlog/actions/runs/47078407824) op 9ddd1bc44265b61936f880d1d4f277600b560f83: 96/96 Node, pin/precache groen; functioneel 19/22. Gekoppelde versie in beide browsers en volledige offline cacheherstart Chromium geslaagd. Twee Controle → Series-proeven falen vóór schermopenen: de Core-badge draagt getal 1 bij aan de toegankelijke knopnaam (één synthetische kaart met ontbrekend jaar). Exacte naam Controle 1 binnen navigatie Schermen; geen wijziging in Core. WebKit offlineproef faalt vóór offline op zichtbare score. Dezelfde mock via Playwright route werkt in Chromium met SW; vermoedelijk verschil in onderschepping vanuit SW-gecontroleerde pagina, niet bewezen productfout. Vervang uitsluitend externe API-fixture door fetch-mock in test-init, tellen ook mislukte externe pogingen. Echte serviceworker, lokale fetch, netwerkuitval, cache, kluis en heropening blijven; aanvullende ongecachete lokale netwerkprobe moet falen. Geen versoepelde asserties. Prestatieproeven waren overgeslagen wegens functionele fouten.

W20: backlog-statusring gebruikte lichte decoratieve --border, onvoldoende contrast voor primaire actie; app-CSS gebruikt --muted. Gerichte contrastmeting titel/resultatenteller/statusring bij licht en donker, 44px statusknop en focus, 320 CSS-px en 200% roottekstvergroting als benadering (geen native browserzoom). Nog geen volledige contrast-/schermlezer- of fysieke acceptatie; audit overige bediening apart. Geen Core-, schema- of syncwijziging. 
