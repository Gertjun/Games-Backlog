# Games-Backlog — ontwikkelinstructies

WP5-documentatiekandidaat, niet formeel geaccepteerd of gemerged. Gebruik de aangewezen WP3/WP4-bronnen uitsluitend voor de geautoriseerde governancevoorbereiding/review; geen impliciete productie-inwerkingtreding. Bestaande geaccepteerde lokale besluiten, strengere regels en officiële app-pin blijven gelden.

## Centrale bronnen en harde grenzen
- [Normen N01–N22](https://github.com/Gertjun/PWA-Core/blob/4a420711543878e7d41659a43d876c12d4c52b9a/docs/governance/INDEX.md), [workflow](https://github.com/Gertjun/PWA-Core/blob/4a420711543878e7d41659a43d876c12d4c52b9a/docs/governance/WORKFLOW.md), [afwijkingen](https://github.com/Gertjun/PWA-Core/blob/4a420711543878e7d41659a43d876c12d4c52b9a/docs/governance/EXCEPTIONS.md); [WP4-Template-toepassing](https://github.com/Gertjun/PWA-Template/blob/87ee0708079bfc874ae05448eff2536af7ed35e9/AGENTS.md). Template is startbasis, geen vervanging van lokaal domeincontract.
- Lees de actuele [lock](pwa-core.lock.json); huidige officiële v1.6.0: [CONTRACTS](https://github.com/Gertjun/PWA-Core/blob/3cddf39ff1e145e9b6134449ab55f199d6a1c259/docs/CONTRACTS.md) inclusief 29 criteria, [DECISIONS](https://github.com/Gertjun/PWA-Core/blob/3cddf39ff1e145e9b6134449ab55f199d6a1c259/DECISIONS.md), [PLATFORM-ACCEPTANCE](https://github.com/Gertjun/PWA-Core/blob/3cddf39ff1e145e9b6134449ab55f199d6a1c259/docs/PLATFORM-ACCEPTANCE.md), [RELEASING](https://github.com/Gertjun/PWA-Core/blob/3cddf39ff1e145e9b6134449ab55f199d6a1c259/docs/RELEASING.md). Bij pinwijziging opnieuw exact contract verifiëren; geen automatische upgrade of nieuwe opt-in. D23–D25/N06/N17 feitelijk gebruik van gedeelde schil/navigatie en koppelflow aantonen, alle toepasselijke veiligheidsvoorwaarden behouden.
- Frameworkloos, modulair, offline-first; Nederlands in UI en begrijpelijke communicatie, Engels in technische namen. Eerst uitleg/voorstel en akkoord bij ontwerpvragen of bestaande data/schema/risico/afwijking. Bescherm app-identiteit, encryptie en gegevensintegriteit: geen gevoelige appdata buiten versleutelde opslag, geen gebruikersdata of tokens in logs, code, tests, screenshots of artifacts; synthetische fixtures. Behoud passkeys, terugval, herstel- en multi-device-/offlinepoorten. App-eigen technische details hieronder en in [ARCHITECTUUR](ARCHITECTUUR.md).
- Preflight actuele main, actieve branches/PR's, releases, issues, CI, [README](README.md), [ROADMAP](ROADMAP.md), [DECISIONS](DECISIONS.md), [CHANGELOG](CHANGELOG.md). Geen direct main-push, force-push, merge, release, tag, publicatie, instellingenwijziging, branchverwijdering, productiegegevens/SyncData of versoepeling zonder toepasselijke expliciete toestemming. Geen toegang tot externe Claude-kopieën afdwingen of synchroniseren; IR08 blijft open. Oude externe HTML/UX-richtlijnen niet als bewezen gelezen behandelen: indien relevant en niet toegankelijk, stop geraakt werk en meld ontbrekende bron. GitHub is leidend. Geen nieuwe norm afleiden uit historische tekst.
- Lokale verplichte tests/releasevolgorde hieronder blijven gelden. Alleen documentatie: geen runtime-/cacheversie of nieuwe runtime-CI waar bestaand beleid dit toestaat; de later vereiste PR en checks niet omzeilen. Geen nieuwe runtimewijziging vanuit WP5. Bij conflict of ontbrekende bron stop geraakt werk en meld beide refs.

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
- **Nooit:** force-pushen, de geschiedenis herschrijven, branches verwijderen, of iets doen met de data-repository of tokens.

## Testen
- Altijd: `npm run test:unit`, `npm run test:e2e`, `node tools/pin.mjs verify` en `node tools/precache.mjs` (eenmalig `npm install`).
- Geen automatische test voor het onderdeel? Open de app in een headless browser op telefoon- en laptopformaat, in licht en donker. Controleer dat hij start, dat de console geen fouten toont en dat de wijziging werkt.
- Raakt de wijziging gegevens of synchronisatie, test dan ook: vergrendelen en ontgrendelen, synchroniseren tussen twee apparaten (ook een gelijktijdige wijziging), twee tabbladen tegelijk en gegevens van de vorige versie laden.
- Push nooit iets wat niet groen is. Wat niet getest kon worden (zoals Face ID of de echte iPhone), noem je expliciet.

## Van branch naar `main`
1. Push de branch, open een pull request en controleer dat de tests op GitHub groen zijn.
2. Meld in gewone taal wat er verandert en **wacht op akkoord**. Nooit mergen, een versie uitbrengen of publiceren zonder dat akkoord.
3. Na akkoord: breng de versie uit (zie hieronder) met **één commit per versie** en een korte Nederlandse boodschap die zegt wat er voor Geert verandert, bijvoorbeeld "Nu bezig bovenaan de lijst (1.35.0)". Merge daarna naar `main`.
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
