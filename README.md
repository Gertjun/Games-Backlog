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

Bijgewerkt: 28 december 2026

- **Gepubliceerd:** 1.36.0 met PWA-Core v1.6.0.
- **Kandidaat:** 1.36.1 met PWA-Core [v1.6.1](https://github.com/Gertjun/PWA-Core/releases/tag/v1.6.1), herstel van gegevensverlies bij een wachtwoordwijziging tijdens het opslaan (D15). Niet gemerged en niet gepubliceerd; beide vragen akkoord van Geert.
- **Getest op de kandidaat, lokaal:** 112 Node-tests, 13 browserproeven in Chromium, de Core-pin en de offline-cache, en een echte update van 1.36.0 naar 1.36.1 met behoud van een bestaande kluis, ook offline. De uitslag van GitHub (ook WebKit en de prestatieproeven) staat bij de pull request.
- **Niet getest:** echte iPhone, iPad en Windows-laptop, Face ID en synchronisatie met een echte data-repo.
- **Bekend probleem in 1.36.0:** wijzig je wachtwoord pas als de app klaar is met opslaan.

Schema 9 en de opslagidentiteit zijn ongewijzigd; WP6.10 blijft uitgesteld. Bewijs voor 1.36.0: [fasebewijs](docs/PWA-FASE-6.md).

## Synchronisatie instellen

1. De gegevens staan in de **private** data-repo `Gertjun/SyncData`, map `games-backlog/`.
2. Maak een **fine-grained personal access token**: GitHub → Settings → Developer settings → Fine-grained tokens.
   - *Repository access*: alleen de data-repo
   - *Permissions*: **Contents: Read and write** (de rest blijft *No access*)
   - Kies een vervaldatum en zet een herinnering om het token te vernieuwen.
3. In de app: Instellingen → Synchronisatie → eigenaar, repo en token invullen → *Opslaan en testen*.
4. Op een tweede apparaat kies je bij de eerste start **Bestaande koppelen**, of je koppelt via Instellingen → Synchronisatie → *Ander apparaat koppelen* (QR-code en pincode). Het kluiswachtwoord vul je apart in.

Er is **geen herstel** als je je wachtwoord vergeet. Bewaar het daarom in je wachtwoordmanager.
