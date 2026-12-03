# WP6.10 – Ontwerp betrouwbare backloghistorie (voorstel, niet geïmplementeerd)

Status: **besluit vereist vóór wijziging van gegevensmodel**. Bron: PWA Improvement Program WP6.10, W6/W7 in ROADMAP, R02/R09 en Games Backlog CLAUDE.md. Huidig schema 9; Core-pin 1.4.0. Voorgesteld schema 10 uitsluitend na goedkeuring, compatibiliteitsbewijs en pilotpoort; versie en pin nog niet wijzigen.

## 1. Doel en grenzen

In Analyse een grafiek van de aantallen Backlog, Bezig, Uitgespeeld en Gestopt vanaf een betrouwbaar vastgelegde beginsituatie. De huidige kaarten en bestaande jaaranalyse blijven leidend. Het aantal kaarten telt unieke actieve IDs; versies/edities blijven aparte kaarten. Voor eerder onbekende perioden geen nul, geen terugberekening op basis van releasejaar, createdAt, updatedAt of uitspeeldatum. Een uitspeeldatum is een gebruikersdatum, niet noodzakelijk het tijdstip waarop de status werd vastgelegd. Geen historische waarden vóór de start.

## 2. Voorgestelde aanpak en alternatieven

- A: een gesynchroniseerde verzameling onveranderlijke statusgebeurtenissen plus gecontroleerde startcheckpoint. Aanbevolen voor toetsbaarheid; niet zomaar een optelsom van alle apparaten.
- B: alleen periodieke totaalsnapshots. Minder gegevens, maar concurrente apparaten kunnen verschillende totalen hebben, tussenliggende gebeurtenissen verdwijnen; geen betrouwbaar dagelijks verloop zonder bevestigde dekking.
- C: reconstrueren uit huidige velden. Afgewezen: wijzigingen, verwijderingen en statuswisselingen zijn niet volledig terug te vinden.

A vereist een echte gegevenscontractwijziging en aparte review. Ontwerp nu, implementatie pas na akkoord en de relevante pilot-/Core-poort.

## 3. Gegevenscontract (concept)

Nieuwe collectie `backlogHistory`, uitsluitend in de bestaande versleutelde payload. Immutable record-ID via bestaande randomUUID, createdAt/updatedAt bij registratie, geen wijzigingen aan bestaande game-ID's, records, schema-9 velden, gameInfo, syncpad, opslagprefix of tombstones. Gebeurtenis bevat gameId, kind (baseline, create, status, delete, expliciete recovery-baseline), fromStatus/toStatus (null bij afwezigheid), recordedAt (UTC tijdstip van observatie; geen verzonnen historische datum), parentEventId indien bekend, checkpointId. Geen titel, notities, platformen, wachtwoord, apparaatnaam of token. Een checkpoint bevat gecontroleerde set van actieve game-ID/status per uitgangssituatie; voorkomt dubbel tellen. Kandidaten voor velden en collectie moeten op Core 1.6.0/EA-06 worden getoetst, inclusief ledger, payloadlimieten, merge en schema-afscherming. Nog geen vastgestelde API of migratiescript.

## 4. Invariant en synchronisatie

Een historie-event wordt uitsluitend samen met de bijbehorende succesvolle kaartmutatie in dezelfde geserialiseerde, versleutelde ctx.update vastgelegd. Geen los schrijven, geen events uit render, metadata-verrijking, voorkeuren, sync of herladen. Bij een mislukte opslag geen gebeurtenis als bevestigd tonen. Op nieuwere client migratie niet impliciet op ieder apparaat een onafhankelijke globale baseline laten schrijven; startcheckpoint alleen na gecontroleerde convergentie van kluis en schema. Offline of onvolledige start: historie onbekend, geen globale grafiek tot betrouwbare basis. Oudere client moet voor schrijven veilig worden geweigerd; aantonen met oude schema-9 fixture en echte Core-versie. Recovery van oudere back-up mag geen verwijderde kaarten terugbrengen of bestaande events verdubbelen; ontbrekende keten/terugval markeren als onderbroken en pas met expliciet gevalideerd nieuw checkpoint hervatten.

Samenvoegen: vereniging op event-ID, identieke events idempotent, afwijkende payload onder dezelfde ID conflict (fail closed), niet automatisch op tijd overschrijven. Per game verifieer causale parentketen en huidige gezaghebbende kaartstatus volgens bestaande merge. Bij twee verschillende opvolgers van dezelfde parent geen beide delta's optellen; bestaande Core-recordmerge blijft leidend voor actuele kaart. Zolang een conflict of ontbrekende voorloper niet aantoonbaar is opgelost, het betreffende tijdsinterval als onbekend tonen. Geen tie-break op willekeurige apparaatklok presenteren als historische waarheid. Expliciete herstel/checkpoint-route vereist voordat grafiek weer volledige dekking meldt. Een vastgelegde statuswisseling is waarneming; klokafwijking en gelijktijdige gebeurtenissen zijn geen bewijs van exacte wereldtijd. Geen automatische verwijdering van historie; bewaartermijn en privacybesluit nog nodig. Verwijdermarkering van een kaart blijft onveranderd; historie bewaart alleen pseudonieme ID/status, inclusief verwijdergebeurtenis. Uitgespeelde/gestopte kaart terug naar backlog telt als overgang, niet als nieuw ID.

## 5. Schrijfpaden en presentatie

Geïnventariseerd op HEAD 059315964454e6f2181bd46f4696202913a31bf0: app.js cycleStatus (lijst/detail), picker starten, editor opslaan/nieuwe versie, verwijderen; series-dialog.js batch toevoegen; series-check.js batch toevoegen; check.js correcties (controleer status/recordwijzigingen); migratie en initiële seed expliciet geen historische gebeurtenissen vóór checkpoint. Linken/loskoppelen en jaaraanvulling wijzigen geen status; metadata mag geen events genereren. Gebruik één domeinmutator of wrapper rond de relevante kaartmutaties en toets alle routes, geen Core-wijziging vanuit deze app. Geen extra netwerkverzoek of aparte syncfile.

Analyse: startdatum/checkpoint, statusverdeling, grafiek per dag van betrouwbare gebeurtenissen en zichtbare gaten; geen lijn voor periode onbekend, ook niet via interpolatie. Daggrens expliciet lokale weergave (UTC eventtijd opgeslagen); dagselectie/zone consistent en reproduceerbaar. Bestaande jaaranalyse blijft op geldige finished-datums gebaseerd. Toets lege lijst, alleen baseline, één overgang, status terug, delete, versie, multi-platform unieke IDs, importbatch, gelijktijdige bewerking, verschillende tijdzones/DST, ontbrekende parent, afwijkende klok, herstart, backup/restore, oude client, offline, twee tabs, syncconvergentie en privacy. Reconstructie moet overeenkomen met bekende checkpoint + valide gebeurtenissen én actuele staat; anders onbekend. Geen externe data.

## 6. Acceptatiepoorten

H1 goedgekeurd ontwerp en datamodel; H2 pilot-Core/EA-06 compatibiliteit en valide schema-9 migratie (geen verlies); H3 unit/contract (idempotentie, causaliteit, tombstones, conflict/gaten, mislukt schrijven, datumgrenzen); H4 twee synthetische clients/kluis/backup, oudere client veilig stop; H5 browser, toegankelijkheid, prestatie, fysiek en expliciete acceptatie. Ontwerp nog te toetsen op syncsemantiek en payloadvalidatie; geen GO voor implementatie, merge of release. Scopebesluit nodig: betrouwbaar verloop vanaf gecontroleerd checkpoint, met onbekende perioden bij conflict en behoud minimale historie van verwijderde kaarten. 
