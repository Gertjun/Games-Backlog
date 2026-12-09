# Games-Backlog — ontwikkelinstructies

WP5-documentatiekandidaat; nog niet gemerged of formeel geaccepteerd. WP3/WP4 zijn uitsluitend aangewezen voor deze geautoriseerde governancevoorbereiding/review, niet voor automatische productie-inwerkingtreding. Lokale geaccepteerde besluiten en strengere normen blijven gelden.

## Bronnen en grenzen
- [N01–N22](https://github.com/Gertjun/PWA-Core/blob/4a420711543878e7d41659a43d876c12d4c52b9a/docs/governance/INDEX.md), [workflow](https://github.com/Gertjun/PWA-Core/blob/4a420711543878e7d41659a43d876c12d4c52b9a/docs/governance/WORKFLOW.md), [afwijkingen](https://github.com/Gertjun/PWA-Core/blob/4a420711543878e7d41659a43d876c12d4c52b9a/docs/governance/EXCEPTIONS.md), [Template](https://github.com/Gertjun/PWA-Template/blob/87ee0708079bfc874ae05448eff2536af7ed35e9/AGENTS.md). Gebruik deze verwijzingen, niet een tweede algemene normbron. Preflight actuele main, branches/PR's, releases, issues, CI en lokale [README](README.md), [ROADMAP](ROADMAP.md), [DECISIONS](DECISIONS.md), [ARCHITECTUUR](ARCHITECTUUR.md), [CHANGELOG](CHANGELOG.md).
- Officiële [app-pin](pwa-core.lock.json) bepaalt het technische contract: v1.6.0 [CONTRACTS](https://github.com/Gertjun/PWA-Core/blob/3cddf39ff1e145e9b6134449ab55f199d6a1c259/docs/CONTRACTS.md) (alle 29 criteria), [DECISIONS](https://github.com/Gertjun/PWA-Core/blob/3cddf39ff1e145e9b6134449ab55f199d6a1c259/DECISIONS.md), [PLATFORM-ACCEPTANCE](https://github.com/Gertjun/PWA-Core/blob/3cddf39ff1e145e9b6134449ab55f199d6a1c259/docs/PLATFORM-ACCEPTANCE.md), [RELEASING](https://github.com/Gertjun/PWA-Core/blob/3cddf39ff1e145e9b6134449ab55f199d6a1c259/docs/RELEASING.md). Bij wijziging pin opnieuw verifiëren. Geen lokale Core-fork, impliciete upgrade of nieuwe opt-in; D23–D25/N06/N17 feitelijk toetsen, niet afleiden uit pin/precache.
- Frameworkloos, modulair, offline-first; Nederlandse UI, Engelse technische namen. Communiceer kort en begrijpelijk, zonder onnodig vakjargon; geef zo nodig stapsgewijze gebruikersinstructies. Eerst voorstel en expliciet akkoord bij ontwerpvragen, bestaande gegevens/schema, generieke Core, afwijking of onomkeerbare actie. Geen echte data, tokens, kluizen of SyncData benaderen; geen gevoelige appdata buiten versleutelde opslag of in logs/code/tests/screenshots/artifacts. Behoud passkeys, terugval, herstel, multi-device en offlineacceptatie. Geen directe main-push, force-push of geschiedenis herschrijven; geen merge, release, tag, publicatie, instellingenwijziging, verwijdering of criteria-versoepeling zonder toepasselijke expliciete toestemming.
- GitHub leidend; IR08 externe Claude-kopieën open, geen extra toegangsrechten of externe synchronisatie zonder akkoord. Bij onbereikbare oude HTML/UX-richtlijnen, conflicterende bronnen of onbekende status: stop getroffen werk, meld beide refs. Lokale test-/releasevolgorde blijft gelden; doc-only geen versie/cachebump of onnodige runtime-CI waar bestaand beleid dit toestaat, geen bypass van latere PR-/acceptatiepoorten.

- **Core-eigendom en historische bronnen (WP5A-R05):** bestanden uit `core-manifest.json` (de officiële allowlist, waaronder `js/core/*` en `css/base.css`) niet lokaal wijzigen. Meld een generieke fix in Gertjun/PWA-Core; integratie alleen via afzonderlijk geautoriseerde officiële release/pin en PR. Externe Claude-projectkopieën zijn historische werkbronnen, geen aangetoonde actuele normbron of toegangsrecht; GitHub en de expliciet aangewezen bronnen zijn leidend. Ontbrekende toepasselijke HTML/UX-richtlijnen niet negeren of zelf vervangen: stop het getroffen werk, meld de ontbrekende bron en laat de eigenaar de actuele richtlijn aanwijzen. IR08 blijft open.

## Lokale domein- en acceptatiegrenzen
Behoud titel/platform-ID, gekoppelde gameInfo, tombstones, bronkwaliteit en seedtijd als onbekend. Schema 9 blijft; [WP6.10](docs/WP6.10-HISTORIE-ONTWERP.md) uitgesteld onder IMP-D2; geen gefabriceerde historie, schema 10 of stilzwijgende implementatie. D1 en fysieke praktijkpoorten blijven. D12 Core-integratie en D14 UX-bron behouden.
Lees [lokale fasevalidatie](docs/PWA-FASE-6.md) met historische refs en beperkingen; geen nieuwe PASS afleiden. IMP T5, WP9.6/WP9.10 en toepasselijke uitzonderingen blijven zoals geaccepteerd; afzonderlijke deploymentcontrole en praktijkacceptatie.

## Behouden lokale werkafspraken
Onderstaande regels zijn uit de vorige CLAUDE-ingang overgebracht; de lokale testcommando's, releasevolgorde en bijzondere werkafspraken blijven behouden. Waar oude toolnamen, commando's, bronstatus of externe projectkopieën niet toepasbaar zijn, geldt de conflictstop hierboven; geen extra bevoegdheid. Gedeelde regels worden niet als tweede centrale norm uitgelegd.

## Aan het begin van een sessie
1. Lees het blok **Stand** in **`README.md`**, **`ARCHITECTUUR.md`** (opbouw, datamodel, conventies, stijl), **`ROADMAP.md`** (open punten) en **`DECISIONS.md`** (eerdere besluiten). Van **`CHANGELOG.md`** alleen de bovenste paar versies. Lees niet de oude chats.
2. Lees alleen de code die je voor de vraag nodig hebt. `js/core/` en `css/base.css` zijn PWA-Core: lees ze alleen als het nodig is.
3. Controleer de actuele main en lokale werkbranch; gebruik de bestaande app-eigen branchconventie voor reguliere ontwikkeling, afzonderlijke governancebranch voor WP5. Vraag geen extra schrijfrechten zonder toestemming.

## Tijdens het werk


- **Eerst vragen** als een wijziging bestaande gegevens raakt, het datamodel verandert, de gedeelde kern raakt of ingaat tegen een besluit in `DECISIONS.md`. Is iets onduidelijk, stel dan eerst een korte vraag.
- **Ideeën buiten de taak:** voorstellen en op `ROADMAP.md` zetten met een nieuw W-nummer, niet ongevraagd bouwen.
- **PWA-Core:** bestanden in `core-manifest.json` (`js/core/*`, `css/base.css`) pas je hier niet aan. Een fix daarin hoort in `Gertjun/PWA-Core`; meld het. Een nieuwe Core-release komt via een eigen PR met een nieuwe pin (D12).
- **Interface:** volg `ui-ux-richtlijnen.md` en `html-best-practices.md` uit de projectkennis, en loop de checklist uit de richtlijnen na vóór je een scherm oplevert.
- **Vaste regels** (datamodel, grafstenen, gegevensversie, service worker, CSP, beveiliging, stijl, toegankelijkheid, bestanden aanbieden): zie `ARCHITECTUUR.md`.

## Testen
- Altijd: `npm run test:unit`, `npm run test:e2e`, `node tools/pin.mjs verify` en `node tools/precache.mjs` (eenmalig `npm install`).
- Geen automatische test voor het onderdeel? Open de app in een headless browser op telefoon- en laptopformaat, in licht en donker. Controleer dat hij start, dat de console geen fouten toont en dat de wijziging werkt.
- Raakt de wijziging gegevens of synchronisatie, test dan ook: vergrendelen en ontgrendelen, synchroniseren tussen twee apparaten (ook een gelijktijdige wijziging), twee tabbladen tegelijk en gegevens van de vorige versie laden.
- Push nooit iets wat niet groen is. Wat niet getest kon worden (zoals Face ID of de echte iPhone), noem je expliciet.

## Van branch naar `main`
1. Push de branch, open een pull request en controleer dat de tests op GitHub groen zijn.
2. Meld in gewone taal wat er verandert en **wacht op akkoord**. Nooit mergen, een versie uitbrengen of publiceren zonder dat akkoord.
3. Na expliciet akkoord voor releasevoorbereiding: maak de versiecommit (zie hieronder) met **één commit per versie** en een korte Nederlandse boodschap die zegt wat er voor Geert verandert, bijvoorbeeld "Nu bezig bovenaan de lijst (1.35.0)".  Het eerste akkoord is uitsluitend toestemming om de versiecommit op de eigen branch voor te bereiden, geen acceptatie van die nieuwe head. Controleer daarna de definitieve commit/tree, versie/cache en alle bestaande verplichte lokale en GitHub-releasecontroles op die exacte kandidaat; geen oude, overgeslagen of ontbrekende uitslagen als bewijs. Bij gewijzigde head opnieuw de toepasselijke verplichte controles en acceptatie uitvoeren. Vraag pas na positieve technische beoordeling formele acceptatie van de exacte definitieve kandidaat en afzonderlijke expliciete toestemming voor merge én publicatie (ook bij automatische Pages-deployment). Main-vangnetten, deploymentcontrole en praktijkpoorten blijven gelden. Geen D85-uniformering.
4. Meld na het mergen wat er veranderd is, het nieuwe versienummer, nieuwe bestanden of mappen, en wat Geert op zijn telefoon kan controleren (bijvoorbeeld: "open de app, tik op 'Bijwerken' en kijk of …").
5. Gaat er na het mergen iets mis (ook rode tests op GitHub)? Meld het meteen, zet een `git revert` klaar als pull request en zoek daarna rustig de oorzaak.

Alleen documenten gewijzigd: geen nieuwe appversie, wel via een pull request.

## Een versie uitbrengen
- Versienummer `MAJOR.MINOR.PATCH`, zichtbaar in de app:
  - MAJOR als Geert iets moet doen (alle apparaten bijwerken, opnieuw koppelen);
  - MINOR voor een nieuwe functie;
  - PATCH voor een verbetering of foutoplossing.
- Verhoog `version` in `js/config.js` én `VERSION` in `sw.js` naar hetzelfde nummer.
- Werk **`CHANGELOG.md`** bij in gewone taal, met de W-nummers die erin zijn gebouwd. Haal die punten weg uit **`ROADMAP.md`**.

## Aan het eind van een sessie (altijd)
1. Overschrijf het blok **Stand** in **`README.md`** met de stand van nu (versie, wat is getest, bekende problemen). Geen sessielog: de geschiedenis staat in `CHANGELOG.md`.
2. **`ROADMAP.md`**: nieuwe taken en open vragen met een W-nummer erbij, klare punten eruit.
3. **`DECISIONS.md`**: een nieuw `D<n>`-besluit voor elke keuze die een volgende sessie moet kennen. Oude besluiten pas je niet aan; een nieuw besluit vervangt een oud ("vervangt D3").
4. **`ARCHITECTUUR.md`** bijwerken als de opbouw, het datamodel of een conventie is veranderd.
5. Neem bijgewerkte documenten op in de eigen branch en latere PR; externe projectkopieën alleen na afzonderlijk geautoriseerde IR08-afstemming (WP6/WP7).

## Migratietrace
[Oorspronkelijke CLAUDE.md](https://github.com/Gertjun/Games-Backlog/blob/0609437d8f52fd6a06bb222e5892480b2265dd93/CLAUDE.md), exacte basis. Alle niet hieronder genoemde oorspronkelijke regels zijn tekstueel overgebracht naar de lokale sectie; oude bron blijft intact in Git. Geraakte regels (1-based):
- Regel 1: titel → AGENTS.
- Regel 3: oude tool-/portfolio-intro → centraal kader.
- Regel 8: toegang/branch → preflight, geen automatische bevoegdheidswijziging.
- Regel 11: taal/ontwerpstop → centraal kader.
- Regel 12: taal/ontwerpstop → centraal kader.
- Regel 48: externe projectkopie → IR08, overige sessieafronding behouden.
- Regel 18: gedeelde toestemming/Core-eigendom/veiligheidsgrens → centraal kader; strengere lokale regels blijven.
- Regel 29: WP5A-R01 — één versiecommit en lokale volgorde behouden; impliciete opvolgende merge vervangen door expliciete definitieve-headvalidatie, formele acceptatie en afzonderlijke merge-/publicatiepoort.

## Actuele normreferentie — 9 december 2026

De eerdere kandidaatstatus, WP3/WP4-bronrefs en externe-kopiepassages hierboven zijn historische brontrace. WP5 is formeel geaccepteerd. De definitieve centrale governancenorm is [PWA-Core 6deafef6](https://github.com/Gertjun/PWA-Core/tree/6deafef6ffb1c30d7128018c91231f1fd9d675b1/docs/governance), tree `e088a617d583dc9827bd6c9fabbfe6715a0f07a3`; zie [normaanwijzing](https://github.com/Gertjun/PWA-Core/blob/766bcb39ad5fc405e6b6e2f6e10f3ea0d52472b0/docs/governance-program/PROGRAMMA-STATUS.md#definitieve-normaanwijzing--9-december-2026). Raadpleeg INDEX, WORKFLOW, EXCEPTIONS en de oorspronkelijke [HTML](https://github.com/Gertjun/PWA-Core/blob/6deafef6ffb1c30d7128018c91231f1fd9d675b1/docs/governance/sources/html-best-practices.md) en [UI/UX](https://github.com/Gertjun/PWA-Core/blob/6deafef6ffb1c30d7128018c91231f1fd9d675b1/docs/governance/sources/ui-ux-richtlijnen.md)-richtlijnen voor zover lokaal toepasselijk. IR08 externe documentatiekopieën afgehandeld: niet opnieuw synchroniseren; alle onderliggende eisen, bestaande lokale uitzonderingen en test-/releasepoorten blijven. Bij conflict stop geraakt werk en meld beide refs. Geen nieuwe norm of bevoegdheid. Dit is een documentatie-integratiekandidaat, niet gemerged of gepubliceerd; geen pin-, runtime- of workflowwijziging.
