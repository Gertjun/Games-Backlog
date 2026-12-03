# Games Backlog

Installeerbare web-app (PWA) om bij te houden welke games Geert op welke console heeft gespeeld (PS5 en retro), op iPhone, iPad en laptop. Gegevens staan versleuteld op het apparaat en synchroniseren als één versleuteld bestand via de private repo `Gertjun/SyncData` (pad `games-backlog/vault.json`). Gebouwd op PWA-Core (`Gertjun/PWA-Core`); de map `js/core/` is die gedeelde kern.

## Waar vind je wat

Elk onderwerp staat op één plek (D13).

| | Vraag | Bestand |
| --- | --- | --- |
| Heden | Wat doet de app en waar staan we nu? | dit bestand, `README.md` (blok "Stand") |
| Heden | Hoe zit de app in elkaar (bestanden, datamodel, conventies, stijl)? | [`ARCHITECTUUR.md`](ARCHITECTUUR.md) |
| Toekomst | Wat moet of kan er nog gebeuren? | [`ROADMAP.md`](ROADMAP.md) |
| Verleden | Wat is er per versie veranderd? | [`CHANGELOG.md`](CHANGELOG.md) |
| Verleden | Waarom is iets zo gekozen? | [`DECISIONS.md`](DECISIONS.md) |
| Werkwijze | Hoe werkt Claude aan deze app (branches, testen, versies)? | [`CLAUDE.md`](CLAUDE.md) |

## Stand

Bijgewerkt: 3 december 2026 · hoofdversie 1.35.0, Core v1.4.0. Fase 6 van het PWA Improvement Program is gestart op een conceptbranch; geen nieuwe release. Zie [technische werkpakketmatrix](docs/PWA-FASE-6.md). W13 eerste waarschuwing voorbereid; CI en resterende routes nog te verifiëren. W17 fysieke QR-proef, W20 UI-audit en W16 historische changelog blijven open. Opslagprefix, datapad, schema 9, passkeys en Core-pin blijven ongewijzigd.

## Synchronisatie instellen

1. De gegevens staan in de **private** data-repo `Gertjun/SyncData`, map `games-backlog/`.
2. Maak een **fine-grained personal access token**: GitHub → Settings → Developer settings → Fine-grained tokens.
   - *Repository access*: alleen de data-repo
   - *Permissions*: **Contents: Read and write** (de rest blijft *No access*)
   - Kies een vervaldatum en zet een herinnering om het token te vernieuwen.
3. In de app: Instellingen → Synchronisatie → eigenaar, repo en token invullen → *Opslaan en testen*.
4. Op een tweede apparaat kies je bij de eerste start **Bestaande koppelen**, of je koppelt via Instellingen → Synchronisatie → *Ander apparaat koppelen* (QR-code en pincode). Het kluiswachtwoord vul je apart in.

Er is **geen herstel** als je je wachtwoord vergeet. Bewaar het daarom in je wachtwoordmanager.
